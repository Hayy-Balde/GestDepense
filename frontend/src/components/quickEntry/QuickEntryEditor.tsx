import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Plus, Trash2, TrendingDown, TrendingUp } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { Account } from '@/types/account'
import type { Category, Caisse } from '@/types'
import type { PaymentMethod } from '@/types/expense'
import type { QuickEntryRow, QuickEntryType } from '@/types/quickEntry'
import { PAYMENT_METHODS } from '@/lib/constants'
import { allowedPaymentMethods, preferredAccount, decodeSource, encodeSource, localISODate, sourceCurrency } from '@/lib/entryForm'
import { patchRow, validateRow } from '@/lib/quickEntryRules'
import { cn } from '@/lib/utils'
import type { QuickEntryFieldErrors } from './QuickEntryRow'

interface QuickEntryEditorProps {
  mode: 'add' | 'edit'
  /** Ligne de départ ; le composant est remonté (prop `key`) pour chaque ouverture. */
  initial: QuickEntryRow
  /** Numéro affiché en mode édition. */
  position?: number
  /** Erreurs déjà connues (renvoyées par l'API) pour une ligne existante. */
  initialErrors?: QuickEntryFieldErrors
  accounts: Account[]
  caisses: Caisse[]
  expenseCategories: Category[]
  incomeCategories: Category[]
  currency: string
  onSave: (row: QuickEntryRow, addAnother: boolean) => void
  onDelete?: () => void
  onClose: () => void
}

const selectClass =
  'flex h-11 w-full cursor-pointer rounded-lg border bg-surface-subtle px-3 text-[15px] font-medium text-foreground ' +
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]'

/**
 * Fenêtre d'ajout / de modification d'une écriture de saisie rapide (mobile).
 * La ligne n'est ajoutée à la liste qu'une fois valide.
 */
