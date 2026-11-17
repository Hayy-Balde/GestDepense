import type { Account } from '@/types/account'
import type { PaymentMethod } from '@/types/expense'
import type { QuickEntryRow, QuickEntryType } from '@/types/quickEntry'
import type { QuickEntryFieldErrors } from '@/components/quickEntry/QuickEntryRow'
import { allowedPaymentMethods, parseAmount } from '@/lib/entryForm'

/**
 * Règles d'une ligne de saisie rapide, partagées par le tableau (bureau) et
 * la fenêtre d'édition (mobile).
 */

/** Ligne laissée vierge (souvent créée par « Entrée ») : ignorée à l'envoi. */
export const isBlankRow = (row: QuickEntryRow) => !row.title.trim() && !row.amount.trim()

/** Premier moyen de paiement autorisé pour une source (compte ou caisse). */
export function defaultPaymentMethod(accountId: string, caisseId: string, accounts: Account[]): PaymentMethod {
  return (allowedPaymentMethods({ account_id: accountId, caisse_id: caisseId }, accounts)[0] ?? 'other') as PaymentMethod
}

/** Erreurs d'une ligne ; un objet vide signifie qu'elle est valide. */
export function validateRow(row: QuickEntryRow): QuickEntryFieldErrors {
  const errors: QuickEntryFieldErrors = {}
  const amount = parseAmount(row.amount)
  if (!row.title.trim()) errors.title = ['Libellé manquant.']
  if (!Number.isFinite(amount) || amount <= 0) errors.amount = ['Montant manquant ou nul.']
  if (!row.date) errors.date = ['Date manquante.']
  if (!row.account_id && !(row.type === 'expense' && row.caisse_id)) {
    errors.source = [row.type === 'expense' ? 'Choisissez un compte ou une caisse.' : 'Choisissez le compte crédité.']
  }
  if (!row.category_id) errors.category_id = ['Catégorie manquante.']
  return errors
}

interface PatchContext {
  accounts: Account[]
  firstCategoryOf: (type: QuickEntryType) => string
  /** Compte proposé quand la ligne n'en a plus (devise du profil). */
  defaultAccountId?: string
}

/**
 * Applique une modification en gardant la ligne cohérente : changer de type
 * change de catégorie (une catégorie de dépense n'existe pas en revenu) et
 * retire la caisse ; changer de source réinitialise le moyen de paiement.
 */
export function patchRow(row: QuickEntryRow, patch: Partial<QuickEntryRow>, { accounts, firstCategoryOf, defaultAccountId }: PatchContext): QuickEntryRow {
  const next = { ...row, ...patch }
  if (patch.type && patch.type !== row.type) {
    next.category_id = firstCategoryOf(patch.type)
    next.caisse_id = ''
    if (!next.account_id) next.account_id = defaultAccountId ?? accounts[0]?.id ?? ''
  }
  if (('account_id' in patch || 'caisse_id' in patch) && (next.account_id !== row.account_id || next.caisse_id !== row.caisse_id)) {
    next.payment_method = defaultPaymentMethod(next.account_id, next.caisse_id, accounts)
  }
  return next
}
