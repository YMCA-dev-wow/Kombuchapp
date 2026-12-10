import { NextResponse } from "next/server";
import { getCurrentCustomer } from "@/lib/customerAuth";
import { computeRewind } from "@/lib/rewind";

// Rewind de l'année du client connecté (null hors période ou s'il a commandé
// moins de 3 bouteilles). Il ne reçoit que SES chiffres, et des mentions
// anonymes (classement, early adopter, record) : jamais le nom d'un autre client.
export async function GET() {
  const customer = await getCurrentCustomer();
  if (!customer) {
    return NextResponse.json({ error: "non_connecte" }, { status: 401 });
  }
  const rewind = await computeRewind(customer);
  return NextResponse.json({ rewind });
}
