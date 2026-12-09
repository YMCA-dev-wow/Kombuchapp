"use client";

import { useEffect, useState } from "react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, LabelList, ResponsiveContainer } from "recharts";
import { recipeColor } from "@/lib/chartColors";

type Stats = {
  total: number;
  bought: number;
  offered: number;
  byRecipe: { name: string; total: number }[];
  byMonth: Record<string, string | number>[];
  recipeNames: string[];
  monthRecipes: string[];
  rank: { position: number; of: number; ahead: number } | null;
};

const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

// "2026-10" -> "oct. 26"
function formatMonth(label: string): string {
  const match = label.match(/^(\d{4})-(\d{2})$/);
  return match ? `${MONTHS[Number(match[2]) - 1]} ${match[1].slice(2)}` : label;
}

type TooltipPayload = { name: string; value: number; color: string; payload: Record<string, string | number> };

function MonthTooltip({ active, payload }: { active?: boolean; payload?: TooltipPayload[] }) {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0].payload;
  const items = payload.filter((p) => Number(p.value) > 0);
  return (
    <div className="rounded-lg border border-border bg-white p-2 text-xs shadow-sm">
      <p className="mb-1 font-medium">{formatMonth(String(row.period))}</p>
      {items.map((p) => (
        <p key={p.name} className="flex items-center gap-1.5">
          <span className="inline-block h-2 w-2 rounded-full" style={{ background: p.color }} />
          {p.name} : {p.value}
        </p>
      ))}
      <p className="mt-1 border-t border-border pt-1 font-medium">Total : {row.Total}</p>
    </div>
  );
}

// Statistiques personnelles du client : bouteilles par goût, offertes / achetées,
// bouteilles par mois (couleurs par goût, comme dans le Suivi du producteur) et
// classement anonyme parmi les clients.
export function CustomerStats() {
  const [stats, setStats] = useState<Stats | null | undefined>(undefined);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/compte/stats");
        setStats(res.ok ? ((await res.json()) as Stats) : null);
      } catch {
        setStats(null);
      }
    })();
  }, []);

  if (stats === undefined) return <p className="text-sm text-muted">Chargement de tes statistiques...</p>;
  if (stats === null || stats.total === 0) {
    return (
      <p className="text-sm text-muted">
        Tes statistiques apparaîtront ici dès que tu auras des commandes enregistrées avec cette adresse email.
      </p>
    );
  }

  const colorOf = (name: string) => recipeColor(stats.recipeNames, name);
  const maxRecipe = Math.max(1, ...stats.byRecipe.map((r) => r.total));
  const boughtPct = Math.round((stats.bought / stats.total) * 100);
  const offeredPct = 100 - boughtPct;
  const lastRecipe = stats.monthRecipes[stats.monthRecipes.length - 1];

  return (
    <div className="space-y-5">
      {/* Total et classement (anonyme : jamais le nom d'un autre client). */}
      <div className="rounded-xl border border-border bg-white/60 p-4">
        <p className="text-2xl font-semibold">
          {stats.total} <span className="text-sm font-normal text-muted">bouteille{stats.total > 1 ? "s" : ""} au total</span>
        </p>
        {stats.rank && (
          <p className="mt-1 text-sm">
            Tu es n°{stats.rank.position} sur {stats.rank.of} clients
            {stats.rank.of > 1 && (
              <span className="text-muted"> · plus de bouteilles que {stats.rank.ahead} % des autres clients</span>
            )}
          </p>
        )}
        <p className="mt-1 text-[11px] text-muted">
          Classement selon le nombre de bouteilles commandées (offertes et achetées confondues).
        </p>
      </div>

      {/* Offertes / achetées */}
      <div className="rounded-xl border border-border bg-white/60 p-4">
        <h3 className="mb-2 text-sm font-medium">Achetées / offertes</h3>
        <div className="flex h-3 overflow-hidden rounded-full bg-border/60">
          <div style={{ width: `${boughtPct}%`, background: "#7a8450" }} />
          <div style={{ width: `${offeredPct}%`, background: "#c9a227" }} />
        </div>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: "#7a8450" }} />
            Achetées : {stats.bought} ({boughtPct} %)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: "#c9a227" }} />
            Offertes : {stats.offered} ({offeredPct} %)
          </span>
        </div>
      </div>

      {/* Bouteilles par goût */}
      <div>
        <h3 className="mb-3 text-sm font-medium">Bouteilles par goût</h3>
        <div className="space-y-2.5 rounded-xl border border-border bg-white/60 p-4">
          {stats.byRecipe.map((r) => (
            <div key={r.name}>
              <div className="mb-1 flex justify-between gap-2 text-xs">
                <span className="min-w-0 truncate">{r.name}</span>
                <span className="shrink-0 font-medium">
                  {r.total} <span className="font-normal text-muted">({Math.round((r.total / stats.total) * 100)} %)</span>
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-border/60">
                <div
                  className="h-2.5 rounded-full"
                  style={{ width: `${(r.total / maxRecipe) * 100}%`, background: colorOf(r.name) }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Bouteilles par mois, couleurs par goût */}
      <div>
        <h3 className="mb-3 text-sm font-medium">Bouteilles par mois</h3>
        <div className="rounded-xl border border-border bg-white/60 p-4">
          <div style={{ height: 240 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.byMonth} margin={{ top: 18, right: 4, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                <XAxis dataKey="period" tickFormatter={formatMonth} fontSize={11} interval="preserveStartEnd" />
                <YAxis allowDecimals={false} fontSize={11} />
                <Tooltip content={<MonthTooltip />} cursor={{ fill: "rgba(0,0,0,0.04)" }} />
                {stats.monthRecipes.map((name) => (
                  <Bar key={name} dataKey={name} stackId="total" fill={colorOf(name)} maxBarSize={36}>
                    {name === lastRecipe && (
                      <LabelList
                        content={(props: {
                          x?: number | string;
                          y?: number | string;
                          width?: number | string;
                          index?: number;
                        }) => {
                          const x = Number(props.x ?? 0);
                          const y = Number(props.y ?? 0);
                          const width = Number(props.width ?? 0);
                          const total = Number(stats.byMonth[props.index ?? 0]?.Total ?? 0);
                          if (!total) return null;
                          return (
                            <text x={x + width / 2} y={y - 5} textAnchor="middle" fontSize={11} fill="#23201b">
                              {total}
                            </text>
                          );
                        }}
                      />
                    )}
                  </Bar>
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
            {stats.monthRecipes.map((name) => (
              <span key={name} className="flex items-center gap-1.5">
                <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: colorOf(name) }} />
                {name}
              </span>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-muted">
            12 derniers mois · le chiffre au-dessus de chaque barre est le total du mois · touche une barre pour le détail.
          </p>
        </div>
      </div>
    </div>
  );
}
