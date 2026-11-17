import { useEffect, useMemo, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { Trash2, Copy, TrendingDown, TrendingUp, SlidersHorizontal } from 'lucide-react'
import type { Account } from '@/types/account'
import type { Category, Caisse } from '@/types'
import type { PaymentMethod } from '@/types/expense'
import type { QuickEntryRow } from '@/types/quickEntry'
import { PAYMENT_METHODS } from '@/lib/constants'
import { allowedPaymentMethods, encodeSource, decodeSource, sourceCurrency } from '@/lib/entryForm'
import { cn } from '@/lib/utils'
import { FALLBACK_CURRENCY } from '@/lib/formatters'

/** Colonnes navigables au clavier, et champs d'erreur renvoyés par l'API. */
export type QuickEntryColumn =
  | 'title'
  | 'amount'
  | 'date'
  | 'source'
  | 'account_id'
  | 'category_id'
  | 'caisse_id'
  | 'payment_method'
  | 'description'

export type QuickEntryFieldErrors = Partial<Record<QuickEntryColumn, string[]>>

interface QuickEntryRowViewProps {
  row: QuickEntryRow
  index: number
  accounts: Account[]
  categories: Category[]
  caisses: Caisse[]
  /** Devise du profil, utilisée quand la source n'en précise pas. */
  currency?: string
  errors: QuickEntryFieldErrors
  onChange: (patch: Partial<QuickEntryRow>) => void
  onRemove: () => void
  onDuplicate: () => void
  onMoveDown: (column: QuickEntryColumn) => void
}

const field =
  'h-10 w-full rounded-lg border border-input bg-surface-subtle px-2.5 text-sm text-foreground ' +
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] placeholder:text-muted-foreground/70'
const invalid = 'border-expense'
const iconButton =
  'flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition-colors ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]'

/** Nombre de colonnes du tableau (pour la ligne de détail et la ligne d'erreurs). */
export const QUICK_ENTRY_COLUMNS = 8

