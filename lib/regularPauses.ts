import "server-only";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { addDays, generateRecurringOrders, todayInParis } from "@/lib/regulars";

// Pauses des clients réguliers : plusieurs par client, chacune du jour A au
// jour B (inclus), la fin étant facultative (« sans fin »). Les livraisons
// tombant dans une pause ne sont pas créées (voir generateRecurringOrders) et
// celles déjà créées sont retirées, SAUF si elles sont déjà en F2 (bouteilles
// lancées : le producteur décide alors lui-même).

const DATE = /^\d{4}-\d{2}-\d{2}$/;

// Ajoute une pause à un régulier. `end` = null : sans fin.
export async function addPause(
  regularId: string,
  start: string,
  end: string | null,
  createdBy: "admin" | "client"
): Promise<{ ok: true; removed: number } | { ok: false; error: string }> {
  if (!DATE.test(start) || (end !== null && !DATE.test(end))) {
    return { ok: false, error: "Dates de pause invalides." };
  }
  if (start < todayInParis()) {
    return { ok: false, error: "La pause ne peut pas commencer dans le passé." };
  }
  if (end !== null && end < start) {
    return { ok: false, error: "La fin de la pause doit être après son début." };
  }

  const { error } = await supabaseAdmin
    .from("regular_pauses")
    .insert({ regular_id: regularId, start_date: start, end_date: end, created_by: createdBy });
  if (error) {
    return { ok: false, error: error.message };
  }

  // Livraisons déjà créées dans la plage (hors F2) : retirées.
  let query = supabaseAdmin
    .from("orders")
    .delete()
    .eq("recurring_id", regularId)
    .eq("delivery_status", "a_livrer")
    .eq("in_f2", false)
    .gte("delivery_date", start);
  if (end !== null) query = query.lte("delivery_date", end);
  const { data } = await query.select("id");
  return { ok: true, removed: data?.length ?? 0 };
}

// « Reprendre » : une pause déjà commencée prend fin hier, une pause à venir
// est supprimée. Les livraisons des 2 prochaines semaines sont recréées.
export async function endPause(regularId: string, pauseId: string): Promise<boolean> {
  const { data: pause } = await supabaseAdmin
    .from("regular_pauses")
    .select("*")
    .eq("id", pauseId)
    .eq("regular_id", regularId)
    .maybeSingle();
  if (!pause) return false;

  const today = todayInParis();
  if (pause.start_date >= today) {
    await supabaseAdmin.from("regular_pauses").delete().eq("id", pauseId);
  } else if (pause.end_date === null || pause.end_date >= today) {
    await supabaseAdmin.from("regular_pauses").update({ end_date: addDays(today, -1) }).eq("id", pauseId);
  }
  await generateRecurringOrders();
  return true;
}
