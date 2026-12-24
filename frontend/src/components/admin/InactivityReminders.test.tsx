import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

const get = vi.fn()
vi.mock('@/services/api', () => ({ api: { get: (...a: unknown[]) => get(...a), post: vi.fn() } }))

import { InactivityReminders } from './InactivityReminders'

describe('InactivityReminders', () => {
  it('affiche les comptes relançables', async () => {
    get.mockResolvedValue({ data: {
      days: 14, cooldown_days: 7, max_per_send: 500, total: 1,
      data: [{ id: 'u1', name: 'Awa', email: 'awa@example.com', last_active_at: '2026-11-01T00:00:00Z', days_inactive: 53, last_reminder_sent_at: null }],
    } })
    render(<InactivityReminders />)
    expect(await screen.findByText('awa@example.com')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Envoyer la relance/ })).toBeEnabled()
  })

  it('reste affiché quand la liste est vide', async () => {
    get.mockResolvedValue({ data: { days: 14, cooldown_days: 7, max_per_send: 500, total: 0, data: [] } })
    render(<InactivityReminders />)
    expect(await screen.findByText(/Aucun compte à relancer/)).toBeInTheDocument()
  })
})
