import type { Account } from '@/types/account'
import type { Caisse } from '@/types'
import { PAYMENT_METHODS_BY_ACCOUNT_TYPE, DEFAULT_PAYMENT_METHODS } from '@/lib/constants'

/**
 * Outils partagés par le formulaire de dépense et la saisie rapide.
 */

/**
 * Date du jour (± décalage) au format `AAAA-MM-JJ`, dans le fuseau local.
 * `toISOString()` donnerait la date UTC : après 23 h à Paris, ce serait déjà
 * le lendemain.
 */
export function localISODate(offsetDays = 0, from: Date = new Date()): string {
  const d = new Date(from)
  d.setDate(d.getDate() + offsetDays)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Montant saisi à la française : virgule décimale, espaces de milliers. */
export function parseAmount(value: string): number {
  const cleaned = value.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.')
  return cleaned === '' ? NaN : Number(cleaned)
}

/**
 * Une dépense sort soit d'un compte, soit d'une caisse : un seul champ
 * « Payé depuis » encode les deux sous la forme `a:<id>` ou `c:<id>`.
 */
export type Source = { account_id: string; caisse_id: string }

export function encodeSource({ account_id, caisse_id }: Source): string {
  if (caisse_id) return `c:${caisse_id}`
  if (account_id) return `a:${account_id}`
  return ''
}

export function decodeSource(value: string): Source {
  if (value.startsWith('c:')) return { account_id: '', caisse_id: value.slice(2) }
  if (value.startsWith('a:')) return { account_id: value.slice(2), caisse_id: '' }
  return { account_id: '', caisse_id: '' }
}

/**
 * Compte proposé par défaut : le premier compte actif dans la devise du
 * profil (sinon le premier compte). Sans cela, l'ordre renvoyé par l'API
 * décidait, et un compte en dollars pouvait passer devant le compte en euros.
 */
export function preferredAccount(accounts: Account[], profileCurrency: string): Account | undefined {
  const active = accounts.filter((a) => a.is_active !== false)
  return active.find((a) => a.currency_code === profileCurrency) ?? active[0] ?? accounts[0]
}

/** Devise dans laquelle le montant est saisi : celle du compte ou de la caisse payeurs. */
export function sourceCurrency(source: Source, accounts: Account[], caisses: Caisse[], fallback: string): string {
  if (source.caisse_id) {
    const caisse = caisses.find((c) => c.id === source.caisse_id)
    return caisse?.currency_code || caisse?.source_account?.currency_code || fallback
  }
  return accounts.find((a) => a.id === source.account_id)?.currency_code || fallback
}

/**
 * Moyens de paiement cohérents avec la source : une caisse est une enveloppe
 * d'espèces, un compte suit les règles de son type.
 */
export function allowedPaymentMethods(source: Source, accounts: Account[]): string[] {
  if (source.caisse_id) return PAYMENT_METHODS_BY_ACCOUNT_TYPE.cash ?? ['cash', 'other']
  const type = accounts.find((a) => a.id === source.account_id)?.type ?? 'bank'
  return PAYMENT_METHODS_BY_ACCOUNT_TYPE[type] ?? DEFAULT_PAYMENT_METHODS
}
