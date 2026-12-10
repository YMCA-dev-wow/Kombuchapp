import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getCurrentCustomer } from "@/lib/customerAuth";
import { addDays, todayInParis, CLIENT_MAX_DAYS_AHEAD } from "@/lib/regulars";
import { PLACEHOLDER_RECIPE } from "@/lib/regularsShared";

// Le client modifie UNE livraison de son régulier :
// - son goût (un goût du catalogue, ou « au choix du producteur ») : impossible
//   une fois les bouteilles en F2 ;
// - sa date de livraison : toujours possible (même en F2), jamais dans le passé.
// La livraison doit appartenir à l'un de SES clients réguliers.
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ orderId: string }> }
) {
  const customer = await getCurrentCustomer();
  if (!customer) {
    return NextResponse.json({ error: "non_connecte" }, { status: 401 });
  }
  const { orderId } = await params;

  let body: { recipeName?: string | null; deliveryDate?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  const { data: order } = await supabaseAdmin
    .from("orders")
    .select("id, recurring_id, in_f2, delivery_status")
    .eq("id", orderId)
    .maybeSingle();
  if (!order || !order.recurring_id || order.delivery_status !== "a_livrer") {
    return NextResponse.json({ error: "Livraison introuvable." }, { status: 404 });
  }
  const { data: regular } = await supabaseAdmin
    .from("regular_clients")
    .select("id")
    .eq("id", order.recurring_id)
    .eq("customer_id", customer.id)
    .maybeSingle();
  if (!regular) {
    return NextResponse.json({ error: "Livraison introuvable." }, { status: 404 });
  }

  const update: Record<string, unknown> = {};

  if (body.recipeName !== undefined) {
    if (order.in_f2) {
      return NextResponse.json(
        { error: "Cette livraison est déjà en préparation (F2) : son goût ne peut plus changer." },
        { status: 403 }
      );
    }
    const wanted = (body.recipeName ?? "").trim();
    if (wanted === "") {
      // « Au choix du producteur »
      update.recipe_name_snapshot = PLACEHOLDER_RECIPE;
      update.recipe_id = null;
      update.flavor_set_by = null;
    } else {
      const { data: recipes } = await supabaseAdmin.from("recipes").select("id, name").eq("active", true);
      const match = (recipes ?? []).find((r) => (r.name as string).trim().toLowerCase() === wanted.toLowerCase());
      if (!match) {
        return NextResponse.json({ error: "Ce goût n'est pas proposé." }, { status: 400 });
      }
      update.recipe_name_snapshot = match.name;
      update.recipe_id = null; // une commande régulière ne touche jamais au stock de la boutique
      update.flavor_set_by = "client";
    }
  }

  if (body.deliveryDate !== undefined) {
    const date = body.deliveryDate;
    const today = todayInParis();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return NextResponse.json({ error: "Date invalide." }, { status: 400 });
    }
    if (date < today) {
      return NextResponse.json({ error: "La date de livraison ne peut pas être dans le passé." }, { status: 400 });
    }
    if (date > addDays(today, CLIENT_MAX_DAYS_AHEAD)) {
      return NextResponse.json({ error: "Cette date est trop lointaine." }, { status: 400 });
    }
    update.delivery_date = date;
  }

  if (Object.keys(update).length === 0) {
    return NextResponse.json({ error: "Rien à modifier." }, { status: 400 });
  }
  const { error } = await supabaseAdmin.from("orders").update(update).eq("id", orderId);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
