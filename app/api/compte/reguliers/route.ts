import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getCurrentCustomer } from "@/lib/customerAuth";
import { datesWithinCutoff, generateRecurringOrders } from "@/lib/regulars";

const MAX_QUANTITY = 12;
const MAX_REGULARS_PER_CUSTOMER = 3;

// Le client programme une livraison régulière (même quantité, même jour, chaque
// semaine). Le goût reste choisi par le producteur. Actif tout de suite ; les
// dates comprises dans le délai de modification sont sautées d'office.
export async function POST(request: NextRequest) {
  const customer = await getCurrentCustomer();
  if (!customer) {
    return NextResponse.json({ error: "non_connecte" }, { status: 401 });
  }
  if (!customer.name) {
    return NextResponse.json({ error: "Indique d'abord ton prénom / nom." }, { status: 400 });
  }

  let body: { quantity?: number; weekday?: number };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  const quantity = Number(body.quantity);
  const weekday = Number(body.weekday);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
    return NextResponse.json({ error: `La quantité doit être comprise entre 1 et ${MAX_QUANTITY}.` }, { status: 400 });
  }
  if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7) {
    return NextResponse.json({ error: "Jour de livraison invalide." }, { status: 400 });
  }

  const { count } = await supabaseAdmin
    .from("regular_clients")
    .select("*", { count: "exact", head: true })
    .eq("customer_id", customer.id);
  if ((count ?? 0) >= MAX_REGULARS_PER_CUSTOMER) {
    return NextResponse.json(
      { error: `Tu peux programmer ${MAX_REGULARS_PER_CUSTOMER} livraisons régulières au maximum.` },
      { status: 400 }
    );
  }

  const { data, error } = await supabaseAdmin
    .from("regular_clients")
    .insert({
      customer_name: customer.name,
      quantity,
      weekday,
      order_type: "vendu",
      unit_amount: null,
      customer_id: customer.id,
      created_by: "client",
      skipped_dates: datesWithinCutoff(weekday),
    })
    .select()
    .single();
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await generateRecurringOrders();
  return NextResponse.json({ regular: data }, { status: 201 });
}
