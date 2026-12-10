"use client";

import { useState } from "react";
import { WEEKDAYS } from "@/lib/regularsShared";
import { RecipeNameSelect } from "@/components/RecipeNameSelect";
import { PauseForm, pauseLabel } from "@/components/PauseForm";

export type CustomerDelivery = {
  orderId: string | null;
  date: string;
  recurringDate: string;
  recipe: string | null;
  locked: boolean;
  flavorBy: "client" | "admin" | null;
  skipped: boolean;
};
export type CustomerPause = { id: string; start: string; end: string | null };
export type CustomerRegular = {
  id: string;
  quantity: number;
  weekday: number;
  deliveries: CustomerDelivery[];
  pauses: CustomerPause[];
};
export type CatalogRecipe = { name: string; featured: boolean };

function weekdayLabel(weekday: number): string {
  return WEEKDAYS.find((d) => d.value === weekday)?.label ?? "?";
}

// "2026-12-10" -> "jeudi 10/12"
function formatDate(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  return `${d.toLocaleDateString("fr-FR", { weekday: "long" })} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

async function call(url: string, method: string, body?: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  try {
    const res = await fetch(url, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, data };
  } catch {
    return { ok: false, data: { error: "Impossible de contacter le serveur. Vérifie ta connexion." } };
  }
}

// Une livraison à venir : goût et date modifiables (goût figé une fois en F2),
// ou « sauter ». Chaque changement est enregistré tout de suite.
function DeliveryCard({
  delivery,
  regularId,
  today,
  recipes,
  onChange,
}: {
  delivery: CustomerDelivery;
  regularId: string;
  today: string;
  recipes: CatalogRecipe[];
  onChange: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(promise: Promise<{ ok: boolean; data: Record<string, unknown> }>) {
    setBusy(true);
    setError(null);
    const res = await promise;
    if (res.ok) onChange();
    else setError((res.data.error as string) ?? "Une erreur est survenue.");
    setBusy(false);
  }

  if (delivery.skipped) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-white/40 p-3 text-sm">
        <span className="text-muted line-through">{formatDate(delivery.date)}</span>
        <span className="flex items-center gap-2">
          <span className="text-xs text-muted">sautée</span>
          <button
            disabled={busy}
            onClick={() =>
              run(call(`/api/compte/reguliers/${regularId}/livraison`, "POST", { date: delivery.recurringDate, skip: false }))
            }
            className="rounded-full border border-border px-3 py-1 text-xs disabled:opacity-50"
          >
            Rétablir
          </button>
        </span>
      </div>
    );
  }

  const orderUrl = `/api/compte/livraisons/${delivery.orderId}`;
  return (
    <div className="space-y-2 rounded-lg border border-border bg-white p-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium">{formatDate(delivery.date)}</span>
        {delivery.locked ? (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
            En préparation (F2)
          </span>
        ) : delivery.flavorBy === "admin" ? (
          <span className="rounded-full bg-border/60 px-2 py-0.5 text-[11px]">Goût choisi par le producteur</span>
        ) : null}
      </div>

      <label className="block text-xs text-muted">
        Goût
        <div className="mt-0.5">
          <RecipeNameSelect
            ariaLabel="Goût de la livraison"
            value={delivery.recipe ?? ""}
            onChange={(name) => run(call(orderUrl, "PATCH", { recipeName: name }))}
            names={recipes.map((r) => r.name)}
            featured={recipes.filter((r) => r.featured).map((r) => r.name)}
            emptyLabel="Au choix du producteur"
            allowOther={false}
            disabled={busy || delivery.locked}
            className="w-full rounded-lg border border-border bg-white px-2 py-2 text-sm text-foreground disabled:opacity-60"
          />
        </div>
        {delivery.locked && (
          <span className="mt-1 block text-[11px]">Les bouteilles sont lancées : le goût ne peut plus changer.</span>
        )}
      </label>

      <label className="block text-xs text-muted">
        Date de livraison
        <input
          type="date"
          min={today}
          value={delivery.date}
          disabled={busy}
          onChange={(e) => e.target.value && run(call(orderUrl, "PATCH", { deliveryDate: e.target.value }))}
          className="mt-0.5 block w-full rounded-lg border border-border bg-white px-2 py-2 text-sm text-foreground disabled:opacity-60"
        />
      </label>

      {error && <p className="text-xs text-danger">{error}</p>}

      {!delivery.locked && (
        <button
          disabled={busy}
          onClick={() =>
            run(call(`/api/compte/reguliers/${regularId}/livraison`, "POST", { date: delivery.recurringDate, skip: true }))
          }
          className="rounded-full border border-border px-3 py-1 text-xs disabled:opacity-50"
        >
          Sauter cette livraison
        </button>
      )}
    </div>
  );
}

// Carte d'une livraison régulière dans « Mon compte » : réglages par défaut,
// pauses (plusieurs possibles), et les 2 prochaines semaines livraison par livraison.
export function CustomerRegularCard({
  regular,
  today,
  recipes,
  onChange,
}: {
  regular: CustomerRegular;
  today: string;
  recipes: CatalogRecipe[];
  onChange: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [showPause, setShowPause] = useState(false);
  const [quantity, setQuantity] = useState(regular.quantity);
  const [weekday, setWeekday] = useState(regular.weekday);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act(promise: Promise<{ ok: boolean; data: Record<string, unknown> }>, done?: () => void) {
    setBusy(true);
    setError(null);
    const res = await promise;
    if (res.ok) {
      done?.();
      onChange();
    } else {
      setError((res.data.error as string) ?? "Une erreur est survenue.");
    }
    setBusy(false);
  }

  return (
    <div className="space-y-3 rounded-xl border border-border bg-white/60 p-4">
      <div>
        <p className="font-medium">
          {regular.quantity} bouteille{regular.quantity > 1 ? "s" : ""} chaque semaine
        </p>
        <p className="text-xs text-muted">
          Jour par défaut : le {weekdayLabel(regular.weekday)}. Le goût est choisi par toi (ou par le producteur si tu ne
          précises rien).
        </p>
      </div>

      {editing ? (
        <div className="space-y-2 rounded-lg border border-border bg-white p-3">
          <div className="flex gap-2">
            <label className="flex-1 text-xs text-muted">
              Bouteilles par semaine
              <input
                type="number"
                min={1}
                max={12}
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                className="mt-0.5 block w-full rounded-lg border border-border bg-white px-2 py-2 text-sm text-foreground"
              />
            </label>
            <label className="flex-1 text-xs text-muted">
              Jour par défaut
              <select
                value={weekday}
                onChange={(e) => setWeekday(Number(e.target.value))}
                className="mt-0.5 block w-full rounded-lg border border-border bg-white px-2 py-2 text-sm text-foreground"
              >
                {WEEKDAYS.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {weekday !== regular.weekday && (
            <p className="text-[11px] text-muted">
              Changer le jour par défaut remet tes prochaines livraisons à zéro (goûts compris), sauf celles déjà en
              préparation. Pour déplacer une seule livraison, change simplement sa date ci-dessous.
            </p>
          )}
          <div className="flex gap-2">
            <button
              disabled={busy}
              onClick={() =>
                act(call(`/api/compte/reguliers/${regular.id}`, "PATCH", { quantity, weekday }), () => setEditing(false))
              }
              className="rounded-full bg-accent px-3 py-1.5 text-xs font-medium text-accent-foreground disabled:opacity-50"
            >
              Enregistrer
            </button>
            <button onClick={() => setEditing(false)} className="rounded-full border border-border px-3 py-1.5 text-xs">
              Annuler
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setEditing(true)} className="rounded-full border border-border px-3 py-1.5 text-xs">
            Modifier le jour ou la quantité
          </button>
          <button
            disabled={busy}
            onClick={() => {
              if (window.confirm("Arrêter cette livraison régulière ?")) {
                act(call(`/api/compte/reguliers/${regular.id}`, "DELETE"));
              }
            }}
            className="ml-auto rounded-full border border-danger px-3 py-1.5 text-xs text-danger disabled:opacity-50"
          >
            Arrêter
          </button>
        </div>
      )}

      {/* Pauses : plusieurs possibles, chacune avec une fin facultative. */}
      <div className="space-y-2">
        <p className="text-xs font-medium">Pauses</p>
        {regular.pauses.length === 0 && <p className="text-xs text-muted">Aucune pause programmée.</p>}
        {regular.pauses.map((p) => (
          <div
            key={p.id}
            className="flex items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs"
          >
            <span className="font-medium text-amber-900">Pause {pauseLabel(p.start, p.end)}</span>
            <button
              disabled={busy}
              onClick={() => act(call(`/api/compte/reguliers/${regular.id}/pauses/${p.id}`, "DELETE"))}
              className="shrink-0 rounded-full border border-amber-400 px-2.5 py-1 disabled:opacity-50"
            >
              {p.start > today ? "Annuler" : "Reprendre"}
            </button>
          </div>
        ))}
        {showPause ? (
          <PauseForm
            today={today}
            busy={busy}
            error={error}
            onCancel={() => setShowPause(false)}
            onSubmit={(start, end) =>
              act(call(`/api/compte/reguliers/${regular.id}/pauses`, "POST", { startDate: start, endDate: end }), () =>
                setShowPause(false)
              )
            }
          />
        ) : (
          <button
            onClick={() => {
              setError(null);
              setShowPause(true);
            }}
            className="rounded-full border border-border px-3 py-1.5 text-xs"
          >
            + Nouvelle pause
          </button>
        )}
      </div>

      {error && !showPause && <p className="text-xs text-danger">{error}</p>}

      <div className="space-y-2">
        <p className="text-xs font-medium">Les 2 prochaines semaines</p>
        {regular.deliveries.length === 0 ? (
          <p className="text-xs text-muted">Aucune livraison prévue pour le moment (pause en cours ?).</p>
        ) : (
          regular.deliveries.map((d) => (
            <DeliveryCard
              key={`${d.recurringDate}-${d.orderId ?? "skip"}`}
              delivery={d}
              regularId={regular.id}
              today={today}
              recipes={recipes}
              onChange={onChange}
            />
          ))
        )}
        <p className="text-[11px] text-muted">
          Tu peux changer le goût et la date de chaque livraison. Une fois les bouteilles lancées (F2), le goût est figé
          mais tu peux encore déplacer la date.
        </p>
      </div>
    </div>
  );
}
