// Rewind de l'année (résumé affiché dans « Mon compte »), utilisable côté
// navigateur ET serveur.

export const REWIND_YEAR = 2026;
// Période pendant laquelle le Rewind est visible dans « Mon compte ».
export const REWIND_START = "2026-12-01";
export const REWIND_END = "2027-01-31";
// Un client reçoit son Rewind à partir de ce nombre de bouteilles sur l'année
// (quel que soit le nombre de commandes).
export const REWIND_MIN_BOTTLES = 3;

export const MONTH_NAMES = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
];

// Indexé par jour ISO (1 = lundi … 7 = dimanche).
export const WEEKDAY_NAMES = ["", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];

// Une « commande » = les bouteilles livrées le même jour à un client.
export type Rewind = {
  year: number;
  name: string;
  commandes: number;
  bottles: number;
  first: { day: string; month: number; recipe: string | null };
  earlyAdopter: boolean;
  favorite: { name: string; total: number; pct: number } | null;
  topRecipes: { name: string; total: number }[];
  recordMonth: { month: number; commandes: number; bottles: number };
  months: { bottles: number; commandes: number }[];
  bought: number;
  offered: number;
  tasted: number;
  menu: number;
  // Présent seulement pour les 5 meilleurs clients.
  rank: { position: number; of: number } | null;
  biggest: { bottles: number; day: string; isRecord: boolean };
  // Présent seulement si le client a commandé au moins 2 semaines de suite.
  loyalty: { weeks: number; favoriteWeekday: number } | null;
  community: number;
};
