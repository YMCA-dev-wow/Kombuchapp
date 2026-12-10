import "server-only";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { addDays, isoWeekday, todayInParis } from "@/lib/regulars";
import { PLACEHOLDER_RECIPE } from "@/lib/regularsShared";
import {
  REWIND_END,
  REWIND_MIN_BOTTLES,
  REWIND_START,
  REWIND_YEAR,
  type Rewind,
} from "@/lib/rewindShared";
import type { Customer } from "@/lib/customerAuth";

// Noms de clients exclus des comparaisons entre clients (classement, early
// adopters, record) : le producteur lui-même (comptes de test, dons...).
export const EXCLUDED_FROM_RANKINGS = ["ymca"];

type Row = {
  customer_name: string | null;
  customer_email: string | null;
  recipe_name_snapshot: string;
  quantity: number;
  order_type: "vendu" | "donne";
  created_at: string;
  delivery_date: string | null;
  delivery_status: "a_livrer" | "livree";
  recurring_id: string | null;
};

const nameKey = (row: Row) => (row.customer_name ?? "").trim().toLowerCase() || "client inconnu";

// Jour (AAAA-MM-JJ, heure de Paris) d'une commande : sa date de livraison, sinon son jour d'enregistrement.
function dayOf(row: Row): string {
  return row.delivery_date ?? new Date(row.created_at).toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
}

function weekKey(day: string): string {
  return addDays(day, -(isoWeekday(day) - 1));
}

// « Commandes » d'un client = jours distincts, avec le nombre de bouteilles de chaque jour.
function bottlesByDay(rows: Row[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const row of rows) map.set(dayOf(row), (map.get(dayOf(row)) ?? 0) + row.quantity);
  return map;
}

