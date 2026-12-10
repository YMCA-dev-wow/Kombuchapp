import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getCurrentCustomer } from "@/lib/customerAuth";
import { generateRecurringOrders, todayInParis } from "@/lib/regulars";
import type { RegularClient } from "@/lib/types";

const MAX_QUANTITY = 12;

// Le régulier doit appartenir au client connecté (sinon : introuvable).
async function ownedRegular(id: string, customerId: string): Promise<RegularClient | null> {
  const { data } = await supabaseAdmin
    .from("regular_clients")
    .select("*")
    .eq("id", id)
    .eq("customer_id", customerId)
    .maybeSingle();
  return (data as RegularClient | null) ?? null;
}

// Livraisons à venir qui ne sont pas encore en F2 : seules celles-là suivent
// les changements du client (une bouteille déjà lancée en F2 ne bouge plus).
async function upcomingEditableOrders(regularId: string) {
  return supabaseAdmin
    .from("orders")
    .select("id")
    .eq("recurring_id", regularId)
    .eq("delivery_status", "a_livrer")
    .eq("in_f2", false)
    .gte("recurring_date", todayInParis());
}

// Modification des réglages par défaut : quantité et jour de livraison. Les
// pauses, les sauts et les goûts ont leurs propres routes.
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const customer = await getCurrentCustomer();
  if (!customer) {
    return NextResponse.json({ error: "non_connecte" }, { status: 401 });
  }
  const { id } = await params;
  const before = await ownedRegular(id, customer.id);
  if (!before) {
    return NextResponse.json({ error: "Livraison régulière introuvable." }, { status: 404 });
  }

  let body: { quantity?: number; weekday?: number };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  const update: Record<string, unknown> = {};
  if (body.quantity !== undefined) {
    const quantity = Number(body.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      return NextResponse.json({ error: `La quantité doit être comprise entre 1 et ${MAX_QUANTITY}.` }, { status: 400 });
    }
    update.quantity = quantity;
  }
  if (body.weekday !== undefined) {
    const weekday = Number(body.weekday);
    if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7) {
      return NextResponse.json({ error: "Jour de livraison invalide." }, { status: 400 });
    }
    update.weekday = weekday;
  }
  if (Object.keys(update).length === 0) {
    return NextResponse.json({ regular: before });
  }
  update.skipped_dates = (before.skipped_dates ?? []).filter((d) => d >= todayInParis());

  const { data, error } = await supabaseAdmin.from("regular_clients").update(update).eq("id", id).select().single();
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Nouvelle quantité : appliquée aux livraisons à venir pas encore en F2.
  if (update.quantity !== undefined && update.quantity !== before.quantity) {
    await supabaseAdmin
      .from("orders")
      .update({ quantity: update.quantity })
      .eq("recurring_id", id)
      .eq("delivery_status", "a_livrer")
      .eq("in_f2", false)
      .gte("recurring_date", todayInParis());
  }
  // Nouveau jour par défaut : les livraisons à venir (hors F2) repartent de zéro
  // au nouveau jour. Pour déplacer UNE seule livraison, on change sa date.
  if (update.weekday !== undefined && update.weekday !== before.weekday) {
    const { data: editable } = await upcomingEditableOrders(id);
    const ids = (editable ?? []).map((o) => o.id as string);
    if (ids.length > 0) await supabaseAdmin.from("orders").delete().in("id", ids);
  }

  await generateRecurringOrders();
  return NextResponse.json({ regular: data });
}

// Le client arrête sa livraison régulière (les commandes déjà livrées restent).
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const customer = await getCurrentCustomer();
  if (!customer) {
    return NextResponse.json({ error: "non_connecte" }, { status: 401 });
  }
  const { id } = await params;
  const regular = await ownedRegular(id, customer.id);
  if (!regular) {
    return NextResponse.json({ error: "Livraison régulière introuvable." }, { status: 404 });
  }
  const { data: editable } = await upcomingEditableOrders(id);
  const ids = (editable ?? []).map((o) => o.id as string);
  if (ids.length > 0) await supabaseAdmin.from("orders").delete().in("id", ids);
  const { error } = await supabaseAdmin.from("regular_clients").delete().eq("id", id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
