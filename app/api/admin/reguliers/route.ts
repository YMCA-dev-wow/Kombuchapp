import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { generateRecurringOrders, todayInParis } from "@/lib/regulars";
import { PLACEHOLDER_RECIPE } from "@/lib/regularsShared";
import { resolveCustomerId } from "@/lib/customerLink";

// Clients réguliers (commandes récurrentes). Protégé par proxy.ts (session admin).

export async function GET() {
  // Les livraisons des 2 prochaines semaines existent (idempotent).
  await generateRecurringOrders();
  const today = todayInParis();

  const [{ data, error }, { data: pauses }, { data: orders }] = await Promise.all([
    supabaseAdmin
      .from("regular_clients")
      .select("*, customers(email, name)")
      .order("created_at", { ascending: true }),
    supabaseAdmin
      .from("regular_pauses")
      .select("id, regular_id, start_date, end_date, created_by")
      .or(`end_date.is.null,end_date.gte.${today}`)
      .order("start_date", { ascending: true }),
    supabaseAdmin
      .from("orders")
      .select("id, recurring_id, recurring_date, delivery_date, recipe_name_snapshot, in_f2, flavor_set_by")
      .not("recurring_id", "is", null)
      .eq("delivery_status", "a_livrer")
      .gte("delivery_date", today)
      .order("delivery_date", { ascending: true }),
  ]);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const regulars = (data ?? []).map((r) => ({
    ...r,
    pauses: (pauses ?? []).filter((p) => p.regular_id === r.id),
    upcoming: (orders ?? [])
      .filter((o) => o.recurring_id === r.id)
      .map((o) => ({
        id: o.id,
        date: o.delivery_date,
        recipe: o.recipe_name_snapshot,
        placeholder: o.recipe_name_snapshot === PLACEHOLDER_RECIPE,
        inF2: o.in_f2,
        flavorBy: o.flavor_set_by,
      })),
  }));
  return NextResponse.json({ regulars });
}

export async function POST(request: NextRequest) {
  let body: {
    customerName?: string;
    quantity?: number;
    weekday?: number;
    orderType?: "vendu" | "donne";
    unitAmount?: number | null;
    customerEmail?: string | null;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  const link = await resolveCustomerId(body.customerEmail);
  if (!link.ok) {
    return NextResponse.json({ error: link.error }, { status: 400 });
  }

  const customerName = (body.customerName ?? "").trim();
  const quantity = Number(body.quantity);
  const weekday = Number(body.weekday);
  if (!customerName) {
    return NextResponse.json({ error: "Le nom du client est obligatoire." }, { status: 400 });
  }
  if (!Number.isInteger(quantity) || quantity < 1) {
    return NextResponse.json({ error: "La quantité doit être un nombre entier d'au moins 1." }, { status: 400 });
  }
  if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7) {
    return NextResponse.json({ error: "Jour de livraison invalide." }, { status: 400 });
  }
  const orderType = body.orderType === "donne" ? "donne" : "vendu";

  const { data, error } = await supabaseAdmin
    .from("regular_clients")
    .insert({
      customer_name: customerName,
      quantity,
      weekday,
      order_type: orderType,
      unit_amount: orderType === "donne" ? null : (body.unitAmount ?? null),
      customer_id: link.customerId ?? null,
    })
    .select()
    .single();
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Ses livraisons des 2 prochaines semaines apparaissent tout de suite.
  const generated = await generateRecurringOrders();
  return NextResponse.json({ regular: data, generated }, { status: 201 });
}
