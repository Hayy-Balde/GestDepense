import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useProfileCurrency } from '@/hooks/useProfileCurrency'
import type { KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Trash2, Loader2, AlertCircle, ListPlus, Save, TrendingDown, TrendingUp, Keyboard } from 'lucide-react'
import QuickEntryRowView, {
  QUICK_ENTRY_COLUMNS,
  type QuickEntryColumn,
  type QuickEntryFieldErrors,
} from '@/components/quickEntry/QuickEntryRow'
import QuickEntryEditor from '@/components/quickEntry/QuickEntryEditor'
import QuickEntryMobileList from '@/components/quickEntry/QuickEntryMobileList'
import { Amount } from '@/components/ui/amount'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { accountService, categoryService, api, quickEntryService } from '@/services/api'
import { useToastStore, getApiErrorMessage } from '@/stores/toastStore'
import type { Account } from '@/types/account'
import type { Category, Caisse } from '@/types'
import type { QuickEntryErrors, QuickEntryPayload, QuickEntryRow, QuickEntryType } from '@/types/quickEntry'
import { localISODate, parseAmount, preferredAccount, sourceCurrency } from '@/lib/entryForm'
import { defaultPaymentMethod, isBlankRow, patchRow, validateRow } from '@/lib/quickEntryRules'
import { cn } from '@/lib/utils'

/** Limite alignée sur `QuickEntryController::MAX_ENTRIES`. */
const MAX_ROWS = 200

let uidCounter = 0
const nextUid = () => `qe-${++uidCounter}`

/**
 * Regroupe les erreurs `entries.<index>.<champ>` renvoyées par l'API.
 * `rowIndexOf` traduit l'index envoyé en index de ligne affichée, les lignes
 * vierges n'étant pas envoyées.
 */
function regroupApiErrors(apiErrors: QuickEntryErrors, rowIndexOf: number[]): Record<number, QuickEntryFieldErrors> {
  const mapped: Record<number, QuickEntryFieldErrors> = {}
  Object.entries(apiErrors).forEach(([key, messages]) => {
    const match = /^entries\.(\d+)\.(\w+)$/.exec(key)
    if (!match) return
    const line = rowIndexOf[Number(match[1])] ?? Number(match[1])
    const fieldName = match[2] as QuickEntryColumn
    mapped[line] = { ...(mapped[line] ?? {}), [fieldName]: messages }
  })
  return mapped
}

const HEADERS = ['#', 'Type', 'Libellé', 'Montant', 'Catégorie', 'Payé depuis / versé sur', 'Date', '']

