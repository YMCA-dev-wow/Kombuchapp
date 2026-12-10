import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getCurrentCustomer } from "@/lib/customerAuth";
import { EXCLUDED_FROM_RANKINGS } from "@/lib/rewind";

// Statistiques personnelles du client connecté. Il ne reçoit que SES chiffres
// et son classement anonyme : jamais le nom ni les quantités d'un autre client.

type Row = {
  customer_name: string | null;
  customer_email: string | null;
  recipe_name_snapshot: string;
  quantity: number;
  order_type: "vendu" | "donne";
  created_at: string;
  delivery_status: "a_livrer" | "livree";
  recurring_id: string | null;
};

const MAX_MONTHS = 12;

export async function GET() {
  const customer = await getCurrentCustomer();
  if (!customer) {
    return NextResponse.json({ error: "non_connecte" }, { status: 401 });
  }

  const [{ data: regularRows }, { data: orderRows, error }] = await Promise.all([
    supabaseAdmin.from("regular_clients").select("id").eq("customer_id", customer.id),
    supabaseAdmin
      .from("orders")
      .select(
        "customer_name, customer_email, recipe_name_snapshot, quantity, order_type, created_at, delivery_status, recurring_id"
      )
      .eq("status", "confirmee")
      .order("created_at", { ascending: true }),
  ]);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  const regularIds = new Set((regularRows ?? []).map((r) => r.id as string));

  // Comme dans le Suivi du producteur : les livraisons régulières créées
  // d'avance (« à livrer ») ne sont que des prévisions, elles ne comptent pas.
  const rows = ((orderRows ?? []) as Row[]).filter((r) => !(r.recurring_id && r.delivery_status === "a_livrer"));

  // Ses commandes : son adresse email, ou ses livraisons régulières (jamais par nom).
  const email = customer.email.toLowerCase();
  const own = rows.filter(
    (r) => r.customer_email?.trim().toLowerCase() === email || (r.recurring_id && regularIds.has(r.recurring_id))
  );

  // Liste globale des goûts (même ordre que dans le Suivi : couleurs identiques).
  const recipeNames: string[] = [];
  for (const row of rows) {
    if (!recipeNames.includes(row.recipe_name_snapshot)) recipeNames.push(row.recipe_name_snapshot);
  }

  let bought = 0;
  let offered = 0;
  const byRecipeMap = new Map<string, number>();
  const byMonthMap = new Map<string, Map<string, number>>();
  for (const row of own) {
    if (row.order_type === "donne") offered += row.quantity;
    else bought += row.quantity;
    byRecipeMap.set(row.recipe_name_snapshot, (byRecipeMap.get(row.recipe_name_snapshot) ?? 0) + row.quantity);
    const month = row.created_at.slice(0, 7);
    const perRecipe = byMonthMap.get(month) ?? new Map<string, number>();
    perRecipe.set(row.recipe_name_snapshot, (perRecipe.get(row.recipe_name_snapshot) ?? 0) + row.quantity);
    byMonthMap.set(month, perRecipe);
  }
  const total = bought + offered;

  const byRecipe = Array.from(byRecipeMap.entries())
    .map(([name, count]) => ({ name, total: count }))
    .sort((a, b) => b.total - a.total);

  const months = Array.from(byMonthMap.keys()).sort().slice(-MAX_MONTHS);
  const byMonth = months.map((month) => {
    const perRecipe = byMonthMap.get(month)!;
    const entry: Record<string, string | number> = { period: month };
    let monthTotal = 0;
    for (const name of byRecipeMap.keys()) {
      const count = perRecipe.get(name) ?? 0;
      entry[name] = count;
      monthTotal += count;
    }
    entry.Total = monthTotal;
    return entry;
  });

  // Classement parmi les clients (bouteilles commandées, offertes et achetées
  // confondues). Les clients sont regroupés par nom, comme dans le Suivi ; les
  // noms utilisés sur ses propres commandes ne sont pas comptés comme « autres ».
  const ownNames = new Set(own.map((r) => (r.customer_name ?? "").trim().toLowerCase()));
  if (customer.name) ownNames.add(customer.name.trim().toLowerCase());
  const totalsByName = new Map<string, number>();
  for (const row of rows) {
    const key = (row.customer_name ?? "").trim().toLowerCase() || "client inconnu";
    totalsByName.set(key, (totalsByName.get(key) ?? 0) + row.quantity);
  }
  const others = Array.from(totalsByName.entries())
    .filter(([name]) => !ownNames.has(name) && !EXCLUDED_FROM_RANKINGS.includes(name))
    .map(([, count]) => count);
  const rank =
    total > 0
      ? {
          position: 1 + others.filter((count) => count > total).length,
          of: others.length + 1,
          // Part des autres clients ayant commandé moins de bouteilles que lui.
          ahead: others.length > 0 ? Math.round((100 * others.filter((count) => count < total).length) / others.length) : 0,
        }
      : null;

  return NextResponse.json({
    total,
    bought,
    offered,
    byRecipe,
    byMonth,
    recipeNames,
    monthRecipes: Array.from(byRecipeMap.keys()),
    rank,
  });
}