export default function QuickEntryEditor({
  mode, initial, position, initialErrors, accounts, caisses, expenseCategories, incomeCategories,
  currency, onSave, onDelete, onClose,
}: QuickEntryEditorProps) {
  const [draft, setDraft] = useState<QuickEntryRow>(initial)
  const [errors, setErrors] = useState<QuickEntryFieldErrors>(initialErrors ?? {})

  const isExpense = draft.type === 'expense'
  const categories = isExpense ? expenseCategories : incomeCategories
  const source = { account_id: draft.account_id, caisse_id: draft.caisse_id }
  const methods = useMemo(
    () => allowedPaymentMethods({ account_id: draft.account_id, caisse_id: draft.caisse_id }, accounts),
    [draft.account_id, draft.caisse_id, accounts],
  )
  const rowCurrency = sourceCurrency(source, accounts, caisses, currency)

  const firstCategoryOf = (type: QuickEntryType) =>
    (type === 'expense' ? expenseCategories : incomeCategories)[0]?.id ?? ''

  const change = (patch: Partial<QuickEntryRow>) => {
    setDraft((d) => patchRow(d, patch, { accounts, firstCategoryOf, defaultAccountId: preferredAccount(accounts, currency)?.id }))
    // Une erreur disparaît dès que son champ est modifié.
    const keys = Object.keys(patch).map((k) => (k === 'account_id' || k === 'caisse_id' ? 'source' : k))
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !keys.includes(k))))
  }

  const submit = (addAnother: boolean) => (event?: FormEvent) => {
    event?.preventDefault()
    const found = validateRow(draft)
    if (Object.keys(found).length > 0) {
      setErrors(found)
      return
    }
    onSave(draft, addAnother)
  }

  const err = (key: keyof QuickEntryFieldErrors) =>
    errors[key]?.[0] ? <p role="alert" className="text-xs font-semibold text-[var(--destructive)]">{errors[key]?.[0]}</p> : null
  const sourceError = errors.source ?? errors.account_id ?? errors.caisse_id
  const today = localISODate()
  const yesterday = localISODate(-1)

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{mode === 'add' ? 'Nouvelle écriture' : `Modifier la ligne ${position ?? ''}`.trim()}</DialogTitle>
          <DialogDescription>
            {mode === 'add' ? 'Elle s’ajoute à la liste ; rien n’est enregistré avant « Enregistrer ».' : 'Les changements s’appliquent à la liste.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit(false)} className="space-y-4" noValidate>
          {/* Type */}
          <div role="radiogroup" aria-label="Type d’écriture" className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1">
            {(['expense', 'income'] as const).map((t) => {
              const active = draft.type === t
              const Icon = t === 'expense' ? TrendingDown : TrendingUp
              return (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => change({ type: t, caisse_id: '' })}
                  className={cn(
                    'flex h-10 items-center justify-center gap-2 rounded-full text-sm font-bold transition-colors',
                    active
                      ? t === 'expense' ? 'bg-expense text-[var(--destructive-foreground)]' : 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground',
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {t === 'expense' ? 'Dépense' : 'Revenu'}
                </button>
              )
            })}
          </div>

          {/* Montant */}
          <div className="space-y-1.5">
            <Label htmlFor="qe-amount">Montant</Label>
            <div className={cn(
              'flex items-center rounded-2xl border bg-surface-subtle px-4 focus-within:ring-2 focus-within:ring-[var(--ring)]',
              errors.amount ? 'border-expense' : 'border-input',
            )}>
              <span className={cn('text-2xl font-extrabold', isExpense ? 'text-expense' : 'text-income')} aria-hidden="true">
                {isExpense ? '−' : '+'}
              </span>
              <input
                id="qe-amount"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                autoFocus={mode === 'add'}
                value={draft.amount}
                onChange={(e) => change({ amount: e.target.value })}
                placeholder="0"
                aria-invalid={errors.amount ? true : undefined}
                className="h-14 w-full min-w-0 bg-transparent px-2 text-[28px] font-extrabold tabular-nums text-foreground outline-none placeholder:text-muted-foreground/60 focus-visible:outline-none"
              />
              <span className="shrink-0 rounded-full bg-muted px-3 py-1 text-sm font-bold text-muted-foreground">{rowCurrency}</span>
            </div>
            {err('amount')}
          </div>

          {/* Libellé */}
          <div className="space-y-1.5">
            <Label htmlFor="qe-title">Libellé</Label>
            <Input
              id="qe-title"
              value={draft.title}
              onChange={(e) => change({ title: e.target.value })}
              placeholder={isExpense ? 'Courses, taxi…' : 'Salaire, vente…'}
              autoComplete="off"
              aria-invalid={errors.title ? true : undefined}
            />
            {err('title')}
          </div>

          {/* Catégorie */}
          <div className="space-y-1.5">
            <Label htmlFor="qe-category">Catégorie</Label>
            <select
              id="qe-category"
              value={draft.category_id}
              onChange={(e) => change({ category_id: e.target.value })}
              aria-invalid={errors.category_id ? true : undefined}
              className={cn(selectClass, errors.category_id ? 'border-expense' : 'border-input')}
            >
              <option value="" disabled>Choisir une catégorie…</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {err('category_id')}
          </div>

          {/* Source */}
          <div className="space-y-1.5">
            <Label htmlFor="qe-source">{isExpense ? 'Payé depuis' : 'Versé sur'}</Label>
            <select
              id="qe-source"
              value={encodeSource(source)}
              onChange={(e) => change(decodeSource(e.target.value))}
              aria-invalid={sourceError ? true : undefined}
              className={cn(selectClass, sourceError ? 'border-expense' : 'border-input')}
            >
              <option value="" disabled>{isExpense ? 'Choisir un compte ou une caisse…' : 'Choisir un compte…'}</option>
              <optgroup label="Comptes">
                {accounts.map((a) => <option key={a.id} value={`a:${a.id}`}>{a.name}</option>)}
              </optgroup>
              {isExpense && caisses.length > 0 && (
                <optgroup label="Caisses">
                  {caisses.map((c) => <option key={c.id} value={`c:${c.id}`}>{c.name}</option>)}
                </optgroup>
              )}
            </select>
            {sourceError?.[0] && <p role="alert" className="text-xs font-semibold text-[var(--destructive)]">{sourceError[0]}</p>}
          </div>

          {/* Date */}
          <div className="space-y-1.5">
            <Label htmlFor="qe-date">Date</Label>
            <div className="flex gap-1.5">
              {[{ v: today, l: 'Aujourd’hui' }, { v: yesterday, l: 'Hier' }].map((d) => (
                <button
                  key={d.l}
                  type="button"
                  aria-pressed={draft.date === d.v}
                  onClick={() => change({ date: d.v })}
                  className={cn(
                    'h-11 shrink-0 rounded-full px-3 text-sm font-semibold transition-colors',
                    draft.date === d.v ? 'bg-primary-soft text-primary-hover' : 'bg-muted text-muted-foreground',
                  )}
                >
                  {d.l}
                </button>
              ))}
              <Input id="qe-date" type="date" value={draft.date} onChange={(e) => change({ date: e.target.value })} className="min-w-0 flex-1 px-2" />
            </div>
            {err('date')}
          </div>

          {/* Paiement et note */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="qe-method">Paiement</Label>
              <select
                id="qe-method"
                value={draft.payment_method}
                onChange={(e) => change({ payment_method: e.target.value as PaymentMethod })}
                className={cn(selectClass, 'border-input')}
              >
                {methods.map((m) => <option key={m} value={m}>{PAYMENT_METHODS.find((p) => p.value === m)?.label ?? m}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="qe-note">Note</Label>
              <Input id="qe-note" value={draft.description} onChange={(e) => change({ description: e.target.value })} placeholder="Facultatif" maxLength={1000} />
            </div>
          </div>

          <div className="sticky bottom-0 z-10 -mb-1 flex flex-wrap items-center gap-2 bg-card pb-1 pt-3">
            {mode === 'edit' && onDelete && (
              <Button type="button" variant="ghost" onClick={onDelete} className="text-expense hover:bg-expense-soft">
                <Trash2 className="h-4 w-4" aria-hidden="true" /> Supprimer
              </Button>
            )}
            <div className="ml-auto flex gap-2">
              {mode === 'add' && (
                <Button type="button" variant="secondary" onClick={submit(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" /> Ajouter et continuer
                </Button>
              )}
              <Button type="submit">{mode === 'add' ? 'Ajouter' : 'Valider'}</Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
