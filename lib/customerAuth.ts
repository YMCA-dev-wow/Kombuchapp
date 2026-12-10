import "server-only";
import crypto from "crypto";
import { cookies } from "next/headers";
import { getIronSession, type SessionOptions } from "iron-session";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { notify, sendLoginEmail } from "@/lib/notifications";

// ---------------------------------------------------------------------
// Connexion des CLIENTS (espace « Mon compte »), sans mot de passe :
// 1. le client saisit son email ;
// 2. il reçoit un lien à usage unique (15 min) ET un code à 6 chiffres ;
// 3. le lien (ou le code) ouvre une session : cookie chiffré de 6 mois,
//    renouvelé à chaque visite (même principe que la session producteur,
//    mais cookie et contenu distincts : un client n'a jamais accès à /admin).
// Liens et codes ne sont stockés que sous forme d'empreinte HMAC.
// ---------------------------------------------------------------------

export const LOGIN_VALID_MINUTES = 15;
export const CUSTOMER_SESSION_TTL_SECONDS = 60 * 60 * 24 * 180;
// Au plus 3 demandes par adresse et par heure, et 60 par jour au total : un
// abus ne doit pas épuiser le quota d'emails (100 par jour sur Resend).
const MAX_REQUESTS_PER_EMAIL_PER_HOUR = 3;
const MAX_REQUESTS_PER_DAY = 60;
const MAX_CODE_ATTEMPTS = 5;

const secret = process.env.SESSION_SECRET ?? "";

export type CustomerSessionData = { customerId?: string };

export type Customer = {
  id: string;
  email: string;
  name: string | null;
  created_at: string;
  last_login_at: string | null;
};

export const customerSessionOptions: SessionOptions = {
  cookieName: "kombucha_client_session",
  password: secret,
  ttl: CUSTOMER_SESSION_TTL_SECONDS,
  cookieOptions: {
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: CUSTOMER_SESSION_TTL_SECONDS - 60,
  },
};

export async function getCustomerSession() {
  if (secret.length < 32) {
    throw new Error("SESSION_SECRET manquant ou trop court (32 caractères minimum).");
  }
  const cookieStore = await cookies();
  return getIronSession<CustomerSessionData>(cookieStore, customerSessionOptions);
}

// Le client connecté (ou null). Un compte supprimé invalide sa session.
export async function getCurrentCustomer(): Promise<Customer | null> {
  const session = await getCustomerSession();
  if (!session.customerId) return null;
  const { data } = await supabaseAdmin.from("customers").select("*").eq("id", session.customerId).single();
  return (data as Customer | null) ?? null;
}

function hash(value: string): string {
  return crypto.createHmac("sha256", secret).update(value).digest("hex");
}

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

// Adresse du site utilisée dans le lien de l'email. En production : adresse
// FIXE (jamais l'en-tête de la requête, qu'un tiers pourrait falsifier pour
// faire pointer le lien vers un faux site).
export function loginSiteUrl(requestOrigin: string): string {
  if (process.env.NODE_ENV === "production") {
    return process.env.SITE_URL ?? "https://ymcakombucha.com";
  }
  return requestOrigin;
}

