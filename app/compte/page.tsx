"use client";

import { useEffect, useState } from "react";
import { WEEKDAYS } from "@/lib/regularsShared";
import { CustomerStats } from "@/components/CustomerStats";
import { RewindBanner } from "@/components/RewindBanner";
import { notifyAccountChange } from "@/components/AccountButton";

type Delivery = { date: string; skipped: boolean; modifiable: boolean };
type Regular = { id: string; quantity: number; weekday: number; active: boolean; deliveries: Delivery[] };
type HistoryItem = { id: string; date: string; recipe: string; quantity: number; delivered: boolean };
type Me = {
  customer: { email: string; name: string | null };
  regulars: Regular[];
  history: HistoryItem[];
  cutoffDays: number;
};

// Nombre de commandes affichées avant « Voir les commandes précédentes ».
const HISTORY_PREVIEW = 5;

function weekdayLabel(weekday: number): string {
  return WEEKDAYS.find((d) => d.value === weekday)?.label ?? "?";
}

// "2026-12-10" -> "jeudi 10/12"
function formatDate(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  const day = d.toLocaleDateString("fr-FR", { weekday: "long" });
  return `${day} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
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

// Connexion sans mot de passe : lien (à usage unique) ou code reçu par email.
function LoginForm({ onLoggedIn }: { onLoggedIn: () => void }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendLink(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await call("/api/compte/lien", "POST", { email });
    if (res.ok) setSent(true);
    else setError((res.data.error as string) ?? "Une erreur est survenue.");
    setBusy(false);
  }

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await call("/api/compte/connexion", "POST", { email, code });
    if (res.ok) onLoggedIn();
    else setError((res.data.error as string) ?? "Code invalide.");
    setBusy(false);
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Connecte-toi pour programmer toi-même tes livraisons régulières (et prévenir quand tu es en vacances) et retrouver
        tes commandes. Pas de mot de passe : tu reçois un lien par email.
      </p>

      {!sent ? (
        <form onSubmit={sendLink} className="space-y-3">
          <input
            type="email"
            required
            placeholder="Ton adresse email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm"
          />
          {error && <p className="text-sm text-danger">{error}</p>}
          <button
            disabled={busy}
            className="w-full rounded-full bg-accent px-4 py-2.5 text-sm font-medium text-accent-foreground disabled:opacity-60"
          >
            {busy ? "Envoi..." : "Recevoir mon lien de connexion"}
          </button>
        </form>
      ) : (
        <div className="space-y-4">
          <p className="rounded-lg border border-accent/40 bg-accent/5 p-3 text-sm">
            Si cette adresse est valide, un email vient de partir (pense à regarder dans tes spams). Clique sur le lien
            qu&apos;il contient : il est valable 15 minutes et ne fonctionne qu&apos;une fois.
          </p>
          <form onSubmit={sendCode} className="space-y-2">
            <label className="block text-sm font-medium">Tu utilises l&apos;appli installée ? Saisis le code reçu</label>
            <input
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              placeholder="6 chiffres"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              autoComplete="one-time-code"
              className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm tracking-widest"
            />
            {error && <p className="text-sm text-danger">{error}</p>}
            <button
              disabled={busy || code.length !== 6}
              className="w-full rounded-full border border-accent px-4 py-2 text-sm font-medium disabled:opacity-50"
            >
              Valider le code
            </button>
          </form>
          <button
            type="button"
            onClick={() => {
              setSent(false);
              setCode("");
              setError(null);
            }}
            className="text-xs text-muted underline"
          >
            Changer d&apos;adresse ou redemander un lien
          </button>
        </div>
      )}

      <p className="text-[11px] text-muted">
        En te connectant, tu acceptes que ton adresse email, ton nom et tes commandes soient conservés pour gérer tes
        livraisons. Tu peux supprimer ton compte à tout moment depuis cette page.
      </p>
    </div>
  );
}

function RegularCard({ regular, cutoffDays, onChange }: { regular: Regular; cutoffDays: number; onChange: () => void }) {
  const [editing, setEditing] = useState(false);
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
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-medium">
            {regular.quantity} bouteille{regular.quantity > 1 ? "s" : ""} chaque {weekdayLabel(regular.weekday)}
          </p>
          <p className="text-xs text-muted">Le goût est choisi par le producteur selon sa fabrication du moment.</p>
        </div>
        {!regular.active && (
          <span className="shrink-0 rounded-full border border-border px-2 py-0.5 text-xs">En pause</span>
        )}
      </div>

      {regular.active && regular.deliveries.length > 0 && (
        <ul className="space-y-1.5 text-sm">
          {regular.deliveries.map((d) => (
            <li key={d.date} className="flex items-center justify-between gap-2">
              <span className={d.skipped ? "text-muted line-through" : ""}>{formatDate(d.date)}</span>
              {d.modifiable ? (
                <button
                  disabled={busy}
                  onClick={() =>
                    act(call(`/api/compte/reguliers/${regular.id}/livraison`, "POST", { date: d.date, skip: !d.skipped }))
                  }
                  className="rounded-full border border-border px-3 py-1 text-xs disabled:opacity-50"
                >
                  {d.skipped ? "Rétablir" : "Sauter"}
                </button>
              ) : (
                <span className="text-xs text-muted">{d.skipped ? "sautée" : "déjà en préparation"}</span>
              )}
            </li>
          ))}
        </ul>
      )}
      {regular.active && (
        <p className="text-[11px] text-muted">
          Tu peux modifier ou sauter une livraison jusqu&apos;à {cutoffDays} jours avant sa date. Après, contacte le
          producteur.
        </p>
      )}

      {editing && (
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
              Jour de livraison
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
      )}

      {error && <p className="text-xs text-danger">{error}</p>}

      {!editing && (
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setEditing(true)}
            className="rounded-full border border-border px-3 py-1.5 text-xs"
          >
            Modifier
          </button>
          <button
            disabled={busy}
            onClick={() => act(call(`/api/compte/reguliers/${regular.id}`, "PATCH", { active: !regular.active }))}
            className="rounded-full border border-border px-3 py-1.5 text-xs disabled:opacity-50"
          >
            {regular.active ? "Mettre en pause" : "Reprendre"}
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
    </div>
  );
}

function NewRegularForm({ onCreated }: { onCreated: () => void }) {
  const [quantity, setQuantity] = useState(1);
  const [weekday, setWeekday] = useState(4);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await call("/api/compte/reguliers", "POST", { quantity, weekday });
    if (res.ok) onCreated();
    else setError((res.data.error as string) ?? "Une erreur est survenue.");
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-border bg-white/60 p-4">
      <p className="text-sm font-medium">Programmer une livraison régulière</p>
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
          Jour de livraison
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
      {error && <p className="text-xs text-danger">{error}</p>}
      <button
        disabled={busy}
        className="rounded-full bg-accent px-4 py-2 text-sm font-medium text-accent-foreground disabled:opacity-50"
      >
        Programmer
      </button>
    </form>
  );
}

export default function ComptePage() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [nameInput, setNameInput] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  // Historique : les 5 dernières commandes, le reste se déplie.
  const [showAllHistory, setShowAllHistory] = useState(false);

  async function load() {
    const res = await call("/api/compte/moi", "GET");
    setMe(res.ok ? (res.data as unknown as Me) : null);
  }

  useEffect(() => {
    // Chargement initial des données au montage (motif du projet).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, []);

  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    setNameError(null);
    const res = await call("/api/compte/moi", "PATCH", { name: nameInput });
    if (res.ok) {
      await load();
      notifyAccountChange();
    } else setNameError((res.data.error as string) ?? "Une erreur est survenue.");
  }

  async function logout() {
    await call("/api/compte/deconnexion", "POST");
    setMe(null);
    notifyAccountChange();
  }

  async function deleteAccount() {
    if (
      !window.confirm(
        "Supprimer définitivement ton compte ? Tes livraisons régulières seront arrêtées. Tes commandes passées restent dans le registre du producteur."
      )
    ) {
      return;
    }
    const res = await call("/api/compte/moi", "DELETE");
    if (res.ok) {
      setMe(null);
      notifyAccountChange();
    } else window.alert((res.data.error as string) ?? "La suppression a échoué.");
  }

  if (me === undefined) return <p className="text-sm text-muted">Chargement...</p>;

  if (me === null) {
    return (
      <div>
        <h1 className="mb-3 text-xl font-semibold">Mon compte</h1>
        <LoginForm
          onLoggedIn={() => {
            notifyAccountChange();
            load();
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Mon compte</h1>
          <p className="text-xs text-muted">{me.customer.email}</p>
        </div>
        <button onClick={logout} className="text-xs text-muted underline">
          Déconnexion
        </button>
      </div>

      {!me.customer.name ? (
        <form onSubmit={saveName} className="space-y-2 rounded-xl border border-border bg-white/60 p-4">
          <label className="block text-sm font-medium">Comment t&apos;appelles-tu ?</label>
          <p className="text-xs text-muted">Ce nom apparaîtra sur tes commandes et tes livraisons.</p>
          <input
            required
            maxLength={60}
            placeholder="Ton prénom / nom"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            className="w-full rounded-lg border border-border bg-white px-3 py-2 text-sm"
          />
          {nameError && <p className="text-xs text-danger">{nameError}</p>}
          <button className="rounded-full bg-accent px-4 py-2 text-sm font-medium text-accent-foreground">
            Enregistrer
          </button>
        </form>
      ) : (
        <>
          <RewindBanner />

          <section className="space-y-3">
            <h2 className="text-sm font-medium">Mes livraisons régulières</h2>
            {me.regulars.map((r) => (
              <RegularCard key={r.id} regular={r} cutoffDays={me.cutoffDays} onChange={load} />
            ))}
            {me.regulars.length < 3 && <NewRegularForm onCreated={load} />}
          </section>

          <section className="space-y-2">
            <h2 className="text-sm font-medium">Mes commandes précédentes</h2>
            {me.history.length === 0 ? (
              <p className="text-sm text-muted">
                Aucune commande retrouvée pour le moment. Si tu as déjà passé commande, ton historique apparaîtra ici
                sous 24 h (le temps de relier tes commandes précédentes à cette adresse). Les commandes passées avec
                cette adresse email et les livraisons de tes régulières déjà faites s&apos;affichent ici.
              </p>
            ) : (
              <div className="space-y-2 rounded-xl border border-border bg-white/60 p-3 text-sm">
                <ul className="space-y-1.5">
                  {(showAllHistory ? me.history : me.history.slice(0, HISTORY_PREVIEW)).map((h) => (
                    <li key={h.id} className="flex items-baseline justify-between gap-2">
                      <span className="min-w-0">
                        {h.quantity} × {h.recipe}
                      </span>
                      <span className="shrink-0 text-xs text-muted">
                        {h.date.slice(8, 10)}/{h.date.slice(5, 7)}/{h.date.slice(0, 4)}
                        {h.delivered ? "" : " · à venir"}
                      </span>
                    </li>
                  ))}
                </ul>
                {me.history.length > HISTORY_PREVIEW && (
                  <button
                    type="button"
                    onClick={() => setShowAllHistory((v) => !v)}
                    aria-expanded={showAllHistory}
                    className="flex w-full items-center justify-center gap-1 rounded-full border border-border bg-white py-1.5 text-xs"
                  >
                    {showAllHistory
                      ? "Réduire ▴"
                      : `Voir les ${me.history.length - HISTORY_PREVIEW} commandes précédentes ▾`}
                  </button>
                )}
              </div>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="text-sm font-medium">Mes statistiques</h2>
            <CustomerStats />
          </section>
        </>
      )}

      <div className="border-t border-border pt-4 text-center">
        <button onClick={deleteAccount} className="text-xs text-muted underline">
          Supprimer mon compte
        </button>
      </div>
    </div>
  );
}
