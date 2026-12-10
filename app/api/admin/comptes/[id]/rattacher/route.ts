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
  let body: { nameKey?: string; nameKeys?: string[] };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  // Un ou plusieurs noms à la fois (nameKeys) ; nameKey reste accepté.
  const rawKeys = Array.isArray(body.nameKeys) ? body.nameKeys : body.nameKey ? [body.nameKey] : [];
  const nameKeys = new Set(rawKeys.map((k) => String(k).trim().toLowerCase()).filter(Boolean));
  if (nameKeys.size === 0) {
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

  const nameKeysObj = Object.fromEntries([...nameKeys].map((k) => [k, true]));
  const ids = (orders ?? [])
    .filter(
      (o) =>
        ((o.customer_name as string | null) ?? "").trim().toLowerCase() in nameKeysObj &&
        (o.customer_email as string | null)?.trim().toLowerCase() !== email
    )
    .map((o) => o.id as string);

  if (ids.length > 0) {
    const { error: updateError } = await supabaseAdmin.from("orders").update({ customer_email: email }).in("id", ids);
    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 500 });
    }
  }

  // Les clients réguliers créés par le producteur à ce nom (pas encore reliés à
  // un compte) sont reliés au compte : le client les retrouve dans « Mon compte »
  // et peut les gérer, sans risque de doublon.
  const { data: regulars } = await supabaseAdmin.from("regular_clients").select("id, customer_name").is("customer_id", null);
  const regularIds = (regulars ?? [])
    .filter((r) => (r.customer_name as string).trim().toLowerCase() in nameKeysObj)
    .map((r) => r.id as string);
  if (regularIds.length > 0) {
    await supabaseAdmin.from("regular_clients").update({ customer_id: id }).in("id", regularIds);
  }

  return NextResponse.json({ updated: ids.length, linkedRegulars: regularIds.length });
}
