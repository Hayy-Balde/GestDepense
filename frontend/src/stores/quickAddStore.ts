import { create } from 'zustand'

/**
 * Fenêtres d'ajout globales (dépense, revenu), ouvertes depuis l'en-tête, le
 * tableau de bord ou une page. C'est l'unique formulaire d'ajout : les pages
 * suivent `expenseVersion` / `incomeVersion` pour se rafraîchir après un ajout.
 */
interface QuickAddState {
  expenseOpen: boolean
  incomeOpen: boolean
  expenseVersion: number
  incomeVersion: number
  openExpense: () => void
  openIncome: () => void
  closeExpense: () => void
  closeIncome: () => void
  expenseSaved: () => void
  incomeSaved: () => void
}

export const useQuickAddStore = create<QuickAddState>((set) => ({
  expenseOpen: false,
  incomeOpen: false,
  expenseVersion: 0,
  incomeVersion: 0,
  openExpense: () => set({ expenseOpen: true }),
  openIncome: () => set({ incomeOpen: true }),
  closeExpense: () => set({ expenseOpen: false }),
  closeIncome: () => set({ incomeOpen: false }),
  expenseSaved: () => set((s) => ({ expenseOpen: false, expenseVersion: s.expenseVersion + 1 })),
  incomeSaved: () => set((s) => ({ incomeOpen: false, incomeVersion: s.incomeVersion + 1 })),
}))
