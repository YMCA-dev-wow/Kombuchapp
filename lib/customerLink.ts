import "server-only";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { normalizeEmail } from "@/lib/customerAuth";

// Nombre de comptes clients dont l'adresse n'est rattachée à aucune commande :
// le producteur doit les associer au nom de ses commandes précédentes.
export async function countCustomersWithoutOrders(): Promise<number> {
  const [{ data: customers }, { data: orders }] = await Promise.all([
    supabaseAdmin.from("customers").select("email"),
    supabaseAdmin.from("orders").select("customer_email").not("customer_email", "is", null),
  ]);
  const emails = new Set((orders ?? []).map((o) => (o.customer_email as string).trim().toLowerCase()));
  return (customers ?? []).filter((c) => !emails.has((c.email as string).toLowerCase())).length;
}

// Résout l'email d'un compte client saisi par le producteur pour rattacher un
// client régulier à ce compte. `undefined` = champ non fourni (rien à changer),
// `null` = détacher, sinon l'id du compte. Erreur si l'adresse est invalide ou
// si le client ne s'est encore jamais connecté (aucun compte).
export async function resolveCustomerId(
  rawEmail: string | null | undefined
): Promise<{ ok: true; customerId: string | null | undefined } | { ok: false; error: string }> {
  if (rawEmail === undefined) return { ok: true, customerId: undefined };
  if (rawEmail === null || rawEmail.trim() === "") return { ok: true, customerId: null };
  const email = normalizeEmail(rawEmail);
  if (!email) return { ok: false, error: "Adresse email du compte invalide." };
  const { data } = await supabaseAdmin.from("customers").select("id").eq("email", email).maybeSingle();
  if (!data) {
    return {
      ok: false,
      error: "Aucun compte avec cette adresse : le client doit d'abord se connecter une fois depuis « Mon compte ».",
    };
  }
  return { ok: true, customerId: data.id as string };
}
