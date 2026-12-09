import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { generateRecurringOrders, todayInParis } from "@/lib/regulars";
import { PLACEHOLDER_RECIPE } from "@/lib/regularsShared";
import { resolveCustomerId } from "@/lib/customerLink";
import type { RegularClient } from "@/lib/types";

// Livraisons à venir d'un régulier dont le goût n'est pas encore renseigné
// (les seules qu'on retire automatiquement : si le producteur a déjà choisi
// un goût, la commande reste telle quelle).
async function removeUpcomingPlaceholderOrders(regularId: string): Promise<number> {
  const { data } = await supabaseAdmin
    .from("orders")
    .delete()
    .eq("recurring_id", regularId)
    .eq("delivery_status", "a_livrer")
    .eq("recipe_name_snapshot", PLACEHOLDER_RECIPE)
    .gte("recurring_date", todayInParis())
    .select("id");
  return data?.length ?? 0;
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  let body: {
    customerName?: string;
    quantity?: number;
    weekday?: number;
    orderType?: "vendu" | "donne";
    unitAmount?: number | null;
    active?: boolean;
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

  const { data: current, error: readError } = await supabaseAdmin
    .from("regular_clients")
    .select("*")
    .eq("id", id)
    .single();
  if (readError || !current) {
    return NextResponse.json({ error: "Client régulier introuvable." }, { status: 404 });
  }
  const before = current as RegularClient;

  const update: Record<string, unknown> = {};
  if (body.customerName !== undefined) {
    const name = body.customerName.trim();
    if (!name) return NextResponse.json({ error: "Le nom du client est obligatoire." }, { status: 400 });
    update.customer_name = name;
  }
  if (body.quantity !== undefined) {
    const quantity = Number(body.quantity);
    if (!Number.isInteger(quantity) || quantity < 1) {
      return NextResponse.json({ error: "La quantité doit être un nombre entier d'au moins 1." }, { status: 400 });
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
  if (body.orderType !== undefined) {
    update.order_type = body.orderType === "donne" ? "donne" : "vendu";
    if (body.orderType === "donne") update.unit_amount = null;
  }
  if (body.unitAmount !== undefined && body.orderType !== "donne") update.unit_amount = body.unitAmount;
  if (typeof body.active === "boolean") update.active = body.active;
  if (link.customerId !== undefined) update.customer_id = link.customerId;

  const { data, error } = await supabaseAdmin
    .from("regular_clients")
    .update(update)
    .eq("id", id)
    .select()
    .single();
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  const after = data as RegularClient;

  let removed = 0;
  // Pause, ou changement de jour : les livraisons à venir sans goût renseigné
  // sont retirées (celles du nouveau jour sont recréées plus bas).
  if ((before.active && !after.active) || before.weekday !== after.weekday) {
    removed = await removeUpcomingPlaceholderOrders(id);
  }

  // Nom, quantité, type ou montant modifiés : mis à jour sur les livraisons à
  // venir déjà créées (seulement les champs qui ont changé).
  const propagate: Record<string, unknown> = {};
  if (before.customer_name !== after.customer_name) propagate.customer_name = after.customer_name;
  if (before.quantity !== after.quantity) propagate.quantity = after.quantity;
  if (before.order_type !== after.order_type) propagate.order_type = after.order_type;
  if (before.unit_amount !== after.unit_amount || before.order_type !== after.order_type) {
    propagate.unit_amount = after.order_type === "donne" ? null : after.unit_amount;
  }
  if (Object.keys(propagate).length > 0) {
    await supabaseAdmin
      .from("orders")
      .update(propagate)
      .eq("recurring_id", id)
      .eq("delivery_status", "a_livrer")
      .gte("recurring_date", todayInParis());
  }

  const generated = await generateRecurringOrders();
  return NextResponse.json({ regular: after, removed, generated });
}

// Supprime un client régulier : plus aucune commande n'est créée pour lui. Ses
// commandes déjà enregistrées restent (seules les livraisons à venir sans goût
// renseigné sont retirées).
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const removed = await removeUpcomingPlaceholderOrders(id);
  const { error } = await supabaseAdmin.from("regular_clients").delete().eq("id", id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, removed });
}
