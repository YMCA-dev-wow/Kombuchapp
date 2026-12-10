import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { PLACEHOLDER_RECIPE } from "@/lib/regularsShared";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  let body: Partial<{
    recipeName: string;
    quantity: number;
    customerName: string;
    createdAt: string;
    orderType: "vendu" | "donne";
    unitAmount: number | null;
    deliveryStatus: "a_livrer" | "livree";
    pickupStatus: "a_recuperer" | "recuperee";
    inF2: boolean;
    deliveryDate: string | null;
  }>;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  const update: Record<string, unknown> = {};
  if (body.recipeName !== undefined) {
    update.recipe_name_snapshot = body.recipeName.trim();
    // Le producteur a choisi le goût (sauf s'il remet « Goût à renseigner »).
    update.flavor_set_by = body.recipeName.trim() === PLACEHOLDER_RECIPE ? null : "admin";
  }
  if (body.quantity !== undefined) update.quantity = body.quantity;
  if (body.customerName !== undefined) update.customer_name = body.customerName.trim();
  if (body.createdAt !== undefined) update.created_at = new Date(body.createdAt).toISOString();
  if (body.orderType !== undefined) {
    update.order_type = body.orderType;
    if (body.orderType === "donne") update.unit_amount = null;
  }
  if (body.unitAmount !== undefined && body.orderType !== "donne") update.unit_amount = body.unitAmount;
  if (body.deliveryStatus !== undefined) update.delivery_status = body.deliveryStatus;
  if (body.pickupStatus !== undefined) update.pickup_status = body.pickupStatus;
  if (typeof body.inF2 === "boolean") update.in_f2 = body.inF2;
  if (body.deliveryDate !== undefined) {
    if (body.deliveryDate !== null && !/^\d{4}-\d{2}-\d{2}$/.test(body.deliveryDate)) {
      return NextResponse.json({ error: "Date de livraison invalide." }, { status: 400 });
    }
    update.delivery_date = body.deliveryDate;
  }
  // Une bouteille pas encore livrée ne peut pas être "récupérée" : en
  // repassant une commande "à livrer", on remet le statut bouteille à zéro.
  if (body.deliveryStatus === "a_livrer") update.pickup_status = "a_recuperer";

  const { data, error } = await supabaseAdmin
    .from("orders")
    .update(update)
    .eq("id", id)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ order: data });
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  // Livraison d'un client régulier supprimée = semaine sautée : on retient sa
  // date pour ne pas la recréer automatiquement (le client reste régulier).
  const { data: existing } = await supabaseAdmin
    .from("orders")
    .select("recurring_id, recurring_date")
    .eq("id", id)
    .single();
  if (existing?.recurring_id && existing.recurring_date) {
    const { data: regular } = await supabaseAdmin
      .from("regular_clients")
      .select("skipped_dates")
      .eq("id", existing.recurring_id)
      .single();
    if (regular) {
      const skipped = Array.from(new Set([...(regular.skipped_dates ?? []), existing.recurring_date]));
      await supabaseAdmin.from("regular_clients").update({ skipped_dates: skipped }).eq("id", existing.recurring_id);
    }
  }

  const { error } = await supabaseAdmin.from("orders").delete().eq("id", id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
