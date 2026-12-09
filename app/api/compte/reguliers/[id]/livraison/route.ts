import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getCurrentCustomer } from "@/lib/customerAuth";
import {
  addDays,
  clientMinDate,
  generateRecurringOrders,
  isoWeekday,
  todayInParis,
} from "@/lib/regulars";
import { GENERATION_DAYS_AHEAD } from "@/lib/regularsShared";
import type { RegularClient } from "@/lib/types";

// Le client saute (ou rétablit) UNE livraison de son régulier, par exemple
// pour ses vacances. Possible jusqu'à N jours avant la date (voir CLIENT_CUTOFF_DAYS).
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

  // La date doit être une vraie livraison prévue de ce régulier.
  const today = todayInParis();
  if (isoWeekday(date) !== regular.weekday || date < today || date > addDays(today, GENERATION_DAYS_AHEAD)) {
    return NextResponse.json({ error: "Cette date ne correspond à aucune de tes livraisons." }, { status: 400 });
  }
  if (date < clientMinDate()) {
    return NextResponse.json(
      { error: "Trop tard pour modifier cette livraison : contacte directement le producteur." },
      { status: 403 }
    );
  }

  const skipped = (regular.skipped_dates ?? []).filter((d) => d >= today);
  if (body.skip) {
    const next = Array.from(new Set([...skipped, date]));
    await supabaseAdmin.from("regular_clients").update({ skipped_dates: next }).eq("id", id);
    await supabaseAdmin
      .from("orders")
      .delete()
      .eq("recurring_id", id)
      .eq("recurring_date", date)
      .eq("delivery_status", "a_livrer");
  } else {
    await supabaseAdmin
      .from("regular_clients")
      .update({ skipped_dates: skipped.filter((d) => d !== date) })
      .eq("id", id);
    await generateRecurringOrders();
  }
  return NextResponse.json({ ok: true });
}
