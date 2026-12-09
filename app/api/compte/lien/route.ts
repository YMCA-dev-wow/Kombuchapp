import { NextRequest, NextResponse } from "next/server";
import { loginSiteUrl, normalizeEmail, requestLogin } from "@/lib/customerAuth";

// Demande d'un lien de connexion (+ code) par email. Route publique.
// La réponse est toujours la même, que l'adresse soit connue ou non, et que
// la demande ait été limitée ou non : on ne révèle rien sur les comptes.
export async function POST(request: NextRequest) {
  let body: { email?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  const email = normalizeEmail(body.email);
  if (!email) {
    return NextResponse.json({ error: "Adresse email invalide." }, { status: 400 });
  }

  const origin = request.headers.get("origin") ?? new URL(request.url).origin;
  await requestLogin(email, loginSiteUrl(origin));
  return NextResponse.json({ ok: true });
}