// Rewind de l'année d'un client, ou null (hors période, ou moins de
// REWIND_MIN_BOTTLES bouteilles sur l'année).
export async function computeRewind(customer: Customer): Promise<Rewind | null> {
  const today = todayInParis();
  if (today < REWIND_START || today > REWIND_END) return null;

  const [{ data: regularRows }, { data: orderRows, error }] = await Promise.all([
    supabaseAdmin.from("regular_clients").select("id").eq("customer_id", customer.id),
    supabaseAdmin
      .from("orders")
      .select(
        "customer_name, customer_email, recipe_name_snapshot, quantity, order_type, created_at, delivery_date, delivery_status, recurring_id"
      )
      .eq("status", "confirmee")
      .order("created_at", { ascending: true }),
  ]);
  if (error) {
    console.error("[rewind] lecture des commandes échouée:", error);
    return null;
  }
  const regularIds = new Set((regularRows ?? []).map((r) => r.id as string));

  // Comme dans le Suivi : les livraisons régulières créées d'avance et pas encore livrées sont des prévisions.
  const rows = ((orderRows ?? []) as Row[]).filter((r) => !(r.recurring_id && r.delivery_status === "a_livrer"));
  const yearPrefix = `${REWIND_YEAR}-`;
  const inYear = (r: Row) => dayOf(r).startsWith(yearPrefix);

  const email = customer.email.toLowerCase();
  const own = rows.filter(
    (r) => r.customer_email?.trim().toLowerCase() === email || (r.recurring_id && regularIds.has(r.recurring_id))
  );
  const ownYear = own.filter(inYear);
  const bottles = ownYear.reduce((sum, r) => sum + r.quantity, 0);
  if (bottles < REWIND_MIN_BOTTLES) return null;

  // --- Ses chiffres -------------------------------------------------------
  const days = bottlesByDay(ownYear);
  const sortedDays = Array.from(days.keys()).sort();
  const firstDay = sortedDays[0];
  const firstRow = ownYear.filter((r) => dayOf(r) === firstDay)[0];
  const realRecipe = (r: Row) => r.recipe_name_snapshot !== PLACEHOLDER_RECIPE;

  const months = Array.from({ length: 12 }, () => ({ bottles: 0, commandes: 0 }));
  for (const [day, count] of days) {
    const m = Number(day.slice(5, 7)) - 1;
    months[m].bottles += count;
    months[m].commandes += 1;
  }
  let recordIndex = 0;
  months.forEach((m, i) => {
    const best = months[recordIndex];
    if (m.commandes > best.commandes || (m.commandes === best.commandes && m.bottles > best.bottles)) recordIndex = i;
  });

  const byRecipe = new Map<string, number>();
  let bought = 0;
  let offered = 0;
  for (const r of ownYear) {
    if (r.order_type === "donne") offered += r.quantity;
    else bought += r.quantity;
    if (realRecipe(r)) byRecipe.set(r.recipe_name_snapshot, (byRecipe.get(r.recipe_name_snapshot) ?? 0) + r.quantity);
  }
  const recipeTotals = Array.from(byRecipe.entries())
    .map(([name, total]) => ({ name, total }))
    .sort((a, b) => b.total - a.total);
  const recipeBottles = recipeTotals.reduce((sum, r) => sum + r.total, 0);

  const menu = new Set(rows.filter(inYear).filter(realRecipe).map((r) => r.recipe_name_snapshot)).size;

  // Fidélité : plus longue série de semaines consécutives avec une commande, et jour préféré.
  const weeks = Array.from(new Set(sortedDays.map(weekKey))).sort();
  let longest = weeks.length > 0 ? 1 : 0;
  let run = 1;
  for (let i = 1; i < weeks.length; i++) {
    run = addDays(weeks[i - 1], 7) === weeks[i] ? run + 1 : 1;
    longest = Math.max(longest, run);
  }
  const weekdayCounts = new Map<number, number>();
  for (const day of sortedDays) weekdayCounts.set(isoWeekday(day), (weekdayCounts.get(isoWeekday(day)) ?? 0) + 1);
  const favoriteWeekday = Array.from(weekdayCounts.entries()).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];

  const biggestEntry = Array.from(days.entries()).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0];

  // --- Comparaison avec les autres clients (anonyme) ----------------------
  const ownNames = new Set(own.map(nameKey));
  if (customer.name) ownNames.add(customer.name.trim().toLowerCase());
  const ownExcluded = Array.from(ownNames).some((n) => EXCLUDED_FROM_RANKINGS.includes(n));

  const othersByName = new Map<string, Row[]>();
  for (const r of rows) {
    const key = nameKey(r);
    if (ownNames.has(key) || EXCLUDED_FROM_RANKINGS.includes(key)) continue;
    othersByName.set(key, [...(othersByName.get(key) ?? []), r]);
  }
  const others = Array.from(othersByName.values()).map((list) => {
    const yearRows = list.filter(inYear);
    const perDay = bottlesByDay(yearRows);
    return {
      total: yearRows.reduce((sum, r) => sum + r.quantity, 0),
      biggest: Math.max(0, ...perDay.values()),
      firstCreatedAt: list[0].created_at,
    };
  });
  const othersWithYear = others.filter((o) => o.total > 0);

  const position = 1 + othersWithYear.filter((o) => o.total > bottles).length;
  const rank = !ownExcluded && position <= 5 ? { position, of: othersWithYear.length + 1 } : null;
  const isRecord = !ownExcluded && biggestEntry[1] >= Math.max(0, ...others.map((o) => o.biggest));
  const ownFirstCreatedAt = own[0].created_at;
  const earlyAdopter = !ownExcluded && 1 + others.filter((o) => o.firstCreatedAt < ownFirstCreatedAt).length <= 5;

  return {
    year: REWIND_YEAR,
    name: customer.name ?? "",
    commandes: days.size,
    bottles,
    first: {
      day: firstDay,
      month: Number(firstDay.slice(5, 7)),
      recipe: firstRow && realRecipe(firstRow) ? firstRow.recipe_name_snapshot : null,
    },
    earlyAdopter,
    favorite:
      recipeTotals.length > 0
        ? {
            name: recipeTotals[0].name,
            total: recipeTotals[0].total,
            pct: Math.round((recipeTotals[0].total / recipeBottles) * 100),
          }
        : null,
    topRecipes: recipeTotals.slice(0, 3),
    recordMonth: { month: recordIndex + 1, ...months[recordIndex] },
    months,
    bought,
    offered,
    tasted: byRecipe.size,
    menu,
    rank,
    biggest: { bottles: biggestEntry[1], day: biggestEntry[0], isRecord },
    loyalty: longest >= 2 ? { weeks: longest, favoriteWeekday } : null,
    community: rows.filter(inYear).reduce((sum, r) => sum + r.quantity, 0),
  };
}
