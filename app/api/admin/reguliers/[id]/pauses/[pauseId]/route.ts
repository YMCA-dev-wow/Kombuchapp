import { NextResponse } from "next/server";
import { endPause } from "@/lib/regularPauses";

// « Reprendre » : met fin à une pause d'un client régulier. Protégé par proxy.ts.
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string; pauseId: string }> }
) {
  const { id, pauseId } = await params;
  if (!(await endPause(id, pauseId))) {
    return NextResponse.json({ error: "Pause introuvable." }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
