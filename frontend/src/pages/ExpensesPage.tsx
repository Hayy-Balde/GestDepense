import ExpenseList from '../components/expenses/ExpenseList'
import ExpenseBilan from '../components/expenses/ExpenseBilan'
import { useQuickAddStore } from '../stores/quickAddStore'
import { Plus, TrendingDown } from 'lucide-react'

export default function ExpensesPage() {
  // Un seul formulaire d'ajout : la fenêtre globale. La liste et le bilan se
  // rechargent quand une dépense y est enregistrée (`expenseVersion`).
  const openExpense = useQuickAddStore((s) => s.openExpense)
  const refreshKey = useQuickAddStore((s) => s.expenseVersion)
  return (
    <div className="p-6 space-y-6 animate-in fade-in duration-300">
      {/* Header Section */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 pb-4 border-b border-[var(--border)]">
        <div>
          <div className="flex items-center space-x-2">
            <div className="p-1.5 rounded-lg bg-expense-soft text-expense">
              <TrendingDown className="w-5 h-5" />
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-[var(--foreground)]">Dépenses</h1>
          </div>
          <p className="text-sm text-[var(--muted-foreground)] mt-1">
            Gérez et analysez toutes vos sorties d'argent au même endroit.
          </p>
        </div>
        
        {/* Create Button */}
        <button
          onClick={openExpense}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-[15px] font-semibold whitespace-nowrap bg-primary text-primary-foreground hover:bg-primary-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Nouvelle Dépense</span>
        </button>
      </div>

      {/* Bilan mensuel */}
      <ExpenseBilan key={`bilan-${refreshKey}`} />

      {/* Dynamic Filtered List Table */}
      <ExpenseList key={refreshKey} />
    </div>
  )
}