export default function QuickEntryPage() {
  const { currency } = useProfileCurrency()
  const { success, error: toastError } = useToastStore()

  const [accounts, setAccounts] = useState<Account[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [caisses, setCaisses] = useState<Caisse[]>([])
  const [loadingOptions, setLoadingOptions] = useState(true)
  const [optionsError, setOptionsError] = useState<string | null>(null)

  const [rows, setRows] = useState<QuickEntryRow[]>([])
  const [rowErrors, setRowErrors] = useState<Record<number, QuickEntryFieldErrors>>({})
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Mobile : liste + fenêtre d'édition. Bureau : tableau façon tableur.
  const isMobile = useMediaQuery('(max-width: 767px)')
  const [editor, setEditor] = useState<{ key: number; mode: 'add' | 'edit'; index?: number; row: QuickEntryRow } | null>(null)

  const tableRef = useRef<HTMLDivElement>(null)
  // Colonne à focaliser sur la dernière ligne au prochain rendu (après un ajout).
  const pendingFocus = useRef<QuickEntryColumn | null>(null)

  const expenseCategories = useMemo(() => categories.filter((c) => c.type === 'expense'), [categories])
  const incomeCategories = useMemo(() => categories.filter((c) => c.type === 'income'), [categories])

  const firstCategoryOf = useCallback(
    (type: QuickEntryType): string => (type === 'expense' ? expenseCategories : incomeCategories)[0]?.id ?? '',
    [expenseCategories, incomeCategories],
  )

  /**
   * Nouvelle ligne. Elle hérite de la dernière ligne du même type : compte,
   * catégorie, date et moyen de paiement. En saisie répétitive, seuls le
   * libellé et le montant changent.
   */
  const buildRow = useCallback(
    (type: QuickEntryType, from?: QuickEntryRow, accs: Account[] = accounts): QuickEntryRow => {
      const accountId = from?.account_id || preferredAccount(accs, currency)?.id || ''
      const caisseId = type === 'expense' ? from?.caisse_id ?? '' : ''
      return {
        uid: nextUid(),
        type,
        title: '',
        amount: '',
        date: from?.date || localISODate(),
        account_id: caisseId ? '' : accountId,
        category_id: from?.category_id ?? '',
        caisse_id: caisseId,
        payment_method: from?.payment_method || defaultPaymentMethod(accountId, caisseId, accs),
        status: from?.status ?? 'completed',
        description: '',
      }
    },
    [accounts, currency],
  )

  useEffect(() => {
    Promise.all([accountService.getAll(), categoryService.getAll(), api.get('/caisses')])
      .then(([accountsRes, categoriesRes, caissesRes]) => {
        const unwrap = (payload: unknown): unknown[] =>
          Array.isArray(payload) ? payload : ((payload as { data?: unknown[] })?.data ?? [])
        const accs = (unwrap(accountsRes.data) as Account[]).filter((a) => a.is_active !== false)
        const cats = unwrap(categoriesRes.data) as Category[]

        setAccounts(accs)
        setCategories(cats)
        setCaisses((unwrap(caissesRes.data) as Caisse[]).filter((c) => c.status !== 'closed'))

        // Première ligne amorcée ici (et non dans un effet) : le tableau reste
        // vide après un « Tout effacer » volontaire.
        if (accs[0]) {
          setRows([{ ...buildRow('expense', undefined, accs), category_id: cats.find((c) => c.type === 'expense')?.id ?? '' }])
        }
      })
      .catch(() => setOptionsError('Impossible de charger vos comptes, catégories et caisses.'))
      .finally(() => setLoadingOptions(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chargement initial unique
  }, [])

  // Place le curseur sur la ligne qui vient d'être ajoutée.
  useEffect(() => {
    const column = pendingFocus.current
    if (!column) return
    pendingFocus.current = null
    const lines = tableRef.current?.querySelectorAll<HTMLTableRowElement>('tr[data-row]')
    lines?.[lines.length - 1]?.querySelector<HTMLElement>(`[data-col="${column}"]`)?.focus()
  }, [rows])

  const appendRow = useCallback(
    (type: QuickEntryType, focusColumn: QuickEntryColumn = 'title', after?: number) => {
      if (rows.length >= MAX_ROWS) {
        toastError(`Limite de ${MAX_ROWS} lignes atteinte.`)
        return
      }
      const reference = after !== undefined ? rows[after] : [...rows].reverse().find((r) => r.type === type)
      const row = buildRow(type, reference?.type === type ? reference : undefined)
      if (!row.category_id) row.category_id = firstCategoryOf(type)

      const at = after !== undefined ? after + 1 : rows.length
      setRows((current) => [...current.slice(0, at), row, ...current.slice(at)])
      setRowErrors({})
      if (at === rows.length) pendingFocus.current = focusColumn
    },
    [rows, buildRow, firstCategoryOf, toastError],
  )

  const updateRow = useCallback(
    (index: number, patch: Partial<QuickEntryRow>) => {
      setRows((current) => current.map((row, i) => (i === index ? patchRow(row, patch, { accounts, firstCategoryOf, defaultAccountId: preferredAccount(accounts, currency)?.id }) : row)))
      // L'erreur d'une ligne disparaît dès qu'on la corrige.
      setRowErrors((current) => {
        if (!current[index]) return current
        const copy = { ...current }
        delete copy[index]
        return copy
      })
    },
    [firstCategoryOf, accounts, currency],
  )

  const removeRow = useCallback((index: number) => {
    // Supprimer la dernière ligne la remplace par une ligne vierge, prête à saisir.
    setRows((current) =>
      current.length === 1
        ? [{ ...buildRow('expense'), category_id: firstCategoryOf('expense') }]
        : current.filter((_, i) => i !== index),
    )
    setRowErrors({})
  }, [buildRow, firstCategoryOf])

  /** Mobile : ouvre la fenêtre sur une nouvelle écriture, pré-remplie comme la dernière du même type. */
  const openAdd = useCallback(
    (type: QuickEntryType, from?: QuickEntryRow) => {
      if (rows.filter((r) => !isBlankRow(r)).length >= MAX_ROWS) {
        toastError(`Limite de ${MAX_ROWS} lignes atteinte.`)
        return
      }
      const reference = from ?? [...rows].reverse().find((r) => r.type === type && !isBlankRow(r))
      const row = buildRow(type, reference)
      if (!row.category_id) row.category_id = firstCategoryOf(type)
      setEditor({ key: Date.now(), mode: 'add', row })
    },
    [rows, buildRow, firstCategoryOf, toastError],
  )

  const saveFromEditor = useCallback(
    (row: QuickEntryRow, addAnother: boolean) => {
      if (!editor) return
      if (editor.mode === 'edit' && editor.index !== undefined) {
        const at = editor.index
        setRows((current) => current.map((r, i) => (i === at ? row : r)))
        setRowErrors((current) => Object.fromEntries(Object.entries(current).filter(([k]) => Number(k) !== at)))
      } else {
        // Les lignes vierges d'amorce n'ont pas de sens dans la liste mobile.
        setRows((current) => [...current.filter((r) => !isBlankRow(r)), row])
        setRowErrors({})
      }
      setSubmitError(null)
      if (addAnother) openAdd(row.type, row)
      else setEditor(null)
    },
    [editor, openAdd],
  )

  const clearAll = useCallback(() => {
    setRows([])
    setRowErrors({})
    setSubmitError(null)
  }, [])

  /**
   * `Entrée` descend d'une ligne sur la même colonne, comme un tableur ; sur
   * la dernière ligne, elle en crée une nouvelle du même type.
   */
  const moveDown = useCallback(
    (column: QuickEntryColumn) => {
      const lines = tableRef.current?.querySelectorAll('tr[data-row]')
      if (!lines) return
      const current = Array.from(lines).findIndex((line) => line.contains(document.activeElement))
      const next = lines[current + 1]
      if (next) {
        next.querySelector<HTMLElement>(`[data-col="${column}"]`)?.focus()
      } else if (rows[current]) {
        appendRow(rows[current].type, column === 'amount' ? 'title' : column)
      }
    },
    [rows, appendRow],
  )

  /** Validation locale ; l'API revalide, mais on évite un aller-retour pour une faute de frappe. */
  const validate = useCallback(() => {
    const errors: Record<number, QuickEntryFieldErrors> = {}
    const payloads: QuickEntryPayload[] = []
    const rowIndexOf: number[] = []

    rows.forEach((row, index) => {
      if (isBlankRow(row)) return
      const line = validateRow(row)
      const amount = parseAmount(row.amount)

      if (Object.keys(line).length > 0) {
        errors[index] = line
        return
      }
      rowIndexOf.push(index)
      payloads.push({
        type: row.type,
        title: row.title.trim(),
        amount,
        date: row.date,
        account_id: row.caisse_id ? null : row.account_id,
        category_id: row.category_id,
        caisse_id: row.caisse_id || null,
        payment_method: row.payment_method || null,
        status: row.status,
        description: row.description.trim(),
      })
    })
    return { payloads, errors, rowIndexOf }
  }, [rows])

  const onSubmit = async () => {
    if (isSubmitting || rows.length === 0) return
    setSubmitError(null)
    const { payloads, errors, rowIndexOf } = validate()

    if (payloads.length === 0 && Object.keys(errors).length === 0) {
      setSubmitError('Rien à enregistrer : saisissez au moins un libellé et un montant.')
      tableRef.current?.querySelector<HTMLElement>('input[data-col="title"]')?.focus()
      return
    }

    if (Object.keys(errors).length > 0) {
      setRowErrors(errors)
      const count = Object.keys(errors).length
      setSubmitError(`${count} ligne${count > 1 ? 's' : ''} à compléter avant d’enregistrer.`)
      const firstBad = Math.min(...Object.keys(errors).map(Number))
      const lines = tableRef.current?.querySelectorAll<HTMLTableRowElement>('tr[data-row]')
      lines?.[firstBad]?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
      return
    }

    setRowErrors({})
    setIsSubmitting(true)
    try {
      const response = await quickEntryService.create(payloads)
      const created = (response.data as { created?: { total: number } }).created
      success((response.data as { message?: string })?.message ?? `${created?.total ?? payloads.length} écriture(s) enregistrée(s).`)
      // On repart d'une ligne neuve, prête à saisir.
      setRows([{ ...buildRow('expense'), category_id: firstCategoryOf('expense') }])
      pendingFocus.current = 'title'
    } catch (err: unknown) {
      // Rien n'a été écrit (envoi atomique) : on affiche les erreurs sur les lignes.
      const apiErrors = (err as { response?: { data?: { errors?: QuickEntryErrors } } }).response?.data?.errors
      if (apiErrors && typeof apiErrors === 'object') {
        setRowErrors(regroupApiErrors(apiErrors, rowIndexOf))
        setSubmitError('Rien n’a été enregistré : certaines lignes sont refusées.')
      } else {
        setSubmitError(getApiErrorMessage(err, 'Erreur lors de l’enregistrement.'))
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  /** Totaux par devise : additionner des euros et des francs guinéens n'aurait pas de sens. */
  const totals = useMemo(() => {
    const byCurrency = new Map<string, { expenses: number; incomes: number }>()
    rows.forEach((row) => {
      const amount = parseAmount(row.amount)
      if (!Number.isFinite(amount) || amount <= 0) return
      const cur = sourceCurrency({ account_id: row.account_id, caisse_id: row.caisse_id }, accounts, caisses, currency)
      const entry = byCurrency.get(cur) ?? { expenses: 0, incomes: 0 }
      if (row.type === 'expense') entry.expenses += amount
      else entry.incomes += amount
      byCurrency.set(cur, entry)
    })
    return { byCurrency: Array.from(byCurrency.entries()) }
  }, [rows, accounts, caisses, currency])

  const filledRows = rows.filter((r) => !isBlankRow(r))
  const expenseCount = filledRows.filter((r) => r.type === 'expense').length
  const incomeCount = filledRows.length - expenseCount
  const blankCount = rows.length - filledRows.length
  const errorCount = Object.keys(rowErrors).length

  // Ctrl / ⌘ + Entrée enregistre depuis n'importe quel champ.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      void onSubmit()
    }
  }

  if (loadingOptions) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-3" aria-live="polite">
        <Loader2 className="w-8 h-8 text-primary animate-spin" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">Chargement…</p>
      </div>
    )
  }

  if (optionsError) {
    return (
      <div role="alert" className="p-4 rounded-xl bg-expense-soft text-expense flex items-start gap-3">
        <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
        <p className="text-sm font-semibold">{optionsError}</p>
      </div>
    )
  }

  const addButton = (type: QuickEntryType) => (
    <button
      type="button"
      onClick={() => appendRow(type)}
      className={cn(
        'inline-flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
        type === 'expense'
          ? 'border-[var(--destructive-border)] text-expense hover:bg-expense-soft'
          : 'border-income/40 text-income hover:bg-income-soft',
      )}
    >
      <Plus className="h-4 w-4" aria-hidden="true" />
      {type === 'expense' ? <TrendingDown className="h-4 w-4" aria-hidden="true" /> : <TrendingUp className="h-4 w-4" aria-hidden="true" />}
      {type === 'expense' ? 'Dépense' : 'Revenu'}
    </button>
  )

  return (
    <div className="space-y-5 animate-in fade-in duration-300" onKeyDown={onKeyDown}>
      <header className="flex flex-col gap-1">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-soft text-primary-hover">
            <ListPlus className="h-5 w-5" aria-hidden="true" />
          </span>
          <h1 className="text-[26px] font-extrabold tracking-tight text-foreground sm:text-[30px]">Saisie rapide</h1>
        </div>
        <p className="text-sm text-muted-foreground">
          Plusieurs dépenses et revenus d’un coup, comme dans un tableur. Rien n’est enregistré tant
          qu’une ligne est incomplète.
        </p>
      </header>

      {isMobile ? (
        <QuickEntryMobileList
          rows={rows}
          errors={rowErrors}
          accounts={accounts}
          caisses={caisses}
          categories={categories}
          currency={currency}
          onAdd={(type) => openAdd(type)}
          onOpen={(index) => {
            const row = rows[index]
            if (row) setEditor({ key: Date.now(), mode: 'edit', index, row })
          }}
        />
      ) : (
      <section className="rounded-[var(--radius-2xl)] bg-card dark:shadow-card">
        <div ref={tableRef} className="overflow-x-auto">
          <table className="w-full min-w-[1080px] text-sm" aria-label="Lignes de saisie rapide">
            <colgroup>
              {/* Le libellé prend toute la place restante ; les autres colonnes sont au plus juste. */}
              <col className="w-[44px]" />
              <col className="w-[80px]" />
              <col />
              <col className="w-[150px]" />
              <col className="w-[160px]" />
              <col className="w-[176px]" />
              <col className="w-[142px]" />
              <col className="w-[120px]" />
            </colgroup>
            <thead>
              <tr className="border-b border-border">
                {HEADERS.map((label, i) => (
                  <th
                    key={label || `col-${i}`}
                    scope="col"
                    className={cn('px-0 pb-2 pt-4 pr-2 text-left text-xs font-bold text-muted-foreground whitespace-nowrap', i === 0 && 'pl-3')}
                  >
                    {label === '#' ? <span className="sr-only">Numéro de ligne</span> : label}
                    {label === '#' && <span aria-hidden="true">#</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <QuickEntryRowView
                  key={row.uid}
                  row={row}
                  index={index}
                  accounts={accounts}
                  categories={row.type === 'expense' ? expenseCategories : incomeCategories}
                  caisses={caisses}
                  currency={currency}
                  errors={rowErrors[index] ?? {}}
                  onChange={(patch) => updateRow(index, patch)}
                  onRemove={() => removeRow(index)}
                  onDuplicate={() => appendRow(row.type, 'title', index)}
                  onMoveDown={moveDown}
                />
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={QUICK_ENTRY_COLUMNS} className="px-4 py-10 text-center text-sm text-muted-foreground">
                    Aucune ligne. Ajoutez une dépense ou un revenu pour commencer.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-border px-3 py-3">
          {addButton('expense')}
          {addButton('income')}
          <span className="ml-auto hidden items-center gap-1.5 text-xs text-muted-foreground md:flex">
            <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
            <kbd className="rounded border border-border px-1">Entrée</kbd> ligne suivante ·
            <kbd className="rounded border border-border px-1">Ctrl</kbd>+<kbd className="rounded border border-border px-1">Entrée</kbd> enregistrer
          </span>
        </div>
      </section>
      )}

      {/* Barre récapitulative : toujours visible pendant la saisie */}
      <div className="sticky bottom-24 z-20 lg:bottom-6">
        <div className="flex flex-col gap-3 rounded-[var(--radius-2xl)] border border-border bg-card p-4 shadow-[0_12px_32px_rgb(0_0_0/0.12)] md:flex-row md:items-center">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-foreground">
              {filledRows.length} ligne{filledRows.length > 1 ? 's' : ''} à enregistrer
              <span className="font-semibold text-muted-foreground">
                {' '}· {expenseCount} dépense{expenseCount > 1 ? 's' : ''} · {incomeCount} revenu{incomeCount > 1 ? 's' : ''}
              </span>
            </p>
            {submitError ? (
              <p role="alert" className="text-xs font-semibold text-[var(--destructive)]">
                {submitError}{errorCount > 0 && ' Les champs concernés sont entourés.'}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                {isMobile
                  ? 'Touchez une ligne pour la modifier.'
                  : blankCount > 0
                  ? `${blankCount} ligne${blankCount > 1 ? 's' : ''} vide${blankCount > 1 ? 's' : ''}, ignorée${blankCount > 1 ? 's' : ''} à l’enregistrement.`
                  : 'Ctrl + Entrée pour enregistrer.'}
              </p>
            )}
          </div>

          <dl className="flex flex-wrap gap-x-6 gap-y-1">
            {totals.byCurrency.length === 0 && <div className="text-sm text-muted-foreground">Aucun montant saisi</div>}
            {totals.byCurrency.map(([cur, t]) => (
              <div key={cur} className="flex items-baseline gap-4">
                <div>
                  <dt className="text-xs font-semibold text-muted-foreground">Dépenses</dt>
                  <dd className="text-[15px]"><Amount value={-t.expenses} currency={cur} kind="expense" /></dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-muted-foreground">Revenus</dt>
                  <dd className="text-[15px]"><Amount value={t.incomes} currency={cur} kind="income" /></dd>
                </div>
                <div>
                  <dt className="text-xs font-semibold text-muted-foreground">Solde</dt>
                  <dd className="text-[15px]"><Amount value={t.incomes - t.expenses} currency={cur} /></dd>
                </div>
              </div>
            ))}
          </dl>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={clearAll}
              disabled={rows.length === 0 || isSubmitting}
              className="inline-flex h-11 items-center gap-1.5 rounded-full px-4 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Tout effacer
            </button>
            <button
              type="button"
              onClick={() => void onSubmit()}
              disabled={isSubmitting || filledRows.length === 0}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-[15px] font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2"
            >
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
              {isSubmitting ? 'Enregistrement…' : `Enregistrer ${filledRows.length > 0 ? filledRows.length : ''}`.trim()}
            </button>
          </div>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        Une nouvelle ligne reprend la catégorie, le compte et la date de la précédente. Maximum {MAX_ROWS} lignes par envoi.{' '}
        <Link to="/depenses" className="font-semibold text-primary underline-offset-2 hover:underline">Voir les dépenses</Link>
        {' · '}
        <Link to="/revenus" className="font-semibold text-primary underline-offset-2 hover:underline">Voir les revenus</Link>
      </p>

      {editor && (
        <QuickEntryEditor
          key={editor.key}
          mode={editor.mode}
          initial={editor.row}
          position={editor.index !== undefined ? rows.slice(0, editor.index + 1).filter((r) => !isBlankRow(r)).length : undefined}
          initialErrors={editor.index !== undefined ? rowErrors[editor.index] : undefined}
          accounts={accounts}
          caisses={caisses}
          expenseCategories={expenseCategories}
          incomeCategories={incomeCategories}
          currency={currency}
          onSave={saveFromEditor}
          onDelete={editor.index !== undefined ? () => { removeRow(editor.index as number); setEditor(null) } : undefined}
          onClose={() => setEditor(null)}
        />
      )}
    </div>
  )
}
