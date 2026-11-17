import { describe, expect, it } from 'vitest'
import { allowedPaymentMethods, preferredAccount, decodeSource, encodeSource, localISODate, parseAmount, sourceCurrency } from './entryForm'
import type { Account } from '@/types/account'
import type { Caisse } from '@/types'

const accounts = [
  { id: 'a1', type: 'bank', currency_code: 'EUR' },
  { id: 'a2', type: 'cash', currency_code: 'GNF' },
] as unknown as Account[]
const caisses = [{ id: 'c1', currency_code: 'USD' }] as unknown as Caisse[]

describe('entryForm', () => {
  it('donne la date locale, pas la date UTC', () => {
    expect(localISODate(0, new Date(2026, 10, 17, 23, 30))).toBe('2026-11-17')
    expect(localISODate(-1, new Date(2026, 0, 1, 8))).toBe('2025-12-31')
  })

  it('lit un montant à la française', () => {
    expect(parseAmount('1 250,50')).toBe(1250.5)
    expect(parseAmount('12.5')).toBe(12.5)
    expect(parseAmount('')).toBeNaN()
  })

  it('encode et décode la source compte / caisse', () => {
    expect(encodeSource({ account_id: 'a1', caisse_id: '' })).toBe('a:a1')
    expect(encodeSource({ account_id: 'a1', caisse_id: 'c1' })).toBe('c:c1')
    expect(decodeSource('c:c1')).toEqual({ account_id: '', caisse_id: 'c1' })
    expect(decodeSource('')).toEqual({ account_id: '', caisse_id: '' })
  })

  it('saisit le montant dans la devise de la source', () => {
    expect(sourceCurrency({ account_id: 'a2', caisse_id: '' }, accounts, caisses, 'EUR')).toBe('GNF')
    expect(sourceCurrency({ account_id: '', caisse_id: 'c1' }, accounts, caisses, 'EUR')).toBe('USD')
    expect(sourceCurrency({ account_id: '', caisse_id: '' }, accounts, caisses, 'EUR')).toBe('EUR')
  })

  it('limite les moyens de paiement d’une caisse aux espèces', () => {
    expect(allowedPaymentMethods({ account_id: '', caisse_id: 'c1' }, accounts)).toEqual(['cash', 'other'])
    expect(allowedPaymentMethods({ account_id: 'a1', caisse_id: '' }, accounts)).toContain('bank_transfer')
  })
  it('propose par défaut un compte dans la devise du profil', () => {
    expect(preferredAccount(accounts, 'GNF')?.id).toBe('a2')
    expect(preferredAccount(accounts, 'USD')?.id).toBe('a1')
  })
})
