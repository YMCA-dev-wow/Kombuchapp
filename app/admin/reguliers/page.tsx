"use client";

import { useEffect, useState } from "react";
import type { RegularClient } from "@/lib/types";
import { WEEKDAYS } from "@/lib/regularsShared";
import { RecipeNameSelect } from "@/components/RecipeNameSelect";
import { PauseForm, pauseLabel, shortDay } from "@/components/PauseForm";

type Fields = {
  customerName: string;
  quantity: number;
  weekday: number;
  orderType: "vendu" | "donne";
  unitAmount: number | "";
  // Email du compte client rattaché (optionnel) : le client gère alors lui-même ses livraisons.
  customerEmail: string;
};

const EMPTY: Fields = { customerName: "", quantity: 1, weekday: 4, orderType: "vendu", unitAmount: "", customerEmail: "" };

function weekdayLabel(weekday: number): string {
  return WEEKDAYS.find((d) => d.value === weekday)?.label ?? "?";
}

function describe(r: RegularClient): string {
  const price =
    r.order_type === "donne"
      ? "offert"
      : r.unit_amount != null
        ? `vendu ${Number(r.unit_amount).toLocaleString("fr-FR")} EUR`
        : "vendu";
  return `${r.quantity} bouteille${r.quantity > 1 ? "s" : ""} · chaque ${weekdayLabel(r.weekday)} · ${price}`;
}

// Formulaire commun à l'ajout et à la modification d'un client régulier.
function RegularForm({
  initial,
  submitLabel,
  busy,
  error,
  onSubmit,
  onCancel,
}: {
  initial: Fields;
  submitLabel: string;
  busy: boolean;
  error: string | null;
  onSubmit: (fields: Fields) => void;
  onCancel?: () => void;
}) {
  const [fields, setFields] = useState<Fields>(initial);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(fields);
      }}
      className="space-y-2"
    >
      <input
        aria-label="Client"
        placeholder="Nom du client"
        value={fields.customerName}
        onChange={(e) => setFields({ ...fields, customerName: e.target.value })}
        list="customer-suggestions"
        autoComplete="off"
        required
        className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm"
      />
      <div className="flex gap-2">
        <label className="flex-1 text-xs text-muted">
          Bouteilles par semaine
          <input
            type="number"
            min={1}
            value={fields.quantity}
            onChange={(e) => setFields({ ...fields, quantity: Number(e.target.value) })}
            required
            className="mt-0.5 block w-full rounded-lg border border-border bg-white px-2 py-2 text-sm text-foreground"
          />
        </label>
        <label className="flex-1 text-xs text-muted">
          Jour de livraison
          <select
            value={fields.weekday}
            onChange={(e) => setFields({ ...fields, weekday: Number(e.target.value) })}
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
      <div className="flex gap-2">
        <select
          aria-label="Type"
          value={fields.orderType}
          onChange={(e) => setFields({ ...fields, orderType: e.target.value as "vendu" | "donne" })}
          className="rounded-lg border border-border bg-white px-2 py-2 text-sm"
        >
          <option value="vendu">Vendu</option>
          <option value="donne">Offert</option>
        </select>
        {fields.orderType === "vendu" && (
          <input
            type="number"
            min={0}
            step="0.5"
            aria-label="Montant par livraison"
            placeholder="Montant par livraison (EUR, optionnel)"
            value={fields.unitAmount}
            onChange={(e) =>
              setFields({ ...fields, unitAmount: e.target.value === "" ? "" : Number(e.target.value) })
            }
            className="min-w-0 flex-1 rounded-lg border border-border bg-white px-2 py-2 text-sm"
          />
        )}
      </div>
      <label className="block text-xs text-muted">
        Compte client (email, optionnel)
        <input
          type="email"
          value={fields.customerEmail}
          onChange={(e) => setFields({ ...fields, customerEmail: e.target.value })}
          placeholder="Laisse vide si le client n'a pas de compte"
          className="mt-0.5 block w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-foreground"
        />
      </label>
      {error && <p className="text-xs text-danger">{error}</p>}
      <div className="flex gap-2">
        <button
          disabled={busy}
          className="rounded-full bg-accent px-4 py-1.5 text-xs font-medium text-accent-foreground disabled:opacity-50"
        >
          {submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="rounded-full border border-border px-4 py-1.5 text-xs">
            Annuler
          </button>
        )}
      </div>
    </form>
  );
}

