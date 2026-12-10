"use client";

import { useState } from "react";

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// "2026-12-20" -> "20/12"
export function shortDay(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

// Texte d'une pause : « du 20/12 au 03/01 » ou « à partir du 20/12 (sans fin) ».
export function pauseLabel(start: string, end: string | null): string {
  return end ? `du ${shortDay(start)} au ${shortDay(end)}` : `à partir du ${shortDay(start)} (sans fin)`;
}

// Formulaire de pause : début, fin facultative (« sans fin »), avec raccourcis.
// Utilisé côté client (« Mon compte ») et côté producteur (onglet Réguliers).
export function PauseForm({
  today,
  busy,
  error,
  confirmLabel = "Confirmer la pause",
  onSubmit,
  onCancel,
}: {
  today: string;
  busy: boolean;
  error: string | null;
  confirmLabel?: string;
  onSubmit: (start: string, end: string | null) => void;
  onCancel: () => void;
}) {
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(addDays(today, 6));
  const [noEnd, setNoEnd] = useState(false);

  return (
    <div className="space-y-3 rounded-lg border border-border bg-white p-3 text-sm">
      <div className="flex flex-wrap gap-2 text-xs">
        <button
          type="button"
          onClick={() => {
            setStart(today);
            setEnd(addDays(today, 6));
            setNoEnd(false);
          }}
          className="rounded-full border border-border px-2.5 py-1"
        >
          1 semaine
        </button>
        <button
          type="button"
          onClick={() => {
            setStart(today);
            setEnd(addDays(today, 13));
            setNoEnd(false);
          }}
          className="rounded-full border border-border px-2.5 py-1"
        >
          2 semaines
        </button>
        <button
          type="button"
          onClick={() => {
            setStart(today);
            setNoEnd(true);
          }}
          className="rounded-full border border-border px-2.5 py-1"
        >
          Sans fin
        </button>
      </div>
      <div className="flex gap-2">
        <label className="flex-1 text-xs text-muted">
          Du
          <input
            type="date"
            min={today}
            value={start}
            onChange={(e) => setStart(e.target.value)}
            className="mt-0.5 block w-full rounded-lg border border-border bg-white px-2 py-2 text-sm text-foreground"
          />
        </label>
        <label className="flex-1 text-xs text-muted">
          Au (inclus)
          <input
            type="date"
            min={start}
            value={end}
            disabled={noEnd}
            onChange={(e) => setEnd(e.target.value)}
            className="mt-0.5 block w-full rounded-lg border border-border bg-white px-2 py-2 text-sm text-foreground disabled:opacity-40"
          />
        </label>
      </div>
      <label className="flex items-center gap-2 text-xs">
        <input type="checkbox" checked={noEnd} onChange={(e) => setNoEnd(e.target.checked)} />
        Sans date de fin (jusqu&apos;à ce que je reprenne)
      </label>
      {error && <p className="text-xs text-danger">{error}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy || !start || (!noEnd && !end)}
          onClick={() => onSubmit(start, noEnd ? null : end)}
          className="rounded-full bg-accent px-3 py-1.5 text-xs font-medium text-accent-foreground disabled:opacity-50"
        >
          {confirmLabel}
        </button>
        <button type="button" onClick={onCancel} className="rounded-full border border-border px-3 py-1.5 text-xs">
          Annuler
        </button>
      </div>
    </div>
  );
}
