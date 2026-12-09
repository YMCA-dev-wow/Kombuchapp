import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getCurrentCustomer } from "@/lib/customerAuth";
import { clientMinDate, datesWithinCutoff, generateRecurringOrders, todayInParis } from "@/lib/regulars";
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

// Livraisons à venir encore modifiables par le client (au moins N jours avant
// la date) : retirées quand il change de jour, met en pause ou arrête.
async function cancelModifiableDeliveries(regularId: string): Promise<void> {
  await supabaseAdmin
    .from("orders")
    .delete()
    .eq("recurring_id", regularId)
    .eq("delivery_status", "a_livrer")
    .gte("recurring_date", clientMinDate());
}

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

  let body: { quantity?: number; weekday?: number; active?: boolean };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  const update: Record<string, unknown> = {};
  let skipped = (before.skipped_dates ?? []).filter((d) => d >= todayInParis());

  if (body.quantity !== undefined) {
    const quantity = Number(body.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      return NextResponse.json({ error: `La quantité doit être comprise entre 1 et ${MAX_QUANTITY}.` }, { status: 400 });
    }
    update.quantity = quantity;
  }
  const newWeekday = body.weekday !== undefined ? Number(body.weekday) : before.weekday;
  if (body.weekday !== undefined) {
    if (!Number.isInteger(newWeekday) || newWeekday < 1 || newWeekday > 7) {
      return NextResponse.json({ error: "Jour de livraison invalide." }, { status: 400 });
    }
    update.weekday = newWeekday;
  }
  const newActive = typeof body.active === "boolean" ? body.active : before.active;
  if (typeof body.active === "boolean") update.active = newActive;

  const weekdayChanged = newWeekday !== before.weekday;
  const resumed = !before.active && newActive;
  const paused = before.active && !newActive;

  // Changement de jour ou pause : les livraisons à venir encore modifiables
  // sont annulées ; changement de jour ou reprise : les dates trop proches
  // sont sautées d'office (aucune bouteille imposée à la dernière minute).
  if (weekdayChanged || paused) await cancelModifiableDeliveries(id);
  if (weekdayChanged || resumed) skipped = Array.from(new Set([...skipped, ...datesWithinCutoff(newWeekday)]));
  update.skipped_dates = skipped;

  const { data, error } = await supabaseAdmin.from("regular_clients").update(update).eq("id", id).select().single();
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Nouvelle quantité : appliquée aux livraisons à venir encore modifiables.
  if (update.quantity !== undefined && update.quantity !== before.quantity) {
    await supabaseAdmin
      .from("orders")
      .update({ quantity: update.quantity })
      .eq("recurring_id", id)
      .eq("delivery_status", "a_livrer")
      .gte("recurring_date", clientMinDate());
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
  await cancelModifiableDeliveries(id);
  const { error } = await supabaseAdmin.from("regular_clients").delete().eq("id", id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
