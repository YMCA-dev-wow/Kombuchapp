// Constantes des clients réguliers, utilisables côté navigateur ET serveur.

// Goût provisoire des commandes créées automatiquement : le producteur le
// remplace (bouton « Modifier ») au moment de décider des goûts de la F2.
export const PLACEHOLDER_RECIPE = "Goût à renseigner";

// Les commandes d'un régulier apparaissent à l'avance sur cette durée.
export const GENERATION_DAYS_AHEAD = 14;

// Jour de la semaine au format ISO : 1 = lundi … 7 = dimanche.
export const WEEKDAYS: { value: number; label: string }[] = [
  { value: 1, label: "lundi" },
  { value: 2, label: "mardi" },
  { value: 3, label: "mercredi" },
  { value: 4, label: "jeudi" },
  { value: 5, label: "vendredi" },
  { value: 6, label: "samedi" },
  { value: 7, label: "dimanche" },
];
