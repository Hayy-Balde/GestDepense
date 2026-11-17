import { useEffect, useMemo, useState } from 'react'
import { useProfileCurrency } from '@/hooks/useProfileCurrency'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import * as z from 'zod'
import { AlertCircle, Check, ChevronDown, Loader2 } from 'lucide-react'
import { expenseService, accountService, categoryService, api } from '../../services/api'
import { useToastStore } from '../../stores/toastStore'
import type { Account } from '../../types/account'
import type { Category, Caisse } from '../../types'
import type { PaymentMethod } from '../../types/expense'
import { PAYMENT_METHODS } from '../../lib/constants'
import { cn } from '../../lib/utils'
import {
  allowedPaymentMethods, decodeSource, preferredAccount, encodeSource, localISODate, parseAmount, sourceCurrency,
} from '../../lib/entryForm'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { Label } from '../ui/label'
import { Textarea } from '../ui/textarea'

/*
 * Formulaire de dépense simplifié : l'essentiel d'abord (montant, libellé,
 * catégorie, d'où part l'argent, date), le reste replié dans « Plus d'options ».
 */
const schema = z.object({
  amount: z.string().refine((v) => {
    const n = parseAmount(v)
    return Number.isFinite(n) && n > 0
  }, 'Indiquez un montant supérieur à 0.'),
  title: z.string().trim().min(1, 'Donnez un libellé à la dépense.').max(255, 'Libellé trop long.'),
  category_id: z.string().min(1, 'Choisissez une catégorie.'),
  source: z.string().min(1, 'Choisissez le compte ou la caisse qui paie.'),
  date: z.string().min(1, 'La date est requise.'),
  payment_method: z.string().optional(),
  status: z.enum(['completed', 'pending']),
  description: z.string().max(1000, 'Note trop longue.').optional(),
})

type FormValues = z.infer<typeof schema>

const STATUS_OPTIONS = [
  { value: 'completed', label: 'Payée' },
  { value: 'pending', label: 'À payer' },
] as const

interface ExpenseFormProps {
  onSuccess: () => void
  onCancel?: () => void
}

const fieldError = (message?: string) =>
  message ? <p role="alert" className="text-xs font-semibold text-[var(--destructive)]">{message}</p> : null