// Crée une demande de connexion et envoie le lien + le code. Ne dit jamais
// à l'appelant si l'adresse existe ou si la demande a été limitée.
export async function requestLogin(email: string, siteUrl: string): Promise<void> {
  const now = Date.now();
  const hourAgo = new Date(now - 60 * 60 * 1000).toISOString();
  const dayAgo = new Date(now - 24 * 60 * 60 * 1000).toISOString();

  // Ménage : les demandes de plus de 2 jours ne servent plus à rien.
  await supabaseAdmin
    .from("login_requests")
    .delete()
    .lt("created_at", new Date(now - 2 * 24 * 60 * 60 * 1000).toISOString());

  const [{ count: forEmail }, { count: forDay }] = await Promise.all([
    supabaseAdmin
      .from("login_requests")
      .select("*", { count: "exact", head: true })
      .eq("email", email)
      .gte("created_at", hourAgo),
    supabaseAdmin.from("login_requests").select("*", { count: "exact", head: true }).gte("created_at", dayAgo),
  ]);
  if ((forEmail ?? 0) >= MAX_REQUESTS_PER_EMAIL_PER_HOUR || (forDay ?? 0) >= MAX_REQUESTS_PER_DAY) {
    console.warn("[customerAuth] demande de connexion limitée.");
    return;
  }

  // Une nouvelle demande invalide les précédentes de cette adresse.
  await supabaseAdmin
    .from("login_requests")
    .update({ used_at: new Date(now).toISOString() })
    .eq("email", email)
    .is("used_at", null);

  const token = crypto.randomBytes(32).toString("base64url");
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  const { error } = await supabaseAdmin.from("login_requests").insert({
    email,
    token_hash: hash(token),
    code_hash: hash(`${email}:${code}`),
    expires_at: new Date(now + LOGIN_VALID_MINUTES * 60 * 1000).toISOString(),
  });
  if (error) {
    console.error("[customerAuth] enregistrement de la demande échoué:", error);
    return;
  }

  // Pas encore de compte pour cette adresse : l'email contient un petit mot de
  // bienvenue (historique des commandes passées visible sous 24 h).
  const { data: existing } = await supabaseAdmin.from("customers").select("id").eq("email", email).maybeSingle();
  await sendLoginEmail(email, `${siteUrl}/compte/connexion?token=${token}`, code, LOGIN_VALID_MINUTES, !existing);
}

// Consomme un lien de connexion (usage unique, en une seule requête atomique).
// Renvoie l'adresse email, ou null si le lien est invalide, expiré ou déjà utilisé.
export async function consumeLoginToken(token: string): Promise<string | null> {
  if (typeof token !== "string" || token.length < 20 || token.length > 200) return null;
  const nowIso = new Date().toISOString();
  const { data } = await supabaseAdmin
    .from("login_requests")
    .update({ used_at: nowIso })
    .eq("token_hash", hash(token))
    .is("used_at", null)
    .gt("expires_at", nowIso)
    .select("email");
  return data && data.length > 0 ? (data[0].email as string) : null;
}

// Vérifie un code à 6 chiffres (5 essais maximum par demande).
export async function consumeLoginCode(email: string, code: string): Promise<boolean> {
  if (typeof code !== "string" || !/^\d{6}$/.test(code.trim())) return false;
  const nowIso = new Date().toISOString();
  const { data: request } = await supabaseAdmin
    .from("login_requests")
    .select("id, code_hash, attempts")
    .eq("email", email)
    .is("used_at", null)
    .gt("expires_at", nowIso)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!request || request.attempts >= MAX_CODE_ATTEMPTS) return false;

  // L'essai est compté AVANT la comparaison : impossible de deviner le code
  // en lançant beaucoup de requêtes en parallèle sans consommer les essais.
  await supabaseAdmin.from("login_requests").update({ attempts: request.attempts + 1 }).eq("id", request.id);

  const expected = Buffer.from(request.code_hash as string, "hex");
  const given = Buffer.from(hash(`${email}:${code.trim()}`), "hex");
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return false;

  const { data } = await supabaseAdmin
    .from("login_requests")
    .update({ used_at: nowIso })
    .eq("id", request.id)
    .is("used_at", null)
    .select("id");
  return !!data && data.length > 0;
}

// Compte existant, ou création à la première connexion.
export async function findOrCreateCustomer(email: string): Promise<Customer | null> {
  const nowIso = new Date().toISOString();
  const { data: existing } = await supabaseAdmin.from("customers").select("*").eq("email", email).maybeSingle();
  if (existing) {
    await supabaseAdmin.from("customers").update({ last_login_at: nowIso }).eq("id", existing.id);
    return existing as Customer;
  }
  const { data, error } = await supabaseAdmin
    .from("customers")
    .insert({ email, last_login_at: nowIso })
    .select()
    .single();
  if (error) {
    console.error("[customerAuth] création du compte échouée:", error);
    return null;
  }
  // Le producteur est prévenu pour associer l'adresse au nom de ses commandes
  // précédentes (un email qui échoue ne bloque jamais la connexion).
  await notify({ type: "nouveau_compte_client", email });
  return data as Customer;
}

export async function startCustomerSession(customerId: string): Promise<void> {
  const session = await getCustomerSession();
  session.customerId = customerId;
  await session.save();
}
