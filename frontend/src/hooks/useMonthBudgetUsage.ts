import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { create } from 'zustand'
import { api } from '@/services/api'
import { useQuickAddStore } from '@/stores/quickAddStore'
import type { BudgetByCategory } from '@/types'

/** Incrémenté par la page Budgets quand ses données changent. */
export const useBudgetVersionStore = create<{ version: number; bump: () => void }>((set) => ({
  version: 0,
  bump: () => set((s) => ({ version: s.version + 1 })),
}))

/**
 * Part du budget du mois en cours déjà dépensée (en %), comme la synthèse de
 * la page Budgets. `null` tant qu'aucun budget n'est alloué ou en cas d'erreur.
 *
 * Rechargé après chaque dépense ajoutée, chaque mise à jour de la page Budgets
 * et chaque changement de page.
 */
export function useMonthBudgetUsage(): number | null {
  const [usage, setUsage] = useState<number | null>(null)
  const expenseVersion = useQuickAddStore((s) => s.expenseVersion)
  const budgetVersion = useBudgetVersionStore((s) => s.version)
  const { pathname } = useLocation()

  useEffect(() => {
    let cancelled = false
    const now = new Date()
    api
      .get('/budgets/by-category', { params: { month: now.getMonth() + 1, year: now.getFullYear() } })
      .then((res) => {
        const data = res.data as BudgetByCategory | undefined
        const allocated = Number(data?.total_allocated) || 0
        const spent = Number(data?.total_spent) || 0
        if (!cancelled) setUsage(allocated > 0 ? Math.round((spent / allocated) * 100) : null)
      })
      .catch(() => { if (!cancelled) setUsage(null) })
    return () => { cancelled = true }
  }, [expenseVersion, budgetVersion, pathname])

  return usage
}
