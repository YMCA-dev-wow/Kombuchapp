"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { notifyAccountChange } from "@/components/AccountButton";

// Le lien de l'email ouvre cette page, qui n'est PAS connectée d'elle-même :
// c'est le clic sur le bouton qui valide le lien (les antivirus et aperçus de
// messagerie visitent les liens des emails et le « consommeraient » sinon).
export function LoginLinkButton({ token }: { token: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function login() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/compte/connexion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      if (res.ok) {
        notifyAccountChange();
        router.push("/compte");
        router.refresh();
        return;
      }
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Lien invalide, expiré ou déjà utilisé.");
    } catch {
      setError("Impossible de contacter le serveur. Vérifie ta connexion.");
    }
    setBusy(false);
  }

  return (
    <div className="space-y-4 py-6 text-center">
      <p className="text-lg font-medium">Connexion à ton espace</p>
      <p className="text-sm text-muted">Clique sur le bouton pour te connecter.</p>
      <button
        onClick={login}
        disabled={busy}
        className="rounded-full bg-accent px-6 py-2.5 text-sm font-medium text-accent-foreground disabled:opacity-60"
      >
        {busy ? "Connexion..." : "Me connecter"}
      </button>
      {error && (
        <div className="space-y-2">
          <p className="text-sm text-danger">{error}</p>
          <a href="/compte" className="text-xs underline">
            Demander un nouveau lien
          </a>
        </div>
      )}
    </div>
  );
}