type Upcoming = {
  id: string;
  date: string;
  recipe: string;
  placeholder: boolean;
  inF2: boolean;
  flavorBy: "client" | "admin" | null;
};
type AdminPause = { id: string; regular_id: string; start_date: string; end_date: string | null; created_by: "admin" | "client" };
type AdminRegular = RegularClient & { pauses: AdminPause[]; upcoming: Upcoming[] };
type RecipeInfo = { name: string; active: boolean; is_featured: boolean };
type Filter = "tous" | "arenseigner" | "pause";

// Lundi de la semaine d'une date "AAAA-MM-JJ" (calcul en UTC).
function weekStart(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() || 7) - 1));
  return d.toISOString().slice(0, 10);
}
function weekEnd(start: string): string {
  const d = new Date(`${start}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 6);
  return d.toISOString().slice(0, 10);
}
function todayParis(): string {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
}

export default function AdminReguliersPage() {
  const [regulars, setRegulars] = useState<AdminRegular[]>([]);
  const [recipes, setRecipes] = useState<RecipeInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("tous");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Pause : sur la sélection, sur tous les réguliers, ou pour un seul client.
  const [pauseTarget, setPauseTarget] = useState<{ ids: string[]; all: boolean; label: string } | null>(null);
  // Goût choisi pour « Appliquer aux N » de chaque semaine.
  const [bulkRecipe, setBulkRecipe] = useState<Record<string, string>>({});
  const today = todayParis();

  async function load() {
    const [res, recipesRes] = await Promise.all([fetch("/api/admin/reguliers"), fetch("/api/admin/recipes")]);
    const data = await res.json();
    if (res.ok) setRegulars(data.regulars);
    const recipeData = await recipesRes.json();
    if (recipesRes.ok) setRecipes(recipeData.recipes);
    setLoading(false);
  }

  useEffect(() => {
    // Chargement initial des données au montage (motif du projet).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, []);

  const activeRecipes = recipes.filter((r) => r.active);
  const recipeNames = activeRecipes.map((r) => r.name);
  const featuredNames = activeRecipes.filter((r) => r.is_featured).map((r) => r.name);

  function body(fields: Fields) {
    return {
      customerName: fields.customerName,
      quantity: fields.quantity,
      weekday: fields.weekday,
      orderType: fields.orderType,
      unitAmount: fields.orderType === "vendu" && fields.unitAmount !== "" ? Number(fields.unitAmount) : null,
      customerEmail: fields.customerEmail.trim() || null,
    };
  }

  async function create(fields: Fields) {
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await fetch("/api/admin/reguliers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body(fields)),
    });
    const data = await res.json();
    if (res.ok) {
      setShowForm(false);
      setNotice(
        `${data.generated} livraison${data.generated > 1 ? "s" : ""} créée${data.generated > 1 ? "s" : ""} dans Ventes › À honorer, avec le goût « à renseigner ».`
      );
      await load();
    } else {
      setError(data.error ?? "Erreur lors de l'enregistrement.");
    }
    setBusy(false);
  }

  async function update(id: string, patch: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await fetch(`/api/admin/reguliers/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (res.ok) {
      setEditingId(null);
      await load();
    } else {
      setError(data.error ?? "Erreur lors de l'enregistrement.");
    }
    setBusy(false);
  }

  async function remove(regular: RegularClient) {
    if (
      !window.confirm(
        `Supprimer le client régulier ${regular.customer_name} ? Ses commandes déjà enregistrées sont conservées ; ses livraisons à venir sans goût renseigné sont retirées.`
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/admin/reguliers/${regular.id}`, { method: "DELETE" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "La suppression a échoué.");
    }
    await load();
    setBusy(false);
  }

  async function submitPause(start: string, end: string | null) {
    if (!pauseTarget) return;
    setBusy(true);
    setError(null);
    const res = await fetch("/api/admin/reguliers/pause", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: pauseTarget.ids, all: pauseTarget.all, startDate: start, endDate: end }),
    });
    const data = await res.json();
    if (res.ok) {
      setNotice(
        `Pause enregistrée pour ${pauseTarget.label} : ${data.removed} livraison${data.removed > 1 ? "s" : ""} retirée${data.removed > 1 ? "s" : ""} (celles déjà en F2 sont conservées).`
      );
      setPauseTarget(null);
      setSelected(new Set());
      await load();
    } else {
      setError(data.error ?? "Erreur lors de l'enregistrement de la pause.");
    }
    setBusy(false);
  }

  async function resume(regularId: string, pauseId: string) {
    setBusy(true);
    await fetch(`/api/admin/reguliers/${regularId}/pauses/${pauseId}`, { method: "DELETE" });
    await load();
    setBusy(false);
  }

  async function applyBulk(weekKey: string, from: string, to: string, count: number) {
    const recipeName = bulkRecipe[weekKey];
    if (!recipeName) return;
    if (!window.confirm(`Appliquer « ${recipeName} » aux ${count} livraison(s) sans goût de cette période ?`)) return;
    setBusy(true);
    setError(null);
    const res = await fetch("/api/admin/reguliers/renseigner", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ from, to, recipeName }),
    });
    const data = await res.json();
    if (res.ok) {
      setNotice(`« ${recipeName} » appliqué à ${data.updated} livraison${data.updated > 1 ? "s" : ""}.`);
      await load();
    } else {
      setError(data.error ?? "Erreur lors de l'application du goût.");
    }
    setBusy(false);
  }

  function toggleSelected(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // Livraisons sans goût renseigné, par semaine (pour « Appliquer aux N »).
  const placeholderOrders = regulars.flatMap((r) => r.upcoming.filter((u) => u.placeholder));
  const toFill = new Map<string, { from: string; to: string; count: number }>();
  for (const u of placeholderOrders) {
    const from = weekStart(u.date);
    const entry = toFill.get(from) ?? { from, to: weekEnd(from), count: 0 };
    entry.count += 1;
    toFill.set(from, entry);
  }
  const weeksToFill = Array.from(toFill.values()).sort((a, b) => (a.from < b.from ? -1 : 1));

  const isPausedNow = (r: AdminRegular) => r.pauses.some((p) => p.start_date <= today && (p.end_date === null || p.end_date >= today));
  const visible = regulars.filter((r) => {
    if (filter === "arenseigner") return r.upcoming.some((u) => u.placeholder);
    if (filter === "pause") return r.pauses.length > 0;
    return true;
  });
  const countToFill = regulars.filter((r) => r.upcoming.some((u) => u.placeholder)).length;
  const countPaused = regulars.filter((r) => r.pauses.length > 0).length;

  return (
    <div className="space-y-5 pb-24">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Clients réguliers</h1>
        <button
          onClick={() => setShowForm((v) => !v)}
          className="rounded-full bg-accent px-3 py-1.5 text-sm font-medium text-accent-foreground"
        >
          {showForm ? "Annuler" : "+ Client régulier"}
        </button>
      </div>

      <p className="text-xs text-muted">
        Un client régulier prend chaque semaine la même quantité, au même jour par défaut. L&apos;appli crée ses livraisons{" "}
        <strong>2 semaines à l&apos;avance</strong> dans <strong>Ventes › À honorer</strong>. Le goût est « à renseigner » tant
        que ni le client (depuis son compte) ni toi ne l&apos;avez choisi. Les pauses (plusieurs possibles, fin facultative)
        retirent les livraisons de la période, sauf celles déjà en F2.
      </p>

      {showForm && (
        <div className="rounded-xl border border-border bg-white/60 p-4">
          <RegularForm initial={EMPTY} submitLabel="Ajouter" busy={busy} error={error} onSubmit={create} />
        </div>
      )}

      {notice && <p className="rounded-lg border border-accent/40 bg-accent/5 p-2 text-xs">{notice}</p>}
      {!showForm && !pauseTarget && error && <p className="text-xs text-danger">{error}</p>}

      {/* Goût appliqué d'un coup aux livraisons sans choix, semaine par semaine. */}
      {weeksToFill.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium">Livraisons à renseigner d&apos;un coup</p>
          {weeksToFill.map((w) => (
            <div key={w.from} className="space-y-2 rounded-xl border border-accent/40 bg-accent/5 p-3">
              <p className="text-xs">
                <strong>
                  Semaine du {w.from.slice(8, 10)}/{w.from.slice(5, 7)} au {w.to.slice(8, 10)}/{w.to.slice(5, 7)}
                </strong>{" "}
                · {w.count} livraison{w.count > 1 ? "s" : ""} sans goût
              </p>
              <RecipeNameSelect
                ariaLabel={`Goût pour la semaine du ${w.from}`}
                value={bulkRecipe[w.from] ?? ""}
                onChange={(name) => setBulkRecipe((prev) => ({ ...prev, [w.from]: name }))}
                names={recipeNames}
                featured={featuredNames}
                allowOther={false}
                className="w-full rounded-lg border border-border bg-white px-2 py-2 text-sm"
              />
              <button
                disabled={busy || !bulkRecipe[w.from]}
                onClick={() => applyBulk(w.from, w.from, w.to, w.count)}
                className="rounded-full bg-accent px-3 py-1.5 text-xs font-medium text-accent-foreground disabled:opacity-40"
              >
                Appliquer aux {w.count}
              </button>
            </div>
          ))}
          <p className="text-[11px] text-muted">
            Les livraisons dont le goût est déjà choisi (par le client ou par toi) ne sont jamais modifiées.
          </p>
        </div>
      )}

      <div className="flex flex-wrap gap-2 text-xs">
        {(
          [
            ["tous", `Tous (${regulars.length})`],
            ["arenseigner", `Goût à renseigner (${countToFill})`],
            ["pause", `En pause (${countPaused})`],
          ] as [Filter, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setFilter(key)}
            aria-pressed={filter === key}
            className={`rounded-full border px-3 py-1.5 ${
              filter === key ? "border-accent bg-accent text-accent-foreground" : "border-border bg-white"
            }`}
          >
            {label}
          </button>
        ))}
        {regulars.length > 0 && (
          <button
            onClick={() => setPauseTarget({ ids: [], all: true, label: "tous les clients réguliers" })}
            className="ml-auto rounded-full border border-border bg-white px-3 py-1.5"
          >
            Pause pour tous
          </button>
        )}
      </div>

      {loading ? (
        <p className="text-sm text-muted">Chargement...</p>
      ) : visible.length === 0 ? (
        <p className="text-sm text-muted">Aucun client régulier dans cette vue.</p>
      ) : (
        <div className="space-y-3">
          {visible.map((r) => (
            <div key={r.id} className="rounded-xl border border-border bg-white/60 p-4">
              {editingId === r.id ? (
                <RegularForm
                  initial={{
                    customerName: r.customer_name,
                    quantity: r.quantity,
                    weekday: r.weekday,
                    orderType: r.order_type,
                    unitAmount: r.unit_amount ?? "",
                    customerEmail: r.customers?.email ?? "",
                  }}
                  submitLabel="Enregistrer"
                  busy={busy}
                  error={error}
                  onSubmit={(fields) => update(r.id, body(fields))}
                  onCancel={() => setEditingId(null)}
                />
              ) : (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <label className="flex min-w-0 cursor-pointer items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={selected.has(r.id)}
                        onChange={() => toggleSelected(r.id)}
                        aria-label={`Sélectionner ${r.customer_name}`}
                        className="mt-1 h-4 w-4 shrink-0"
                      />
                      <span className="min-w-0">
                        <span className="block font-medium">{r.customer_name}</span>
                        <span className="block text-xs text-muted">{describe(r)}</span>
                        {r.customers ? (
                          <span className="mt-0.5 block text-xs text-muted">
                            Compte client : {r.customers.email}
                            {r.created_by === "client" ? " · programmé par le client" : ""}
                          </span>
                        ) : (
                          <span className="mt-0.5 block text-xs text-muted">Pas de compte client rattaché</span>
                        )}
                      </span>
                    </label>
                    {isPausedNow(r) && (
                      <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-xs">En pause</span>
                    )}
                  </div>

                  {r.pauses.length > 0 && (
                    <div className="mt-2 space-y-1.5">
                      {r.pauses.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs"
                        >
                          <span className="font-medium text-amber-900">
                            Pause {pauseLabel(p.start_date, p.end_date)}
                            {p.created_by === "client" ? " · demandée par le client" : ""}
                          </span>
                          <button
                            disabled={busy}
                            onClick={() => resume(r.id, p.id)}
                            className="shrink-0 rounded-full border border-amber-400 px-2.5 py-1 disabled:opacity-50"
                          >
                            {p.start_date > today ? "Annuler" : "Reprendre"}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Les 2 prochaines semaines : goût, date, qui a choisi. */}
                  {r.upcoming.length > 0 && (
                    <ul className="mt-2 space-y-1 text-xs">
                      {r.upcoming.map((u) => (
                        <li key={u.id} className="flex flex-wrap items-center gap-1.5">
                          <span className="text-muted">{shortDay(u.date)} ·</span>
                          {u.placeholder ? (
                            <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-medium text-red-800">
                              goût à renseigner
                            </span>
                          ) : (
                            <span>{u.recipe}</span>
                          )}
                          {u.flavorBy === "client" && (
                            <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] text-sky-900">
                              choisi par le client
                            </span>
                          )}
                          {u.inF2 && (
                            <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                              F2
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  {r.upcoming.length > 0 && (
                    <p className="mt-1 text-[11px] text-muted">
                      Pour changer le goût ou la date d&apos;une livraison : Ventes › À honorer › Modifier.
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      onClick={() => setPauseTarget({ ids: [r.id], all: false, label: r.customer_name })}
                      className="rounded-full border border-border px-3 py-1.5 text-xs"
                    >
                      + Nouvelle pause
                    </button>
                    <button
                      onClick={() => {
                        setError(null);
                        setEditingId(r.id);
                      }}
                      className="rounded-full border border-border px-3 py-1.5 text-xs"
                    >
                      Modifier
                    </button>
                    <button
                      onClick={() => remove(r)}
                      disabled={busy}
                      className="ml-auto rounded-full border border-danger px-3 py-1.5 text-xs text-danger disabled:opacity-50"
                    >
                      Supprimer
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Formulaire de pause (un client, la sélection, ou tous). */}
      {pauseTarget && (
        <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-4">
          <p className="text-sm font-medium">Mettre en pause : {pauseTarget.label}</p>
          <PauseForm
            today={today}
            busy={busy}
            error={error}
            onCancel={() => {
              setPauseTarget(null);
              setError(null);
            }}
            onSubmit={submitPause}
          />
        </div>
      )}

      {/* Barre d'action : pause d'un groupe de clients. */}
      {selected.size > 0 && !pauseTarget && (
        <div className="fixed inset-x-0 bottom-3 z-20 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl bg-foreground px-4 py-3 text-sm text-background shadow-lg">
          <span>
            {selected.size} sélectionné{selected.size > 1 ? "s" : ""}
          </span>
          <span className="flex gap-2">
            <button
              onClick={() =>
                setPauseTarget({
                  ids: Array.from(selected),
                  all: false,
                  label: `${selected.size} client${selected.size > 1 ? "s" : ""}`,
                })
              }
              className="rounded-full bg-background px-3 py-1.5 text-xs font-medium text-foreground"
            >
              Mettre en pause
            </button>
            <button onClick={() => setSelected(new Set())} className="rounded-full border border-background/40 px-3 py-1.5 text-xs">
              Annuler
            </button>
          </span>
        </div>
      )}
    </div>
  );
}
