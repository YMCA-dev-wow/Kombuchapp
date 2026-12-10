"use client";

import { useEffect, useState, type ReactNode } from "react";
import { MONTH_NAMES, WEEKDAY_NAMES, REWIND_END, type Rewind } from "@/lib/rewindShared";
import { REWIND_SEEN_KEY, notifyAccountChange } from "@/components/AccountButton";

const MONTH_INITIALS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];

function plural(n: number, singular: string, pluralForm = `${singular}s`): string {
  return `${n} ${n > 1 ? pluralForm : singular}`;
}

// "2026-09-07" -> "7 septembre"
function longDate(day: string): string {
  return `${Number(day.slice(8, 10))} ${MONTH_NAMES[Number(day.slice(5, 7)) - 1]}`;
}

type Slide = { bg: string; fg: string; node: ReactNode };

const Pill = ({ children, bg, fg }: { children: ReactNode; bg: string; fg: string }) => (
  <span className="inline-block rounded-full px-3 py-1.5 text-xs font-medium" style={{ background: bg, color: fg }}>
    {children}
  </span>
);

function buildSlides(r: Rewind): Slide[] {
  const slides: Slide[] = [];
  const white = "#ffffff";
  const ink = "#23201b";

  slides.push({
    bg: "#7a8450",
    fg: white,
    node: (
      <>
        <p className="text-sm opacity-85">Rewind {r.year}</p>
        <div>
          <p className="text-4xl font-medium leading-tight">Ton année en kombucha</p>
          <p className="mt-3 text-lg">{r.name ? `${r.name}, voici` : "Voici"} ton résumé.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Pill bg="rgba(255,255,255,.2)" fg={white}>
            {plural(r.commandes, "commande")}
          </Pill>
          <Pill bg="rgba(255,255,255,.2)" fg={white}>
            {plural(r.bottles, "bouteille")}
          </Pill>
        </div>
      </>
    ),
  });

  slides.push({
    bg: "#f3efe4",
    fg: ink,
    node: (
      <>
        <p className="text-sm opacity-70">Le début de l&apos;aventure</p>
        <div>
          <p className="text-lg">Tout a commencé en</p>
          <p className="text-5xl font-medium leading-tight">{MONTH_NAMES[r.first.month - 1]}</p>
          <p className="mt-3 text-lg">
            {r.first.recipe ? `Ta première bouteille : ${r.first.recipe}, le ${longDate(r.first.day)}.` : `Ta première commande : le ${longDate(r.first.day)}.`}
          </p>
        </div>
        {r.earlyAdopter ? (
          <Pill bg="#c9a227" fg="#412402">
            Early adopter · parmi les 5 premiers clients
          </Pill>
        ) : (
          <span />
        )}
      </>
    ),
  });

  if (r.favorite) {
    const max = Math.max(1, r.topRecipes[0]?.total ?? 1);
    slides.push({
      bg: "#b3452f",
      fg: white,
      node: (
        <>
          <p className="text-sm opacity-85">Ton goût préféré</p>
          <div>
            <p className="text-4xl font-medium leading-tight">{r.favorite.name}</p>
            <p className="mt-3 text-lg">
              {plural(r.favorite.total, "bouteille")} · {r.favorite.pct} % de tes commandes
            </p>
          </div>
          <div className="space-y-3">
            {r.topRecipes.map((t, i) => (
              <div key={t.name}>
                <p className="mb-1 text-xs opacity-90">{t.name}</p>
                <div className="h-2.5 rounded-full" style={{ width: `${(t.total / max) * 100}%`, background: white, opacity: 1 - i * 0.3 }} />
              </div>
            ))}
          </div>
        </>
      ),
    });
  }

  const maxMonth = Math.max(1, ...r.months.map((m) => m.bottles));
  slides.push({
    bg: "#4a7a8a",
    fg: white,
    node: (
      <>
        <p className="text-sm opacity-85">Ton mois le plus gourmand</p>
        <div>
          <p className="text-5xl font-medium leading-tight">{MONTH_NAMES[r.recordMonth.month - 1]}</p>
          <p className="mt-3 text-lg">
            {plural(r.recordMonth.commandes, "commande")} · {plural(r.recordMonth.bottles, "bouteille")}
          </p>
        </div>
        <div>
          <div className="flex h-24 items-end gap-1.5">
            {r.months.map((m, i) => (
              <div
                key={i}
                className="flex-1 rounded-sm"
                style={{
                  height: `${Math.max(4, (m.bottles / maxMonth) * 100)}%`,
                  background: i === r.recordMonth.month - 1 ? white : "rgba(255,255,255,.4)",
                }}
              />
            ))}
          </div>
          <div className="mt-1 flex gap-1.5 text-[11px] opacity-80">
            {MONTH_INITIALS.map((l, i) => (
              <span key={i} className="flex-1 text-center">
                {l}
              </span>
            ))}
          </div>
        </div>
      </>
    ),
  });

  const total = Math.max(1, r.bought + r.offered);
  slides.push({
    bg: "#8a5a8a",
    fg: white,
    node: (
      <>
        <p className="text-sm opacity-85">Curieux de nature</p>
        <div>
          <p className="text-4xl font-medium leading-tight">
            {r.tasted} goût{r.tasted > 1 ? "s" : ""} sur {Math.max(r.menu, r.tasted)}
          </p>
          <p className="mt-3 text-lg">
            {r.tasted * 2 > Math.max(r.menu, r.tasted) ? "Tu as goûté plus de la moitié de la carte." : "Il t'en reste à découvrir !"}
          </p>
        </div>
        <div>
          <div className="flex h-3 overflow-hidden rounded-full">
            <div style={{ width: `${(r.bought / total) * 100}%`, background: white }} />
            <div style={{ width: `${(r.offered / total) * 100}%`, background: "#c9a227" }} />
          </div>
          <p className="mt-2 text-xs opacity-90">
            {plural(r.bought, "achetée")} · {plural(r.offered, "offerte")}
          </p>
        </div>
      </>
    ),
  });

  if (r.rank) {
    const heights = [100, 82, 66, 52, 40];
    slides.push({
      bg: "#c9a227",
      fg: "#412402",
      node: (
        <>
          <p className="text-sm opacity-80">Dans le top 5 des clients</p>
          <div>
            <p className="text-6xl font-medium leading-tight">n°{r.rank.position}</p>
            <p className="mt-3 text-lg">sur {r.rank.of} clients, offertes et achetées confondues.</p>
          </div>
          <div className="flex h-24 items-end gap-2">
            {heights.map((h, i) => (
              <div
                key={i}
                className="flex-1 rounded-sm"
                style={{ height: `${h}%`, background: i + 1 === r.rank!.position ? "#412402" : "rgba(65,36,2,.3)" }}
              />
            ))}
          </div>
        </>
      ),
    });
  }

  slides.push({
    bg: "#f3efe4",
    fg: ink,
    node: (
      <>
        <p className="text-sm opacity-70">Ta plus grosse commande</p>
        <div>
          <p className="text-5xl font-medium leading-tight">{plural(r.biggest.bottles, "bouteille")}</p>
          <p className="mt-3 text-lg">Le {longDate(r.biggest.day)}.</p>
        </div>
        {r.biggest.isRecord ? (
          <Pill bg="#b3452f" fg={white}>
            Record de l&apos;année parmi tous les clients
          </Pill>
        ) : (
          <span />
        )}
      </>
    ),
  });

  if (r.loyalty) {
    slides.push({
      bg: "#3f5f8a",
      fg: white,
      node: (
        <>
          <p className="text-sm opacity-85">Fidélité</p>
          <div>
            <p className="text-4xl font-medium leading-tight">{r.loyalty.weeks} semaines de suite</p>
            <p className="mt-3 text-lg">
              Ta plus belle série. Ton jour préféré : le {WEEKDAY_NAMES[r.loyalty.favoriteWeekday]}.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {Array.from({ length: Math.min(r.loyalty.weeks, 12) }).map((_, i) => (
              <span key={i} className="inline-block h-6 w-6 rounded-full bg-white" />
            ))}
          </div>
        </>
      ),
    });
  }

  slides.push({
    bg: "#7a8450",
    fg: white,
    node: (
      <>
        <p className="text-sm opacity-85">Tous ensemble</p>
        <div>
          <p className="text-4xl font-medium leading-tight">
            {plural(r.community, "bouteille")} partagée{r.community > 1 ? "s" : ""} en {r.year}
          </p>
          <p className="mt-3 text-lg">Merci de faire partie de l&apos;aventure.</p>
        </div>
        <Pill bg="rgba(255,255,255,.2)" fg={white}>
          YMCA Kombucha
        </Pill>
      </>
    ),
  });

  return slides;
}

