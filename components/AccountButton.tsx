"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { REWIND_YEAR } from "@/lib/rewindShared";

type State = { connected: boolean; initial?: string; rewind?: boolean };

// Clé du navigateur retenant que le Rewind a été ouvert (le point rouge disparaît).
export const REWIND_SEEN_KEY = `rewind-vu-${REWIND_YEAR}`;
const CACHE_KEY = "compte-etat";
const CACHE_MS = 5 * 60 * 1000;
const CHANGE_EVENT = "compte-etat-change";

// À appeler après une connexion, une déconnexion, un changement de prénom ou
// l'ouverture du Rewind : l'icône de l'en-tête se met à jour tout de suite.
export function notifyAccountChange(): void {
  try {
    window.sessionStorage.removeItem(CACHE_KEY);
  } catch {
    // Stockage indisponible : rien à nettoyer.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

// Icône de compte de l'en-tête : personne en contour (pas connecté), rond avec
// l'initiale du prénom (connecté), et petit point rouge tant que le Rewind
// disponible n'a pas été ouvert. L'état « connecté » est mémorisé 5 minutes pour
// ne pas interroger le serveur à chaque page.
export function AccountButton() {
  const [state, setState] = useState<State>({ connected: false });
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        setSeen(window.localStorage.getItem(REWIND_SEEN_KEY) === "1");
        const cached = window.sessionStorage.getItem(CACHE_KEY);
        if (cached) {
          const parsed = JSON.parse(cached) as { at: number; state: State };
          if (Date.now() - parsed.at < CACHE_MS) {
            setState(parsed.state);
            return;
          }
        }
        const res = await fetch("/api/compte/etat");
        if (!res.ok) return;
        const fresh = (await res.json()) as State;
        setState(fresh);
        // Seul l'état « connecté » est mémorisé : une connexion toute fraîche ne doit jamais être masquée.
        if (fresh.connected) {
          window.sessionStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), state: fresh }));
        }
      } catch {
        // L'icône reste simplement en « pas connecté » (stockage ou réseau indisponible).
      }
    }
    load();
    window.addEventListener(CHANGE_EVENT, load);
    return () => window.removeEventListener(CHANGE_EVENT, load);
  }, []);

  const showDot = state.connected && state.rewind === true && !seen;
  return (
    <Link
      href="/compte"
      aria-label={showDot ? "Mon compte (ton Rewind est disponible)" : "Mon compte"}
      className="relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
    >
      {state.connected ? (
        <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-accent text-sm font-medium text-accent-foreground">
          {state.initial}
        </span>
      ) : (
        <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border text-foreground/80">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="8" r="4" />
            <path d="M4 20c0-3.5 3.6-6 8-6s8 2.5 8 6" />
          </svg>
        </span>
      )}
      {showDot && (
        <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-background bg-danger" />
      )}
    </Link>
  );
}
