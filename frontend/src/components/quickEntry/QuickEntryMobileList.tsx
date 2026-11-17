import { ChevronRight, Plus, TrendingDown, TrendingUp } from 'lucide-react'
import { Amount } from '@/components/ui/amount'
import type { Account } from '@/types/account'
import type { Category, Caisse } from '@/types'
import type { QuickEntryRow, QuickEntryType } from '@/types/quickEntry'
import { parseAmount, sourceCurrency } from '@/lib/entryForm'
import { isBlankRow } from '@/lib/quickEntryRules'
import { cn } from '@/lib/utils'
import type { QuickEntryFieldErrors } from './QuickEntryRow'

interface QuickEntryMobileListProps {
  rows: QuickEntryRow[]
  errors: Record<number, QuickEntryFieldErrors>
  accounts: Account[]
  caisses: Caisse[]
  categories: Category[]
  currency: string
  onAdd: (type: QuickEntryType) => void
  onOpen: (index: number) => void
}

/**
 * Saisie rapide sur mobile : une liste d'écritures. On ajoute par une
 * fenêtre, on touche une ligne pour la modifier.
 */
export default function QuickEntryMobileList({ rows, errors, accounts, caisses, categories, currency, onAdd, onOpen }: QuickEntryMobileListProps) {
  // Les lignes vierges (amorce du tableau) ne sont pas des écritures.
  const items = rows.map((row, index) => ({ row, index })).filter(({ row }) => !isBlankRow(row))
  const shortDate = (iso: string) =>
    iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : ''

  return (
    <section className="space-y-3" aria-label="Écritures à enregistrer">
      <div className="grid grid-cols-2 gap-2">
        {(['expense', 'income'] as const).map((type) => (
          <button
            key={type}
            type="button"
            onClick={() => onAdd(type)}
            className={cn(
              'flex h-14 items-center justify-center gap-2 rounded-[var(--radius-xl)] text-[15px] font-bold transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
              type === 'expense' ? 'bg-primary text-primary-foreground hover:bg-primary-hover' : 'bg-card text-foreground hover:bg-muted',
            )}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {type === 'expense' ? 'Dépense' : 'Revenu'}
          </button>
        ))}
      </div>

      {items.length === 0 ? (
        <div className="rounded-[var(--radius-2xl)] bg-card px-5 py-10 text-center">
          <p className="text-[15px] font-bold text-foreground">Aucune écriture pour l’instant</p>
          <p className="mt-1 text-sm text-muted-foreground">Ajoutez une dépense ou un revenu : elle apparaîtra ici avant l’enregistrement.</p>
        </div>
      ) : (
        <ul className="overflow-hidden rounded-[var(--radius-2xl)] bg-card dark:shadow-card">
          {items.map(({ row, index }, position) => {
            const isExpense = row.type === 'expense'
            const amount = parseAmount(row.amount)
            const category = categories.find((c) => c.id === row.category_id)?.name
            const sourceName = row.caisse_id
              ? caisses.find((c) => c.id === row.caisse_id)?.name
              : accounts.find((a) => a.id === row.account_id)?.name
            const rowErrors = errors[index]
            const messages = rowErrors ? Array.from(new Set(Object.values(rowErrors).flat())) : []
            const Icon = isExpense ? TrendingDown : TrendingUp
            return (
              <li key={row.uid} className={cn(position > 0 && 'border-t border-border')}>
                <button
                  type="button"
                  onClick={() => onOpen(index)}
                  aria-label={`Modifier la ligne ${position + 1} : ${row.title || 'sans libellé'}`}
                  className={cn(
                    'flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-subtle',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--ring)]',
                    messages.length > 0 && 'bg-expense-soft/40',
                  )}
                >
                  <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', isExpense ? 'bg-expense-soft text-expense' : 'bg-income-soft text-income')}>
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-foreground">{row.title || 'Sans libellé'}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {[category, sourceName, shortDate(row.date)].filter(Boolean).join(' · ')}
                    </span>
                    {messages.length > 0 && (
                      <span className="block text-xs font-semibold text-[var(--destructive)]">{messages.join(' · ')}</span>
                    )}
                  </span>
                  <span className="shrink-0 text-[15px]">
                    {Number.isFinite(amount) && amount > 0 ? (
                      <Amount
                        value={isExpense ? -amount : amount}
                        currency={sourceCurrency({ account_id: row.account_id, caisse_id: row.caisse_id }, accounts, caisses, currency)}
                      />
                    ) : (
                      <span className="text-sm font-semibold text-[var(--destructive)]">Montant ?</span>
                    )}
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