function Viewer({ rewind, onClose }: { rewind: Rewind; onClose: () => void }) {
  const slides = buildSlides(rewind);
  const [index, setIndex] = useState(0);
  const [touchX, setTouchX] = useState<number | null>(null);

  const next = () => setIndex((i) => Math.min(i + 1, slides.length - 1));
  const prev = () => setIndex((i) => Math.max(i - 1, 0));

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "ArrowRight") setIndex((i) => Math.min(i + 1, slides.length - 1));
      else if (e.key === "ArrowLeft") setIndex((i) => Math.max(i - 1, 0));
      else if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [slides.length, onClose]);

  const slide = slides[index];
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70" role="dialog" aria-label={`Rewind ${rewind.year}`}>
      {/* Plein écran sur téléphone (toute la largeur et toute la hauteur visibles) ;
          sur grand écran, une fenêtre verticale centrée. */}
      <div
        className="relative flex h-full w-full flex-col overflow-hidden sm:h-[min(760px,92dvh)] sm:max-w-sm sm:rounded-3xl"
        style={{ background: slide.bg, color: slide.fg }}
        onTouchStart={(e) => setTouchX(e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touchX === null) return;
          const diff = e.changedTouches[0].clientX - touchX;
          if (diff < -50) next();
          else if (diff > 50) prev();
          setTouchX(null);
        }}
      >
        <div className="relative z-10 flex gap-1 px-4 pt-4">
          {slides.map((_, i) => (
            <span
              key={i}
              className="h-1 flex-1 rounded-full"
              style={{ background: slide.fg, opacity: i <= index ? 0.9 : 0.3 }}
            />
          ))}
        </div>
        <button
          onClick={onClose}
          aria-label="Fermer le Rewind"
          className="absolute right-3 top-7 z-20 rounded-full px-3 py-1 text-2xl leading-none"
          style={{ color: slide.fg }}
        >
          ×
        </button>

        <div className="flex flex-1 flex-col justify-between p-7 pb-20 pt-12">{slide.node}</div>

        <button aria-label="Écran précédent" onClick={prev} className="absolute bottom-0 left-0 top-16 z-10 w-1/3" />
        <button aria-label="Écran suivant" onClick={next} className="absolute bottom-0 right-0 top-16 z-10 w-2/3" />
        {index === slides.length - 1 && (
          <button
            onClick={() => setIndex(0)}
            className="absolute bottom-5 right-5 z-20 rounded-full border px-3 py-1.5 text-xs"
            style={{ borderColor: slide.fg, color: slide.fg }}
          >
            Revoir
          </button>
        )}
      </div>
    </div>
  );
}

