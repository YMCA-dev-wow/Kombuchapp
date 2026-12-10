import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getCurrentCustomer, getCustomerSession } from "@/lib/customerAuth";
import { addDays, generateRecurringOrders, todayInParis } from "@/lib/regulars";
import { GENERATION_DAYS_AHEAD, PLACEHOLDER_RECIPE } from "@/lib/regularsShared";
import type { RegularClient } from "@/lib/types";

// Espace « Mon compte » : le client ne voit et ne modifie QUE ses propres
// données (compte, régulier rattaché à son compte, commandes retrouvées par
// son adresse email ou par ses livraisons régulières, jamais par son nom).

type HistoryRow = {
  id: string;
  recipe_name_snapshot: string;
  quantity: number;
  created_at: string;
  delivery_date: string | null;
  delivery_status: "a_livrer" | "livree";
  recurring_id: string | null;
};

type DeliveryRow = {
  id: string;
  recurring_id: string;
  recurring_date: string;
  delivery_date: string;
  recipe_name_snapshot: string;
  in_f2: boolean;
  flavor_set_by: "client" | "admin" | null;
};

export async function GET() {
  const customer = await getCurrentCustomer();
  if (!customer) {
    return NextResponse.json({ error: "non_connecte" }, { status: 401 });
  }

  // Session glissante : on repart pour 6 mois à chaque visite.
  const session = await getCustomerSession();
  session.customerId = customer.id;
  await session.save();

  // Les livraisons des 2 prochaines semaines existent (idempotent).
  await generateRecurringOrders();
  const today = todayInParis();

  const { data: regularRows } = await supabaseAdmin
    .from("regular_clients")
    .select("*")
    .eq("customer_id", customer.id)
    .order("created_at", { ascending: true });
  const regularList = (regularRows ?? []) as RegularClient[];
  const regularIds = regularList.map((r) => r.id);

  const [{ data: orderRows }, { data: pauseRows }, { data: recipeRows }] = await Promise.all([
    regularIds.length > 0
      ? supabaseAdmin
          .from("orders")
          .select("id, recurring_id, recurring_date, delivery_date, recipe_name_snapshot, in_f2, flavor_set_by")
          .in("recurring_id", regularIds)
          .eq("delivery_status", "a_livrer")
          .gte("delivery_date", today)
          .order("delivery_date", { ascending: true })
      : Promise.resolve({ data: [] as DeliveryRow[] }),
    regularIds.length > 0
      ? supabaseAdmin
          .from("regular_pauses")
          .select("id, regular_id, start_date, end_date")
          .in("regular_id", regularIds)
          .or(`end_date.is.null,end_date.gte.${today}`)
          .order("start_date", { ascending: true })
      : Promise.resolve({ data: [] as { id: string; regular_id: string; start_date: string; end_date: string | null }[] }),
    supabaseAdmin.from("recipes").select("name, is_featured").eq("active", true).order("name"),
  ]);
  const orders = (orderRows ?? []) as DeliveryRow[];
  const pauses = pauseRows ?? [];

  const windowEnd = addDays(today, GENERATION_DAYS_AHEAD);
  const regulars = regularList.map((r) => {
    const mine = orders.filter((o) => o.recurring_id === r.id);
    const deliveries = mine.map((o) => ({
      orderId: o.id,
      date: o.delivery_date,
      recurringDate: o.recurring_date,
      recipe: o.recipe_name_snapshot === PLACEHOLDER_RECIPE ? null : o.recipe_name_snapshot,
      locked: o.in_f2,
      flavorBy: o.flavor_set_by,
      skipped: false,
    }));
    // Livraisons sautées à venir (sans commande), pour pouvoir les rétablir.
    const existingDates = new Set(mine.map((o) => o.recurring_date));
    const skipped = (r.skipped_dates ?? [])
      .filter((d) => d >= today && d <= windowEnd && !existingDates.has(d))
      .map((d) => ({
        orderId: null,
        date: d,
        recurringDate: d,
        recipe: null,
        locked: false,
        flavorBy: null,
        skipped: true,
      }));
    return {
      id: r.id,
      quantity: r.quantity,
      weekday: r.weekday,
      deliveries: [...deliveries, ...skipped].sort((a, b) => (a.date < b.date ? -1 : 1)),
      pauses: pauses
        .filter((p) => p.regular_id === r.id)
        .map((p) => ({ id: p.id, start: p.start_date, end: p.end_date })),
    };
  });

  // Historique : commandes passées avec son adresse email (jokers LIKE
  // neutralisés) + livraisons de ses clients réguliers déjà livrées.
  const emailPattern = customer.email.replace(/[\\%_]/g, "\\$&");
  const select = "id, recipe_name_snapshot, quantity, created_at, delivery_date, delivery_status, recurring_id";
  const [byEmail, byRegular] = await Promise.all([
    supabaseAdmin
      .from("orders")
      .select(select)
      .eq("status", "confirmee")
      .ilike("customer_email", emailPattern)
      .order("created_at", { ascending: false })
      .limit(60),
    regularIds.length > 0
      ? supabaseAdmin
          .from("orders")
          .select(select)
          .eq("status", "confirmee")
          .in("recurring_id", regularIds)
          .eq("delivery_status", "livree")
          .order("created_at", { ascending: false })
          .limit(60)
      : Promise.resolve({ data: [] as HistoryRow[] }),
  ]);
  const merged = new Map<string, HistoryRow>();
  for (const row of [...((byEmail.data ?? []) as HistoryRow[]), ...((byRegular.data ?? []) as HistoryRow[])]) {
    merged.set(row.id, row);
  }
  const history = Array.from(merged.values())
    // Les livraisons régulières à venir sont déjà affichées plus haut.
    .filter((o) => !(o.recurring_id && o.delivery_status === "a_livrer"))
    .map((o) => ({
      id: o.id,
      date: o.delivery_date ?? o.created_at.slice(0, 10),
      recipe: o.recipe_name_snapshot,
      quantity: o.quantity,
      delivered: o.delivery_status === "livree",
    }))
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, 50);

  return NextResponse.json({
    customer: { email: customer.email, name: customer.name },
    regulars,
    history,
    today,
    recipes: (recipeRows ?? []).map((r) => ({ name: r.name as string, featured: r.is_featured === true })),
  });
}

