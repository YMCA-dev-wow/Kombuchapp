"use client";

import { useEffect, useState } from "react";
import type { RegularClient } from "@/lib/types";
import { WEEKDAYS } from "@/lib/regularsShared";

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

export default function AdminReguliersPage() {
  const [regulars, setRegulars] = useState<RegularClient[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/admin/reguliers");
    const data = await res.json();
    if (res.ok) setRegulars(data.regulars);
    setLoading(false);
  }

  useEffect(() => {
    // Chargement initial des données au montage (motif du projet).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, []);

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

  async function update(id: string, patch: Record<string, unknown>, successNotice?: (removed: number) => string) {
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
      if (successNotice) setNotice(successNotice(data.removed ?? 0));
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

  return (
    <div className="space-y-5">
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
        Un client régulier prend chaque semaine la même quantité, le même jour. L&apos;appli crée ses livraisons{" "}
        <strong>2 semaines à l&apos;avance</strong> dans <strong>Ventes › À honorer</strong>, avec le goût « à
        renseigner » (à choisir avec « Modifier »). Ces commandes ne touchent jamais au stock de la boutique. Pour sauter
        une semaine, supprime simplement la livraison concernée dans « À honorer ».
      </p>

      {showForm && (
        <div className="rounded-xl border border-border bg-white/60 p-4">
          <RegularForm initial={EMPTY} submitLabel="Ajouter" busy={busy} error={error} onSubmit={create} />
        </div>
      )}

      {notice && <p className="rounded-lg border border-accent/40 bg-accent/5 p-2 text-xs">{notice}</p>}
      {!showForm && error && <p className="text-xs text-danger">{error}</p>}

      {loading ? (
        <p className="text-sm text-muted">Chargement...</p>
      ) : regulars.length === 0 ? (
        <p className="text-sm text-muted">Aucun client régulier pour le moment.</p>
      ) : (
        <div className="space-y-3">
          {regulars.map((r) => (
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
                    <div className="min-w-0">
                      <p className="font-medium">{r.customer_name}</p>
                      <p className="text-xs text-muted">{describe(r)}</p>
                      {r.customers && (
                        <p className="mt-0.5 text-xs text-muted">
                          Compte client : {r.customers.email}
                          {r.created_by === "client" ? " · programmé par le client" : ""}
                        </p>
                      )}
                    </div>
                    {!r.active && (
                      <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-xs">En pause</span>
                    )}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      onClick={() =>
                        update(
                          r.id,
                          { active: !r.active },
                          (removed) =>
                            r.active
                              ? `${r.customer_name} est en pause${removed > 0 ? ` : ${removed} livraison${removed > 1 ? "s" : ""} à venir sans goût renseigné retirée${removed > 1 ? "s" : ""}` : ""}.`
                              : `${r.customer_name} est de nouveau actif : ses livraisons des 2 prochaines semaines sont recréées.`
                        )
                      }
                      disabled={busy}
                      className="rounded-full border border-border px-3 py-1.5 text-xs disabled:opacity-50"
                    >
                      {r.active ? "Mettre en pause" : "Reprendre"}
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
    </div>
  );
}
