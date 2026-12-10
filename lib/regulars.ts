import "server-only";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { GENERATION_DAYS_AHEAD, PLACEHOLDER_RECIPE } from "@/lib/regularsShared";
import type { RegularClient } from "@/lib/types";

// Date du jour à Paris, au format AAAA-MM-JJ (le serveur Vercel est en UTC).
export function todayInParis(): string {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Jour de la semaine ISO (1 = lundi … 7 = dimanche).
export function isoWeekday(iso: string): number {
  return new Date(`${iso}T00:00:00Z`).getUTCDay() || 7;
}

// Une livraison dont les bouteilles sont en F2 est « verrouillée » pour le
// client : il ne peut plus changer son goût ni la sauter (il peut seulement
// en changer la date). Voir lib/regularPauses.ts et les routes /api/compte.

// Une date de livraison choisie par un client : dans le futur proche, jamais dans le passé.
export const CLIENT_MAX_DAYS_AHEAD = 60;

// Crée les commandes des clients réguliers actifs pour les prochains jours
// (GENERATION_DAYS_AHEAD = 2 semaines : chaque régulier a donc 2 livraisons à
// venir). Idempotent : l'index unique (recurring_id, recurring_date) empêche
// tout doublon, et les semaines sautées ne sont jamais recréées. La commande
// est de type « saisie manuelle » (created_by = admin) : elle ne touche
// JAMAIS au stock de la boutique. Le goût est « à renseigner ».
export async function generateRecurringOrders(): Promise<number> {
  const { data: regulars, error } = await supabaseAdmin.from("regular_clients").select("*").eq("active", true);
  if (error) {
    console.error("[regulars] lecture des réguliers échouée:", error);
    return 0;
  }
  if (!regulars || regulars.length === 0) return 0;

  const today = todayInParis();

  // Pauses en cours ou à venir (début, fin facultative) de chaque régulier.
  const { data: pauseRows } = await supabaseAdmin
    .from("regular_pauses")
    .select("regular_id, start_date, end_date")
    .or(`end_date.is.null,end_date.gte.${today}`);
  const pausesByRegular = new Map<string, { start: string; end: string | null }[]>();
  for (const p of pauseRows ?? []) {
    const list = pausesByRegular.get(p.regular_id as string) ?? [];
    list.push({ start: p.start_date as string, end: p.end_date as string | null });
    pausesByRegular.set(p.regular_id as string, list);
  }
  const isPaused = (regularId: string, date: string) =>
    (pausesByRegular.get(regularId) ?? []).some((p) => date >= p.start && (p.end === null || date <= p.end));

  const rows: Record<string, unknown>[] = [];
  for (let i = 0; i < GENERATION_DAYS_AHEAD; i++) {
    const date = addDays(today, i);
    const weekday = isoWeekday(date);
    for (const regular of regulars as RegularClient[]) {
      if (regular.weekday !== weekday || (regular.skipped_dates ?? []).includes(date)) continue;
      if (isPaused(regular.id, date)) continue;
      rows.push({
        recipe_id: null,
        recipe_name_snapshot: PLACEHOLDER_RECIPE,
        quantity: regular.quantity,
        customer_name: regular.customer_name,
        order_type: regular.order_type,
        unit_amount: regular.order_type === "donne" ? null : regular.unit_amount,
        created_by: "admin",
        delivery_date: date,
        recurring_id: regular.id,
        recurring_date: date,
      });
    }
  }
  if (rows.length === 0) return 0;

  const { data, error: insertError } = await supabaseAdmin
    .from("orders")
    .upsert(rows, { onConflict: "recurring_id,recurring_date", ignoreDuplicates: true })
    .select("id");
  if (insertError) {
    console.error("[regulars] création des commandes échouée:", insertError);
    return 0;
  }
  return data?.length ?? 0;
}
