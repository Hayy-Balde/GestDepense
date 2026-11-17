import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '../ui/dialog'
import ExpenseForm from '../expenses/ExpenseForm'
import IncomeForm from '../incomes/IncomeForm'
import { useQuickAddStore } from '../../stores/quickAddStore'
import { TrendingUp, TrendingDown } from 'lucide-react'

export function QuickAddModals() {
  const { expenseOpen, incomeOpen, closeExpense, closeIncome, expenseSaved, incomeSaved } = useQuickAddStore()

  return (
    <>
      <Dialog open={expenseOpen} onOpenChange={closeExpense}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-expense-soft text-expense"><TrendingDown className="w-4 h-4" aria-hidden="true" /></span>
              <span>Ajouter une dépense</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Le montant est déduit du compte ou de la caisse choisi.
            </DialogDescription>
          </DialogHeader>
          <ExpenseForm onSuccess={expenseSaved} onCancel={closeExpense} />
        </DialogContent>
      </Dialog>

      <Dialog open={incomeOpen} onOpenChange={closeIncome}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-income-soft text-income"><TrendingUp className="w-4 h-4" aria-hidden="true" /></span>
              <span>Ajouter un revenu</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Remplissez les détails ci-dessous pour enregistrer une entrée d'argent.
            </DialogDescription>
          </DialogHeader>
          <IncomeForm onSuccess={incomeSaved} onCancel={closeIncome} />
        </DialogContent>
      </Dialog>
    </>
  )
}