// Bandeau « Ton Rewind est prêt » (dans « Mon compte », jusqu'à fin janvier) et
// visionneuse plein écran façon « stories ».
export function RewindBanner() {
  const [rewind, setRewind] = useState<Rewind | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/compte/rewind");
        if (!res.ok) return;
        const data = await res.json();
        setRewind(data.rewind ?? null);
      } catch {
        // Le Rewind est un bonus : en cas d'échec, on n'affiche simplement rien.
      }
    })();
  }, []);

  if (!rewind) return null;

  const endDay = Number(REWIND_END.slice(8, 10));
  const endMonth = MONTH_NAMES[Number(REWIND_END.slice(5, 7)) - 1];

  return (
    <>
      <div className="rounded-xl p-4 text-white" style={{ background: "#7a8450" }}>
        <p className="text-lg font-medium">Ton Rewind {rewind.year} est prêt</p>
        <p className="mt-1 text-sm opacity-90">
          Ton année en kombucha en quelques écrans. Disponible jusqu&apos;au {endDay} {endMonth}.
        </p>
        <button
          onClick={() => {
            setOpen(true);
            // Le point rouge de l'icône de compte disparaît une fois le Rewind ouvert.
            try {
              window.localStorage.setItem(REWIND_SEEN_KEY, "1");
            } catch {
              // Stockage indisponible : le point restera simplement affiché.
            }
            notifyAccountChange();
          }}
          className="mt-3 rounded-full bg-white px-4 py-2 text-sm font-medium"
          style={{ color: "#4d5530" }}
        >
          Voir mon Rewind
        </button>
      </div>
      {open && <Viewer rewind={rewind} onClose={() => setOpen(false)} />}
    </>
  );
}