// Nom d'affichage (utilisé sur les commandes du client).
export async function PATCH(request: NextRequest) {
  const customer = await getCurrentCustomer();
  if (!customer) {
    return NextResponse.json({ error: "non_connecte" }, { status: 401 });
  }
  let body: { name?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  const name = (body.name ?? "").trim();
  if (!name || name.length > 60) {
    return NextResponse.json({ error: "Indique ton prénom / nom (60 caractères maximum)." }, { status: 400 });
  }

  const { error } = await supabaseAdmin.from("customers").update({ name }).eq("id", customer.id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Le nom suit sur ses clients réguliers et sur leurs livraisons à venir.
  const { data: regulars } = await supabaseAdmin
    .from("regular_clients")
    .update({ customer_name: name })
    .eq("customer_id", customer.id)
    .select("id");
  const ids = (regulars ?? []).map((r) => r.id as string);
  if (ids.length > 0) {
    await supabaseAdmin
      .from("orders")
      .update({ customer_name: name })
      .in("recurring_id", ids)
      .eq("delivery_status", "a_livrer")
      .gte("recurring_date", todayInParis());
  }
  return NextResponse.json({ ok: true });
}

// Suppression du compte : ses clients réguliers et leurs livraisons à venir
// disparaissent. Ses commandes déjà enregistrées restent dans le registre du
// producteur (comptabilité).
export async function DELETE() {
  const customer = await getCurrentCustomer();
  if (!customer) {
    return NextResponse.json({ error: "non_connecte" }, { status: 401 });
  }
  const { data: regulars } = await supabaseAdmin
    .from("regular_clients")
    .select("id")
    .eq("customer_id", customer.id);
  const ids = (regulars ?? []).map((r) => r.id as string);
  if (ids.length > 0) {
    await supabaseAdmin
      .from("orders")
      .delete()
      .in("recurring_id", ids)
      .eq("delivery_status", "a_livrer")
      .gte("recurring_date", todayInParis());
  }
  const { error } = await supabaseAdmin.from("customers").delete().eq("id", customer.id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  await supabaseAdmin.from("login_requests").delete().eq("email", customer.email);
  const session = await getCustomerSession();
  session.destroy();
  return NextResponse.json({ ok: true });
}
