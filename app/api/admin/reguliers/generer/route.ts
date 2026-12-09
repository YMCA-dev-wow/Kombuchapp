import { NextResponse } from "next/server";
import { generateRecurringOrders } from "@/lib/regulars";

// Crée les commandes des clients réguliers pour les 2 prochaines semaines.
// Idempotent : appelé à chaque ouverture de l'onglet Ventes. Protégé par
// proxy.ts (session admin).
export async function POST() {
  const created = await generateRecurringOrders();
  return NextResponse.json({ created });
}
