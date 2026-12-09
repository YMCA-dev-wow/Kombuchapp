import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

// Rattache à un compte client toutes les commandes portant EXACTEMENT un nom
// donné (sans tenir compte de la casse ni des espaces autour) : leur adresse
// email devient celle du compte, ce qui alimente « Mes commandes » et les
// statistiques du client. « Pauline » et « Pauline RH » sont deux noms
// différents : seul le nom choisi est concerné. Protégé par proxy.ts.
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  let body: { nameKey?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  const nameKey = (body.nameKey ?? "").trim().toLowerCase();
  if (!nameKey) {
    return NextResponse.json({ error: "Choisis le nom à rattacher." }, { status: 400 });
  }

  const { data: customer } = await supabaseAdmin.from("customers").select("id, email").eq("id", id).maybeSingle();
  if (!customer) {
    return NextResponse.json({ error: "Compte introuvable." }, { status: 404 });
  }
  const email = (customer.email as string).toLowerCase();

  const { data: orders, error } = await supabaseAdmin
    .from("orders")
    .select("id, customer_name, customer_email")
    .eq("status", "confirmee");
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const ids = (orders ?? [])
    .filter(
      (o) =>
        ((o.customer_name as string | null) ?? "").trim().toLowerCase() === nameKey &&
        (o.customer_email as string | null)?.trim().toLowerCase() !== email
    )
    .map((o) => o.id as string);
  if (ids.length === 0) {
    return NextResponse.json({ updated: 0 });
  }

  const { error: updateError } = await supabaseAdmin.from("orders").update({ customer_email: email }).in("id", ids);
  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }
  return NextResponse.json({ updated: ids.length });
}
