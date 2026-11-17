/**
 * « Reste à vivre » du mois, en % (docs/DESIGN.md § 5.3) :
 * 1 − dépenses ÷ budget total s'il existe un budget, sinon
 * (revenus − dépenses) ÷ revenus. Borné entre 0 et 100.
 * `null` quand rien ne permet de le calculer (ni budget ni revenu).
 */
export function resteAVivre({ incomes, expenses, budgetTotal }: {
  incomes: number
  expenses: number
  budgetTotal?: number | null
}): number | null {
  const clamp = (v: number) => Math.max(0, Math.min(100, v))
  if (budgetTotal && budgetTotal > 0) return clamp((1 - expenses / budgetTotal) * 100)
  if (incomes > 0) return clamp(((incomes - expenses) / incomes) * 100)
  return null
}
