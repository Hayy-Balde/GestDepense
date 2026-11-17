import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { CoinRing } from './coin-ring'
import { coinTone } from './coinTone'
import { Amount } from './amount'

describe('CoinRing', () => {
  it('applique les seuils 70 / 90 %', () => {
    expect(coinTone(35)).toBe('primary')
    expect(coinTone(82)).toBe('saving')
    expect(coinTone(95)).toBe('expense')
  })

  it('inverse les seuils pour une valeur « restante »', () => {
    expect(coinTone(62, true)).toBe('primary')
    expect(coinTone(5, true)).toBe('expense')
  })

  it('borne la valeur et expose un libellé accessible', () => {
    render(<CoinRing value={140} size={220} label="Budget : 140 % consommé" />)
    expect(screen.getByRole('img', { name: 'Budget : 140 % consommé' })).toBeInTheDocument()
    expect(screen.getByText('100 %')).toBeInTheDocument()
  })
})

describe('Amount', () => {
  it('double la couleur d’un signe explicite', () => {
    const { container } = render(<Amount value={-185000} currency="GNF" />)
    expect(container.textContent).toContain('− 185')
    expect(container.firstElementChild?.className).toContain('text-expense')
  })
})
