import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { addPause } from "@/lib/regularPauses";

// Met en pause un GROUPE de clients réguliers (une sélection, ou tous) sur une
// plage de dates (fin facultative = sans fin). Les livraisons de la plage sont
// retirées, sauf celles déjà en F2. Protégé par proxy.ts (session admin).
export async function POST(request: NextRequest) {
  let body: { ids?: string[]; all?: boolean; startDate?: string; endDate?: string | null };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }

  let ids = Array.isArray(body.ids) ? body.ids.filter((id) => typeof id === "string") : [];
  if (body.all === true) {
    const { data } = await supabaseAdmin.from("regular_clients").select("id");
    ids = (data ?? []).map((r) => r.id as string);
  }
  if (ids.length === 0) {
    return NextResponse.json({ error: "Aucun client sélectionné." }, { status: 400 });
  }

  let removed = 0;
  for (const id of ids) {
    const result = await addPause(id, body.startDate ?? "", body.endDate ? body.endDate : null, "admin");
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    removed += result.removed;
  }
  return NextResponse.json({ ok: true, clients: ids.length, removed });
}
