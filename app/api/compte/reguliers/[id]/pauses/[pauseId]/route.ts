import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getCurrentCustomer } from "@/lib/customerAuth";
import { endPause } from "@/lib/regularPauses";

// « Reprendre » : met fin à une pause (déjà commencée : elle s'arrête hier ;
// à venir : elle est supprimée).
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string; pauseId: string }> }
) {
  const customer = await getCurrentCustomer();
  if (!customer) {
    return NextResponse.json({ error: "non_connecte" }, { status: 401 });
  }
  const { id, pauseId } = await params;
  const { data: regular } = await supabaseAdmin
    .from("regular_clients")
    .select("id")
    .eq("id", id)
    .eq("customer_id", customer.id)
    .maybeSingle();
  if (!regular || !(await endPause(id, pauseId))) {
    return NextResponse.json({ error: "Pause introuvable." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
