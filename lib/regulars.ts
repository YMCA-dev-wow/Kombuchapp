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

// Un client modifie ou saute une livraison au plus tard N jours avant elle :
// ensuite le producteur a déjà préparé les bouteilles.
export const CLIENT_CUTOFF_DAYS = 3;

// Première date que le client peut encore modifier.
export function clientMinDate(): string {
  return addDays(todayInParis(), CLIENT_CUTOFF_DAYS);
}

// Dates (jour donné de la semaine) comprises dans le délai de modification :
// quand un client crée, reprend ou déplace un régulier, on les marque comme
// sautées pour ne pas lui imposer une livraison à la dernière minute.
export function datesWithinCutoff(weekday: number): string[] {
  const today = todayInParis();
  const dates: string[] = [];
  for (let i = 0; i < CLIENT_CUTOFF_DAYS; i++) {
    const date = addDays(today, i);
    if (isoWeekday(date) === weekday) dates.push(date);
  }
  return dates;
}

// Livraisons prévues d'un régulier sur les prochaines semaines (d'après sa
// définition, sans dépendre de la création des commandes).
export function upcomingDeliveries(regular: RegularClient): { date: string; skipped: boolean; modifiable: boolean }[] {
  if (!regular.active) return [];
  const today = todayInParis();
  const minDate = clientMinDate();
  const list: { date: string; skipped: boolean; modifiable: boolean }[] = [];
  for (let i = 0; i < GENERATION_DAYS_AHEAD; i++) {
    const date = addDays(today, i);
    if (isoWeekday(date) !== regular.weekday) continue;
    list.push({ date, skipped: (regular.skipped_dates ?? []).includes(date), modifiable: date >= minDate });
  }
  return list;
}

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
  const rows: Record<string, unknown>[] = [];
  for (let i = 0; i < GENERATION_DAYS_AHEAD; i++) {
    const date = addDays(today, i);
    const weekday = isoWeekday(date);
    for (const regular of regulars as RegularClient[]) {
      if (regular.weekday !== weekday || (regular.skipped_dates ?? []).includes(date)) continue;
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
