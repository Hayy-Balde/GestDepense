import { describe, expect, it } from 'vitest'
import { adjustBalances, coveredBy, queryRows } from './local'
import type { QueuedWrite } from './store'

const write = (url: string, data: unknown, method: QueuedWrite['method'] = 'post'): QueuedWrite => ({
  id: url, userId: 'u1', method, url, data, label: '', idempotencyKey: 'k', createdAt: '2026-12-02T10:00:00Z', attempts: 0, status: 'pending',
})

describe('listes calculées sur l’appareil', () => {
  const rows = Array.from({ length: 20 }, (_, i) => ({ id: `e${i}`, date: `2026-12-${String(i + 1).padStart(2, '0')}`, account_id: i % 2 ? 'a1' : 'a2' }))

  it('pagine comme l’API, du plus récent au plus ancien', () => {
    const page2 = queryRows(rows, { month: 12, year: 2026, page: 2 })
    expect(page2).toMatchObject({ current_page: 2, last_page: 2, total: 20, from: 16, to: 20 })
    expect((page2.data as Array<{ id: string }>)[0]!.id).toBe('e4')
  })

  it('applique les filtres de compte et de dates', () => {
    const res = queryRows(rows, { account_id: 'a1', start_date: '2026-12-10', end_date: '2026-12-14' })
    expect((res.data as Array<{ id: string }>).map((r) => r.id)).toEqual(['e13', 'e11', 'e9'])
  })

  it('sait si une période est couverte par l’historique téléchargé', () => {
    expect(coveredBy('2026-01-01', { month: 3, year: 2026 })).toBe(true)
    expect(coveredBy('2026-01-01', { month: 12, year: 2025 })).toBe(false)
  })
})

describe('soldes après les opérations en attente', () => {
  it('débite la caisse plutôt que le compte pour une dépense payée en caisse', () => {
    const queue = [write('/expenses', { amount: 30, caisse_id: 'k1', account_id: 'a1' })]
    const [caisse] = adjustBalances('caisse', [{ id: 'k1', budget_amount: '100.00', spent_amount: '20.00' }], queue)
    expect(caisse).toMatchObject({ spent_amount: '50.00', remaining: 50 })
    const [account] = adjustBalances('account', [{ id: 'a1', balance: '500.00' }], queue)
    expect(account!.balance).toBe('500.00')
  })

  it('reporte un virement entre deux comptes', () => {
    const queue = [write('/accounts/a1/transfer', { amount: 40, to_type: 'account', to_id: 'a2' })]
    const accounts = adjustBalances('account', [{ id: 'a1', balance: 100 }, { id: 'a2', balance: 0 }], queue)
    expect(accounts.map((a) => a.balance)).toEqual([60, 40])
  })

  it('laisse au serveur la conversion d’une autre devise', () => {
    const queue = [write('/incomes', { amount: 10, account_id: 'a1', currency_code: 'EUR' })]
    const [account] = adjustBalances('account', [{ id: 'a1', balance: '100.00', currency_code: 'GNF' }], queue)
    expect(account!.balance).toBe('100.00')
  })
})
