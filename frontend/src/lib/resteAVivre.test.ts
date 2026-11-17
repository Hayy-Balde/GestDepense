import { describe, expect, it } from 'vitest'
import { resteAVivre } from './resteAVivre'

describe('resteAVivre', () => {
  it('se base sur le budget quand il existe', () => {
    expect(resteAVivre({ incomes: 1000, expenses: 300, budgetTotal: 600 })).toBe(50)
  })
  it('se rabat sur les revenus sans budget', () => {
    expect(resteAVivre({ incomes: 1000, expenses: 250 })).toBe(75)
  })
  it('borne à 0 en cas de dépassement', () => {
    expect(resteAVivre({ incomes: 100, expenses: 400 })).toBe(0)
  })
  it('renvoie null sans budget ni revenu', () => {
    expect(resteAVivre({ incomes: 0, expenses: 150 })).toBeNull()
  })
})
