import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

// Statistiques de ventes pour l'onglet "Suivi" de l'espace producteur.
// Se base sur la table `orders` : ventes boutique, saisies manuelles et
// demandes "sur commande" une fois honorées (elles y deviennent des
// lignes de vente). Les demandes seulement validées ne comptent pas encore.

function getISOWeekLabel(date: Date): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-S${String(weekNo).padStart(2, "0")}`;
}

function getMonthLabel(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

type Row = {
  customer_name: string | null;
  recipe_name_snapshot: string;
  quantity: number;
  created_at: string;
  order_type: "vendu" | "donne";
  unit_amount: number | null;
  delivery_status: "a_livrer" | "livree";
  recurring_id: string | null;
};

function aggregateByPeriod(rows: Row[], labelFn: (d: Date) => string) {
  const periods = new Map<string, Map<string, number>>();
  const recipeNames = new Set<string>();

  for (const row of rows) {
    const label = labelFn(new Date(row.created_at));
    recipeNames.add(row.recipe_name_snapshot);
    if (!periods.has(label)) periods.set(label, new Map());
    const perRecipe = periods.get(label)!;
    perRecipe.set(row.recipe_name_snapshot, (perRecipe.get(row.recipe_name_snapshot) ?? 0) + row.quantity);
  }

  const sortedLabels = Array.from(periods.keys()).sort();
  const series = sortedLabels.map((label) => {
    const perRecipe = periods.get(label)!;
    const entry: Record<string, string | number> = { period: label };
    let total = 0;
    for (const name of recipeNames) {
      const qty = perRecipe.get(name) ?? 0;
      entry[name] = qty;
      total += qty;
    }
    entry.Total = total;
    return entry;
  });

  return { series, recipeNames: Array.from(recipeNames) };
}

// Par client (regroupés sans tenir compte de la casse), avec le détail par goût.
function aggregateByCustomer(rows: Row[]) {
  const customersMap = new Map<string, { name: string; total: number; recipes: Map<string, number> }>();
  for (const row of rows) {
    const name = (row.customer_name ?? "").trim() || "Client inconnu";
    const key = name.toLowerCase();
    const entry = customersMap.get(key) ?? { name, total: 0, recipes: new Map<string, number>() };
    entry.total += row.quantity;
    entry.recipes.set(row.recipe_name_snapshot, (entry.recipes.get(row.recipe_name_snapshot) ?? 0) + row.quantity);
    customersMap.set(key, entry);
  }
  return Array.from(customersMap.values())
    .map((c) => ({
      name: c.name,
      total: c.total,
      recipes: Array.from(c.recipes.entries())
        .map(([recipe, total]) => ({ name: recipe, total }))
        .sort((a, b) => b.total - a.total),
    }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "fr"));
}

export const dynamic = "force-dynamic";

export async function GET() {
  const [{ data, error }, { data: recipesData, error: recipesError }] = await Promise.all([
    supabaseAdmin
      .from("orders")
      .select(
        "customer_name, recipe_name_snapshot, quantity, created_at, order_type, unit_amount, delivery_status, recurring_id"
      )
      .eq("status", "confirmee")
      .order("created_at", { ascending: true }),
    supabaseAdmin.from("recipes").select("quantity"),
  ]);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (recipesError) {
    return NextResponse.json({ error: recipesError.message }, { status: 500 });
  }

  // Les livraisons de clients réguliers créées d'avance (2 semaines) ne sont
  // comptées qu'une fois livrées : tant qu'elles sont « à livrer », ce ne sont
  // que des prévisions et elles fausseraient les bouteilles parties et les sommes.
  const rows = ((data ?? []) as Row[]).filter((r) => !(r.recurring_id && r.delivery_status === "a_livrer"));

  const totalsMap = new Map<string, number>();
  let totalSoldOrGiven = 0;
  let totalRevenue = 0;
  for (const row of rows) {
    totalsMap.set(row.recipe_name_snapshot, (totalsMap.get(row.recipe_name_snapshot) ?? 0) + row.quantity);
    totalSoldOrGiven += row.quantity;
    if (row.order_type === "vendu" && row.unit_amount) {
      totalRevenue += Number(row.unit_amount);
    }
  }
  const totalsByRecipe = Array.from(totalsMap.entries())
    .map(([name, total]) => ({ name, total }))
    .sort((a, b) => b.total - a.total);

  // Par client, pour chaque filtre (toutes / vendues / offertes).
  const totalsByCustomer = {
    tous: aggregateByCustomer(rows),
    vendu: aggregateByCustomer(rows.filter((r) => r.order_type === "vendu")),
    donne: aggregateByCustomer(rows.filter((r) => r.order_type === "donne")),
  };

  const currentStock = (recipesData ?? []).reduce((sum, r) => sum + (r.quantity ?? 0), 0);

  const weekly = aggregateByPeriod(rows, getISOWeekLabel);
  const monthly = aggregateByPeriod(rows, getMonthLabel);

  return NextResponse.json({
    totalsByRecipe,
    totalsByCustomer,
    weekly: weekly.series,
    monthly: monthly.series,
    recipeNames: Array.from(new Set([...weekly.recipeNames, ...monthly.recipeNames])),
    totalProduced: currentStock + totalSoldOrGiven,
    currentStock,
    totalSoldOrGiven,
    totalRevenue,
  });
}
