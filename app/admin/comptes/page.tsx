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
  const [nameKey, setNameKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sorted = [...groups].sort((a, b) => {
    const sa = isSuggested(account, a) ? 0 : 1;
    const sb = isSuggested(account, b) ? 0 : 1;
    return sa - sb || a.label.localeCompare(b.label, "fr");
  });
  const selected = groups.find((g) => g.key === nameKey);

  async function attach() {
    if (!selected) return;
    const others = selected.emails.filter((e) => e !== account.email.toLowerCase());
    const warning = others.length > 0 ? `\nAttention : certaines de ces commandes ont déjà l'adresse ${others.join(", ")}, elle sera remplacée.` : "";
    if (
      !window.confirm(
        `Rattacher les ${selected.orders} commande(s) de « ${selected.label} » (${selected.bottles} bouteille(s)) au compte ${account.email} ?${warning}`
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    const res = await fetch(`/api/admin/comptes/${account.id}/rattacher`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nameKey }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      setNameKey("");
      const regulars =
        data.linkedRegulars > 0
          ? ` ${data.linkedRegulars} livraison${data.linkedRegulars > 1 ? "s" : ""} régulière${data.linkedRegulars > 1 ? "s" : ""} reliée${data.linkedRegulars > 1 ? "s" : ""} à son compte.`
          : "";
      onDone(
        `${data.updated} commande${data.updated > 1 ? "s" : ""} de « ${selected.label} » rattachée${data.updated > 1 ? "s" : ""} à ${account.email}.${regulars}`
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
      <div className="flex gap-2">
        <select
          aria-label="Nom utilisé dans les commandes"
          value={nameKey}
          onChange={(e) => setNameKey(e.target.value)}
          className="min-w-0 flex-1 rounded-lg border border-border bg-white px-2 py-2 text-sm"
        >
          <option value="">-- Nom utilisé dans tes commandes --</option>
          {sorted.map((g) => (
            <option key={g.key} value={g.key}>
              {isSuggested(account, g) ? "★ " : ""}
              {g.label} ({g.orders} commande{g.orders > 1 ? "s" : ""})
            </option>
          ))}
        </select>
        <button
          onClick={attach}
          disabled={!selected || busy}
          className="shrink-0 rounded-full bg-accent px-3 py-1.5 text-xs font-medium text-accent-foreground disabled:opacity-40"
        >
          Rattacher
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
        ressemblent au compte sont proposés en premier (★). Seules les commandes portant exactement le nom choisi sont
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
