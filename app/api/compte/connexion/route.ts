import { NextRequest, NextResponse } from "next/server";
import {
  consumeLoginCode,
  consumeLoginToken,
  findOrCreateCustomer,
  normalizeEmail,
  startCustomerSession,
} from "@/lib/customerAuth";

// Connexion : soit avec le lien reçu par email ({ token }), soit avec le code
// à 6 chiffres ({ email, code }). Le lien est à usage unique.
export async function POST(request: NextRequest) {
  let body: { token?: string; email?: string; code?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  let email: string | null = null;
  if (body.token) {
    email = await consumeLoginToken(body.token);
  } else {
    const candidate = normalizeEmail(body.email);
    if (candidate && body.code && (await consumeLoginCode(candidate, body.code))) {
      email = candidate;
    }
  }
  if (!email) {
    return NextResponse.json({ error: "Lien ou code invalide, expiré ou déjà utilisé." }, { status: 401 });
  }

  const customer = await findOrCreateCustomer(email);
  if (!customer) {
    return NextResponse.json({ error: "Une erreur est survenue, réessaie." }, { status: 500 });
  }
  await startCustomerSession(customer.id);
  return NextResponse.json({ ok: true });
}
