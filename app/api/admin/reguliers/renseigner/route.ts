import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { PLACEHOLDER_RECIPE } from "@/lib/regularsShared";

// Applique d'un coup un goût à toutes les livraisons de clients réguliers dont
// le goût n'est pas renseigné, sur une période (par exemple une semaine). Ne
// touche JAMAIS aux livraisons dont le goût est déjà choisi (par le client ou
// par le producteur). Protégé par proxy.ts (session admin).
export async function POST(request: NextRequest) {
  let body: { from?: string; to?: string; recipeName?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  const from = body.from ?? "";
  const to = body.to ?? "";
  const wanted = (body.recipeName ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from) {
    return NextResponse.json({ error: "Période invalide." }, { status: 400 });
  }
  if (!wanted) {
    return NextResponse.json({ error: "Choisis un goût." }, { status: 400 });
  }

  // Orthographe du catalogue.
  const { data: recipes } = await supabaseAdmin.from("recipes").select("name");
  const match = (recipes ?? []).find((r) => (r.name as string).trim().toLowerCase() === wanted.toLowerCase());
  const recipeName = (match?.name as string | undefined) ?? wanted;

  const { data, error } = await supabaseAdmin
    .from("orders")
    .update({ recipe_name_snapshot: recipeName, flavor_set_by: "admin" })
    .not("recurring_id", "is", null)
    .eq("delivery_status", "a_livrer")
    .eq("recipe_name_snapshot", PLACEHOLDER_RECIPE)
    .gte("delivery_date", from)
    .lte("delivery_date", to)
    .select("id");
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ updated: data?.length ?? 0 });
}
