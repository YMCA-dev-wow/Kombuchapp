import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getCurrentCustomer } from "@/lib/customerAuth";
import { addPause } from "@/lib/regularPauses";

// Le client programme une pause (plusieurs possibles) : du jour A au jour B,
// ou à partir du jour A sans fin (`endDate` absent ou null).
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const customer = await getCurrentCustomer();
  if (!customer) {
    return NextResponse.json({ error: "non_connecte" }, { status: 401 });
  }
  const { id } = await params;
  const { data: regular } = await supabaseAdmin
    .from("regular_clients")
    .select("id")
    .eq("id", id)
    .eq("customer_id", customer.id)
    .maybeSingle();
  if (!regular) {
    return NextResponse.json({ error: "Livraison régulière introuvable." }, { status: 404 });
  }

  let body: { startDate?: string; endDate?: string | null };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  }
  const result = await addPause(id, body.startDate ?? "", body.endDate ? body.endDate : null, "client");
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  return NextResponse.json({ ok: true, removed: result.removed }, { status: 201 });
}
