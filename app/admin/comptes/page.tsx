"use client";

import { useEffect, useState } from "react";

type Account = {
  id: string;
  email: string;
  name: string | null;
  created_at: string;
  last_login_at: string | null;
  linkedOrders: number;
  regulars: number;
};
type NameGroup = { key: string; label: string; orders: number; bottles: number; emails: string[] };

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

// Un nom est « suggéré » s'il ressemble au nom du compte ou au début de son adresse email.
function isSuggested(account: Account, group: NameGroup): boolean {
  const tokens = [
    ...(account.name ?? "").toLowerCase().split(/\s+/),
    account.email.split("@")[0].toLowerCase().replace(/[^a-z]/g, ""),
  ].filter((t) => t.length >= 3);
  return tokens.some((t) => group.key.includes(t) || t.includes(group.key));
}

function AccountCard({
  account,
  groups,
  onDone,
}: {
  account: Account;
  groups: NameGroup[];
  onDone: (message: string) => void;
}) {
  const [keys, setKeys] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sorted = [...groups].sort((a, b) => {
    const sa = isSuggested(account, a) ? 0 : 1;
    const sb = isSuggested(account, b) ? 0 : 1;
    return sa - sb || a.label.localeCompare(b.label, "fr");
  });
  const selectedGroups = groups.filter((g) => keys.includes(g.key));
  const totalOrders = selectedGroups.reduce((n, g) => n + g.orders, 0);
  const totalBottles = selectedGroups.reduce((n, g) => n + g.bottles, 0);
  const labels = selectedGroups.map((g) => `« ${g.label} »`).join(", ");

  function toggle(key: string) {
    setKeys((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  }

  async function attach() {
    if (selectedGroups.length === 0) return;
    const others = [...new Set(selectedGroups.flatMap((g) => g.emails))].filter((e) => e !== account.email.toLowerCase());
    const warning = others.length > 0 ? `\nAttention : certaines de ces commandes ont déjà l'adresse ${others.join(", ")}, elle sera remplacée.` : "";
    if (
      !window.confirm(
        `Rattacher les ${totalOrders} commande(s) de ${labels} (${totalBottles} bouteille(s)) au compte ${account.email} ?${warning}`
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/admin/comptes/${account.id}/rattacher`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nameKeys: keys }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setKeys([]);
      setOpen(false);
      const regulars =
        data.linkedRegulars > 0
          ? ` ${data.linkedRegulars} livraison${data.linkedRegulars > 1 ? "s" : ""} régulière${data.linkedRegulars > 1 ? "s" : ""} reliée${data.linkedRegulars > 1 ? "s" : ""} à son compte.`
          : "";
      onDone(
        `${data.updated} commande${data.updated > 1 ? "s" : ""} de ${labels} rattachée${data.updated > 1 ? "s" : ""} à ${account.email}.${regulars}`
      );
    } else {
      setError(data.error ?? "Erreur lors du rattachement.");
    }
    setBusy(false);
  }

  return (
    <div className="space-y-3 rounded-xl border border-border bg-white/60 p-4">
      <div>
        <p className="font-medium">{account.name || "(nom pas encore renseigné)"}</p>
        <p className="text-xs text-muted">
          {account.email} · compte créé le {formatDate(account.created_at)}
        </p>
        <p className="mt-0.5 text-xs text-muted">
          {account.linkedOrders} commande{account.linkedOrders > 1 ? "s" : ""} rattachée{account.linkedOrders > 1 ? "s" : ""}
          {account.regulars > 0 ? ` · ${account.regulars} livraison${account.regulars > 1 ? "s" : ""} régulière${account.regulars > 1 ? "s" : ""}` : ""}
        </p>
      </div>
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="w-full rounded-lg border border-border bg-white px-2 py-2 text-left text-sm"
        >
          {selectedGroups.length === 0
            ? "-- Noms utilisés dans tes commandes --"
            : `${selectedGroups.length} nom${selectedGroups.length > 1 ? "s" : ""} choisi${selectedGroups.length > 1 ? "s" : ""} : ${selectedGroups.map((g) => g.label).join(", ")}`}
          <span className="float-right text-muted">{open ? "▲" : "▼"}</span>
        </button>
        {open && (
          <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-border bg-white p-2">
            {sorted.map((g) => (
              <label key={g.key} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={keys.includes(g.key)} onChange={() => toggle(g.key)} />
                <span>
                  {isSuggested(account, g) ? "★ " : ""}
                  {g.label} ({g.orders} commande{g.orders > 1 ? "s" : ""})
                </span>
              </label>
            ))}
          </div>
        )}
        <button
          onClick={attach}
          disabled={selectedGroups.length === 0 || busy}
          className="rounded-full bg-accent px-3 py-1.5 text-xs font-medium text-accent-foreground disabled:opacity-40"
        >
          Rattacher{selectedGroups.length > 1 ? ` les ${selectedGroups.length} noms` : ""}
        </button>
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}

export default function AdminComptesPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [groups, setGroups] = useState<NameGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    const res = await fetch("/api/admin/comptes");
    const data = await res.json();
    if (res.ok) {
      setAccounts(data.customers);
      setGroups(data.nameGroups);
    }
    setLoading(false);
  }

  useEffect(() => {
    // Chargement initial des données au montage (motif du projet).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, []);

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-semibold">Comptes clients</h1>
      <p className="text-xs text-muted">
        Quand un client crée son compte, tu reçois un email. Associe ici son adresse au nom que tu avais noté dans ses
        commandes précédentes : il retrouvera son historique et ses statistiques dans « Mon compte ». Les noms qui
        ressemblent au compte sont proposés en premier (★). Tu peux cocher plusieurs noms d&apos;un coup. Seules les commandes portant exactement un nom coché sont
        rattachées (« Pauline » et « Pauline RH » restent distincts).
      </p>

      {notice && <p className="rounded-lg border border-accent/40 bg-accent/5 p-2 text-xs">{notice}</p>}

      {loading ? (
        <p className="text-sm text-muted">Chargement...</p>
      ) : accounts.length === 0 ? (
        <p className="text-sm text-muted">Aucun compte client pour le moment.</p>
      ) : (
        <div className="space-y-3">
          {accounts.map((a) => (
            <AccountCard
              key={a.id}
              account={a}
              groups={groups}
              onDone={(message) => {
                setNotice(message);
                load();
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