export default function QuickEntryRowView({
  row, index, accounts, categories, caisses, currency = FALLBACK_CURRENCY, errors,
  onChange, onRemove, onDuplicate, onMoveDown,
}: QuickEntryRowViewProps) {
  const isExpense = row.type === 'expense'
  const rowLabel = `Ligne ${index + 1}`
  const [expanded, setExpanded] = useState(false)

  const source = useMemo(() => ({ account_id: row.account_id, caisse_id: row.caisse_id }), [row.account_id, row.caisse_id])
  const allowedMethods = useMemo(() => allowedPaymentMethods(source, accounts), [source, accounts])
  const rowCurrency = sourceCurrency(source, accounts, caisses, currency)

  // La source peut avoir changé sous une valeur devenue invalide : on retombe
  // sur le premier moyen autorisé plutôt que d'envoyer une valeur rejetée.
  useEffect(() => {
    if (row.payment_method && !allowedMethods.includes(row.payment_method)) {
      onChange({ payment_method: (allowedMethods[0] ?? 'other') as PaymentMethod })
    }
  }, [allowedMethods, row.payment_method, onChange])

  const handleKeyDown = (column: QuickEntryColumn) => (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Enter' && !event.metaKey && !event.ctrlKey) {
      event.preventDefault()
      onMoveDown(column)
    }
  }

  const sourceError = errors.source ?? errors.account_id ?? errors.caisse_id
  const messages = Array.from(new Set(Object.values(errors).flat().filter(Boolean)))
  const errorId = `qe-errors-${row.uid}`
  const describedBy = messages.length > 0 ? errorId : undefined
  const optionsCount = (row.description ? 1 : 0)

  return (
    <>
      {/* `data-row` sert à la navigation au clavier et au focus de la première ligne fautive. */}
      <tr
        data-row
        className={cn(
          'align-middle border-t border-border first:border-t-0',
          messages.length > 0 && 'bg-expense-soft/40',
        )}
      >
        <td className="py-2 pl-3 pr-1 text-xs font-bold tabular-nums text-muted-foreground">
          <span
            className={cn('mr-2 inline-block h-6 w-1 rounded-full align-middle', isExpense ? 'bg-expense' : 'bg-primary')}
            aria-hidden="true"
          />
          {index + 1}
        </td>

        <td className="py-2 pr-2">
          <div className="flex rounded-full bg-muted p-0.5" role="group" aria-label={`Type — ${rowLabel}`}>
            <button
              type="button"
              onClick={() => onChange({ type: 'expense', caisse_id: '' })}
              aria-pressed={isExpense}
              title="Dépense"
              aria-label={`Dépense — ${rowLabel}`}
              className={cn(
                'flex h-8 w-8 items-center justify-center rounded-full transition-colors',
                isExpense ? 'bg-expense text-[var(--destructive-foreground)]' : 'text-muted-foreground hover:text-expense',
              )}
            >
              <TrendingDown className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onChange({ type: 'income', caisse_id: '' })}
              aria-pressed={!isExpense}
              title="Revenu"
              aria-label={`Revenu — ${rowLabel}`}
              className={cn(
                'flex h-8 w-8 items-center justify-center rounded-full transition-colors',
                !isExpense ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-income',
              )}
            >
              <TrendingUp className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </td>

        <td className="py-2 pr-2">
          <input
            data-col="title"
            type="text"
            value={row.title}
            onChange={(e) => onChange({ title: e.target.value })}
            onKeyDown={handleKeyDown('title')}
            placeholder={isExpense ? 'Courses, taxi…' : 'Salaire, vente…'}
            aria-label={`Libellé — ${rowLabel}`}
            aria-invalid={errors.title ? true : undefined}
            aria-describedby={describedBy}
            className={cn(field, errors.title && invalid)}
          />
        </td>

        <td className="py-2 pr-2">
          <div className={cn('flex h-10 items-center rounded-lg border border-input bg-surface-subtle pl-2.5 focus-within:ring-2 focus-within:ring-[var(--ring)]', errors.amount && invalid)}>
            <span
              data-testid="amount-sign"
              className={cn('text-base font-extrabold', isExpense ? 'text-expense' : 'text-income')}
              aria-hidden="true"
            >
              {isExpense ? '−' : '+'}
            </span>
            <input
              data-col="amount"
              // `text` + `inputMode="decimal"` : en français la virgule est le
              // séparateur décimal, et `type="number"` la refuse.
              type="text"
              inputMode="decimal"
              value={row.amount}
              onChange={(e) => onChange({ amount: e.target.value })}
              onKeyDown={handleKeyDown('amount')}
              placeholder="0"
              aria-label={`Montant — ${rowLabel}`}
              aria-invalid={errors.amount ? true : undefined}
              aria-describedby={describedBy}
              className={cn(
                'h-full w-full min-w-0 bg-transparent px-1.5 text-right text-sm font-bold tabular-nums focus:outline-none',
                isExpense ? 'text-expense' : 'text-income',
              )}
            />
            <span className="pr-2.5 text-[11px] font-bold text-muted-foreground">{rowCurrency}</span>
          </div>
        </td>

        <td className="py-2 pr-2">
          <select
            data-col="category_id"
            value={row.category_id}
            onChange={(e) => onChange({ category_id: e.target.value })}
            onKeyDown={handleKeyDown('category_id')}
            aria-label={`Catégorie — ${rowLabel}`}
            aria-invalid={errors.category_id ? true : undefined}
            aria-describedby={describedBy}
            className={cn(field, 'cursor-pointer', errors.category_id && invalid)}
          >
            <option value="">Catégorie…</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>{category.name}</option>
            ))}
          </select>
        </td>

        <td className="py-2 pr-2">
          <select
            data-col="source"
            value={encodeSource(source)}
            onChange={(e) => onChange(decodeSource(e.target.value))}
            onKeyDown={handleKeyDown('source')}
            aria-label={`${isExpense ? 'Payé depuis' : 'Versé sur'} — ${rowLabel}`}
            aria-invalid={sourceError ? true : undefined}
            aria-describedby={describedBy}
            className={cn(field, 'cursor-pointer', sourceError && invalid)}
          >
            <option value="">{isExpense ? 'Payé depuis…' : 'Versé sur…'}</option>
            <optgroup label="Comptes">
              {accounts.map((account) => (
                <option key={account.id} value={`a:${account.id}`}>{account.name}</option>
              ))}
            </optgroup>
            {/* Une caisse ne reçoit pas de revenu : elle n'est proposée qu'aux dépenses. */}
            {isExpense && caisses.length > 0 && (
              <optgroup label="Caisses">
                {caisses.map((caisse) => (
                  <option key={caisse.id} value={`c:${caisse.id}`}>{caisse.name}</option>
                ))}
              </optgroup>
            )}
          </select>
        </td>

        <td className="py-2 pr-2">
          <input
            data-col="date"
            type="date"
            value={row.date}
            onChange={(e) => onChange({ date: e.target.value })}
            onKeyDown={handleKeyDown('date')}
            aria-label={`Date — ${rowLabel}`}
            aria-invalid={errors.date ? true : undefined}
            className={cn(field, 'px-2', errors.date && invalid)}
          />
        </td>

        <td className="py-2 pr-3">
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
              title="Paiement et note"
              aria-label={`Paiement et note — ${rowLabel}`}
              className={cn(iconButton, 'relative hover:bg-muted hover:text-foreground', expanded && 'bg-muted text-foreground')}
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              {optionsCount > 0 && <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={onDuplicate}
              title="Dupliquer la ligne"
              aria-label={`Dupliquer — ${rowLabel}`}
              className={cn(iconButton, 'hover:bg-muted hover:text-foreground')}
            >
              <Copy className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onRemove}
              title="Supprimer la ligne"
              aria-label={`Supprimer — ${rowLabel}`}
              className={cn(iconButton, 'hover:bg-expense-soft hover:text-expense')}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </td>
      </tr>

      {expanded && (
        <tr className="bg-surface-subtle">
          <td />
          <td colSpan={QUICK_ENTRY_COLUMNS - 1} className="py-3 pr-3">
            <div className="grid gap-3 sm:grid-cols-[220px_minmax(0,1fr)]">
              <label className="space-y-1">
                <span className="block text-xs font-semibold text-muted-foreground">Moyen de paiement</span>
                <select
                  data-col="payment_method"
                  value={row.payment_method}
                  onChange={(e) => onChange({ payment_method: e.target.value as PaymentMethod })}
                  aria-label={`Moyen de paiement — ${rowLabel}`}
                  className={cn(field, 'cursor-pointer bg-card', errors.payment_method && invalid)}
                >
                  {allowedMethods.map((method) => (
                    <option key={method} value={method}>
                      {PAYMENT_METHODS.find((m) => m.value === method)?.label ?? method}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="block text-xs font-semibold text-muted-foreground">Note</span>
                <input
                  data-col="description"
                  type="text"
                  value={row.description}
                  onChange={(e) => onChange({ description: e.target.value })}
                  maxLength={1000}
                  placeholder="Facultatif"
                  aria-label={`Note — ${rowLabel}`}
                  className={cn(field, 'bg-card')}
                />
              </label>
            </div>
          </td>
        </tr>
      )}

      {messages.length > 0 && (
        <tr>
          <td />
          <td colSpan={QUICK_ENTRY_COLUMNS - 1} className="pb-2 pr-3">
            <p id={errorId} role="alert" className="text-xs font-semibold text-[var(--destructive)]">
              {messages.join(' · ')}
            </p>
          </td>
        </tr>
      )}
    </>
  )
}
