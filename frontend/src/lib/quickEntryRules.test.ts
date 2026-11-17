import { describe, expect, it } from 'vitest'
import { isBlankRow, patchRow, validateRow } from './quickEntryRules'
import type { QuickEntryRow } from '@/types/quickEntry'
import type { Account } from '@/types/account'

const accounts = [
  { id: 'bank', type: 'bank', currency_code: 'EUR' },
  { id: 'cash', type: 'cash', currency_code: 'EUR' },
] as unknown as Account[]

const row: QuickEntryRow = {
  uid: 'r1', type: 'expense', title: 'Pain', amount: '2,5', date: '2026-11-17',
  account_id: 'bank', category_id: 'food', caisse_id: '', payment_method: 'bank_transfer',
  status: 'completed', description: '',
}
const ctx = { accounts, firstCategoryOf: (t: string) => (t === 'expense' ? 'food' : 'salary') }

describe('quickEntryRules', () => {
  it('valide une ligne complète', () => {
    expect(validateRow(row)).toEqual({})
  })

  it('signale chaque champ manquant', () => {
    const errors = validateRow({ ...row, title: ' ', amount: '0', account_id: '', category_id: '' })
    expect(Object.keys(errors).sort()).toEqual(['amount', 'category_id', 'source', 'title'])
  })

  it('accepte une dépense payée par une caisse sans compte', () => {
    expect(validateRow({ ...row, account_id: '', caisse_id: 'c1' })).toEqual({})
  })

  it('reconnaît une ligne vierge', () => {
    expect(isBlankRow({ ...row, title: '', amount: '' })).toBe(true)
    expect(isBlankRow({ ...row, title: '', amount: '3' })).toBe(false)
  })

  it('change de catégorie et retire la caisse en passant en revenu', () => {
    const next = patchRow({ ...row, account_id: '', caisse_id: 'c1' }, { type: 'income', caisse_id: '' }, ctx)
    expect(next).toMatchObject({ type: 'income', category_id: 'salary', caisse_id: '', account_id: 'bank' })
  })

  it('réinitialise le moyen de paiement quand la source change', () => {
    expect(patchRow(row, { account_id: 'cash', caisse_id: '' }, ctx).payment_method).toBe('cash')
  })
})
