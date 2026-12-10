import { NextResponse } from "next/server";
import { getCurrentCustomer } from "@/lib/customerAuth";
import { computeRewind } from "@/lib/rewind";

// État léger de la connexion, pour l'icône de compte de l'en-tête : connecté
// ou non, initiale du prénom, et Rewind disponible ou non. Route publique : elle
// ne renvoie rien d'autre que l'état de la personne qui l'appelle.
export async function GET() {
  const customer = await getCurrentCustomer();
  if (!customer) {
    return NextResponse.json({ connected: false });
  }
  const rewind = await computeRewind(customer);
  const source = (customer.name ?? customer.email).trim();
  return NextResponse.json({
    connected: true,
    initial: source.charAt(0).toUpperCase() || "?",
    rewind: rewind !== null,
  });
}
