// Palette de couleurs des goûts dans les graphiques (Suivi du producteur et
// statistiques du compte client). La couleur d'un goût dépend de sa position
// dans la liste globale des goûts : elle est donc la même partout.
export const CHART_COLORS = ["#7a8450", "#b3452f", "#4a7a8a", "#c9a227", "#8a5a8a", "#5a8a6a", "#a26b3f", "#3f5f8a"];

export function recipeColor(recipeNames: string[], name: string): string {
  return CHART_COLORS[Math.max(0, recipeNames.indexOf(name)) % CHART_COLORS.length];
}
