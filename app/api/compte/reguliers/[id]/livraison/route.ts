import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getCurrentCustomer } from "@/lib/customerAuth";
import { addDays, generateRecurringOrders, isoWeekday, todayInParis } from "@/lib/regulars";
import { GENERATION_DAYS_AHEAD } from "@/lib/regularsShared";
import type { RegularClient } from "@/lib/types";

// Le client saute (ou rétablit) UNE livraison de son régulier, par exemple
// pour une absence ponctuelle. Une livraison déjà en F2 (bouteilles lancées)
// ne peut plus être sautée : il peut seulement en changer la date.
// `date` = date d'origine de la livraison (recurringDate).
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const customer = await getCurrentCustomer();
  if (!customer) {
    return NextResponse.json({ error: "non_connecte" }, { status: 401 });
  }
  const { id } = await params;
  let body: { date?: string; skip?: boolean };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  const date = body.date ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || typeof body.skip !== "boolean") {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  const { data } = await supabaseAdmin
    .from("regular_clients")
    .select("*")
    .eq("id", id)
    .eq("customer_id", customer.id)
    .maybeSingle();
  const regular = data as RegularClient | null;
  if (!regular) {
    return NextResponse.json({ error: "Livraison régulière introuvable." }, { status: 404 });
  }

  // La date doit être une vraie livraison prévue de ce régulier (jamais dans le passé).
  const today = todayInParis();
  if (isoWeekday(date) !== regular.weekday || date < today || date > addDays(today, GENERATION_DAYS_AHEAD)) {
    return NextResponse.json({ error: "Cette date ne correspond à aucune de tes livraisons." }, { status: 400 });
  }

  const skipped = (regular.skipped_dates ?? []).filter((d) => d >= today);
  if (body.skip) {
    const { data: order } = await supabaseAdmin
      .from("orders")
      .select("id, in_f2")
      .eq("recurring_id", id)
      .eq("recurring_date", date)
      .eq("delivery_status", "a_livrer")
      .maybeSingle();
    if (order?.in_f2) {
      return NextResponse.json(
        { error: "Cette livraison est déjà en préparation : tu peux seulement en changer la date." },
        { status: 403 }
      );
    }
    const next = Array.from(new Set([...skipped, date]));
    await supabaseAdmin.from("regular_clients").update({ skipped_dates: next }).eq("id", id);
    if (order) await supabaseAdmin.from("orders").delete().eq("id", order.id);
  } else {
    await supabaseAdmin
      .from("regular_clients")
      .update({ skipped_dates: skipped.filter((d) => d !== date) })
      .eq("id", id);
    await generateRecurringOrders();
  }
  return NextResponse.json({ ok: true });
}