export default function ExpenseForm({ onSuccess, onCancel }: ExpenseFormProps) {
  const { currency: fallbackCurrency } = useProfileCurrency()
  const { success: toastSuccess, error: toastError } = useToastStore()

  const [accounts, setAccounts] = useState<Account[]>([])
  const [caisses, setCaisses] = useState<Caisse[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [loadingOptions, setLoadingOptions] = useState(true)
  const [errorOptions, setErrorOptions] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [showMore, setShowMore] = useState(false)

  const {
    register, handleSubmit, setValue, control,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      amount: '', title: '', category_id: '', source: '', date: localISODate(),
      payment_method: '', status: 'completed', description: '',
    },
  })

  const [sourceValue, date, status] = useWatch({ control, name: ['source', 'date', 'status'] })
  const source = decodeSource(sourceValue)
  const currency = sourceCurrency(source, accounts, caisses, fallbackCurrency)
  const methods = useMemo(() => allowedPaymentMethods(decodeSource(sourceValue), accounts), [sourceValue, accounts])

  // Le moyen de paiement suit la source : on retombe sur le premier autorisé.
  useEffect(() => {
    setValue('payment_method', methods[0] ?? 'other')
  }, [methods, setValue])

  useEffect(() => {
    Promise.all([accountService.getAll(), api.get('/caisses'), categoryService.getAll()])
      .then(([accountsRes, caissesRes, categoriesRes]) => {
        const unwrap = <T,>(payload: unknown): T[] =>
          Array.isArray(payload) ? payload as T[] : ((payload as { data?: T[] })?.data ?? [])
        const accs = unwrap<Account>(accountsRes.data).filter((a) => a.is_active !== false)
        const cats = unwrap<Category>(categoriesRes.data).filter((c) => c.type === 'expense')

        setAccounts(accs)
        setCaisses(unwrap<Caisse>(caissesRes.data).filter((c) => c.status !== 'closed'))
        setCategories(cats)
        const first = preferredAccount(accs, fallbackCurrency)
        if (first) setValue('source', encodeSource({ account_id: first.id, caisse_id: '' }))
      })
      .catch(() => setErrorOptions('Impossible de charger vos comptes et catégories.'))
      .finally(() => setLoadingOptions(false))
  }, [setValue, fallbackCurrency])

  const onSubmit = async (data: FormValues) => {
    setSubmitError(null)
    const src = decodeSource(data.source)
    try {
      const res = await expenseService.create({
        title: data.title.trim(),
        amount: parseAmount(data.amount),
        date: data.date,
        category_id: data.category_id,
        account_id: src.caisse_id ? null : src.account_id,
        caisse_id: src.caisse_id || null,
        currency_code: sourceCurrency(src, accounts, caisses, fallbackCurrency),
        payment_method: (data.payment_method || 'other') as PaymentMethod,
        status: data.status,
        description: data.description?.trim() || undefined,
      })
      toastSuccess((res.data as { message?: string })?.message || 'Dépense enregistrée.')
      onSuccess()
    } catch (error: unknown) {
      const msg = (error as { response?: { data?: { message?: string } } }).response?.data?.message
        || 'La dépense n’a pas pu être enregistrée.'
      setSubmitError(msg)
      toastError(msg)
    }
  }

  if (loadingOptions) {
    return (
      <div className="flex flex-col items-center justify-center py-12 gap-3" aria-live="polite">
        <Loader2 className="w-7 h-7 text-primary animate-spin" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">Chargement…</p>
      </div>
    )
  }

  if (errorOptions) {
    return (
      <div role="alert" className="p-4 rounded-xl bg-expense-soft text-expense flex items-start gap-3">
        <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
        <p className="text-sm font-semibold">{errorOptions}</p>
      </div>
    )
  }

  if (accounts.length === 0 && caisses.length === 0) {
    return (
      <div className="p-4 rounded-xl bg-saving-soft text-saving-strong text-sm font-semibold">
        Créez d’abord un compte (menu Comptes) pour pouvoir enregistrer une dépense.
      </div>
    )
  }

  const today = localISODate()
  const yesterday = localISODate(-1)
  const fmt = (n: number, cur: string) => `${Number(n).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} ${cur}`

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
      {submitError && (
        <div role="alert" className="p-3 rounded-xl bg-expense-soft text-expense flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-sm font-semibold">{submitError}</p>
        </div>
      )}

      {/* 1. Montant : la seule information qu'on a toujours en tête */}
      <div className="space-y-1.5">
        <Label htmlFor="expense-amount">Montant</Label>
        <div className={cn(
          'flex items-center rounded-2xl border bg-surface-subtle px-4 focus-within:ring-2 focus-within:ring-[var(--ring)]',
          errors.amount ? 'border-expense' : 'border-input',
        )}>
          <span className="text-2xl font-extrabold text-expense" aria-hidden="true">−</span>
          <input
            id="expense-amount"
            {...register('amount')}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            autoFocus
            placeholder="0"
            aria-invalid={errors.amount ? true : undefined}
            className="h-16 w-full min-w-0 bg-transparent px-2 text-[32px] outline-none focus-visible:outline-none font-extrabold tabular-nums text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
          />
          <span className="shrink-0 rounded-full bg-muted px-3 py-1 text-sm font-bold text-muted-foreground">{currency}</span>
        </div>
        {fieldError(errors.amount?.message)}
      </div>

      {/* 2. Libellé */}
      <div className="space-y-1.5">
        <Label htmlFor="expense-title">Libellé</Label>
        <Input
          id="expense-title"
          {...register('title')}
          placeholder="Courses, taxi, déjeuner…"
          autoComplete="off"
          aria-invalid={errors.title ? true : undefined}
        />
        {fieldError(errors.title?.message)}
      </div>

      {/* 3. Catégorie */}
      <div className="space-y-1.5">
        <Label htmlFor="expense-category">Catégorie</Label>
        <select
          id="expense-category"
          {...register('category_id')}
          aria-invalid={errors.category_id ? true : undefined}
          className={cn(
            'flex h-11 w-full cursor-pointer rounded-lg border bg-surface-subtle px-3 text-[15px] font-medium text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
            errors.category_id ? 'border-expense' : 'border-input',
          )}
        >
          <option value="" disabled>Choisir une catégorie…</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        {fieldError(errors.category_id?.message)}
      </div>

      {/* 4. Source et date */}
      <div className="grid gap-4">
        <div className="space-y-1.5">
          <Label htmlFor="expense-source">Payé depuis</Label>
          <select
            id="expense-source"
            {...register('source')}
            aria-invalid={errors.source ? true : undefined}
            className="flex h-11 w-full cursor-pointer rounded-lg border border-input bg-surface-subtle px-3 text-[15px] font-medium text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            {accounts.length > 0 && (
              <optgroup label="Comptes">
                {accounts.map((a) => (
                  <option key={a.id} value={`a:${a.id}`}>{a.name} · {fmt(a.balance, a.currency_code)}</option>
                ))}
              </optgroup>
            )}
            {caisses.length > 0 && (
              <optgroup label="Caisses (enveloppes)">
                {caisses.map((c) => (
                  <option key={c.id} value={`c:${c.id}`}>{c.name} · reste {fmt(c.remaining, c.currency_code || fallbackCurrency)}</option>
                ))}
              </optgroup>
            )}
          </select>
          {source.caisse_id && (
            <p className="text-xs text-muted-foreground">Débitée de la caisse, pas du compte.</p>
          )}
          {fieldError(errors.source?.message)}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="expense-date">Date</Label>
          <div className="flex gap-1.5">
            {[{ v: today, l: 'Aujourd’hui' }, { v: yesterday, l: 'Hier' }].map((d) => (
              <button
                key={d.l}
                type="button"
                aria-pressed={date === d.v}
                onClick={() => setValue('date', d.v, { shouldValidate: true })}
                className={cn(
                  'h-11 shrink-0 rounded-full px-3 text-sm font-semibold transition-colors',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
                  date === d.v ? 'bg-primary-soft text-primary-hover' : 'bg-muted text-muted-foreground hover:text-foreground',
                )}
              >
                {d.l}
              </button>
            ))}
            <Input id="expense-date" type="date" {...register('date')} className="w-auto min-w-0 flex-1 px-3 sm:max-w-48" aria-invalid={errors.date ? true : undefined} />
          </div>
          {fieldError(errors.date?.message)}
        </div>
      </div>

      {/* 5. Options rares, repliées */}
      <div className="rounded-2xl border border-border">
        <button
          type="button"
          onClick={() => setShowMore((v) => !v)}
          aria-expanded={showMore}
          aria-controls="expense-more"
          className="flex min-h-11 w-full items-center justify-between rounded-2xl px-4 text-sm font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          <span>Plus d’options <span className="font-normal">· paiement, statut, note</span></span>
          <ChevronDown className={cn('h-4 w-4 transition-transform', showMore && 'rotate-180')} aria-hidden="true" />
        </button>
        {showMore && (
          <div id="expense-more" className="grid gap-4 border-t border-border p-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="expense-method">Moyen de paiement</Label>
              <select
                id="expense-method"
                {...register('payment_method')}
                className="flex h-11 w-full cursor-pointer rounded-lg border border-input bg-surface-subtle px-3 text-[15px] font-medium text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              >
                {methods.map((m) => (
                  <option key={m} value={m}>{PAYMENT_METHODS.find((p) => p.value === m)?.label ?? m}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <span className="block text-sm font-semibold text-foreground" id="expense-status-label">Statut</span>
              <div role="radiogroup" aria-labelledby="expense-status-label" className="flex rounded-full bg-muted p-1">
                {STATUS_OPTIONS.map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    role="radio"
                    aria-checked={status === s.value}
                    onClick={() => setValue('status', s.value)}
                    className={cn(
                      'h-9 flex-1 rounded-full text-sm font-semibold transition-colors',
                      status === s.value ? 'bg-card text-foreground shadow-[var(--shadow-soft)]' : 'text-muted-foreground',
                    )}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="expense-note">Note</Label>
              <Textarea id="expense-note" {...register('description')} rows={2} placeholder="Facultatif" className="resize-none" />
              {fieldError(errors.description?.message)}
            </div>
          </div>
        )}
      </div>

      {/* Actions collantes : toujours visibles même si la fenêtre défile. */}
      <div className="sticky bottom-0 z-10 -mb-1 flex items-center justify-end gap-2 bg-card pb-1 pt-3">
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>Annuler</Button>
        )}
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting
            ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            : <Check className="w-4 h-4" aria-hidden="true" />}
          {isSubmitting ? 'Enregistrement…' : 'Ajouter la dépense'}
        </Button>
      </div>
    </form>
  )
}
