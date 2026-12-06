import { act, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import GuestRoute from './GuestRoute'
import { LockScreen } from './LockScreen'
import { useAuthStore } from '../../stores/authStore'

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={['/connexion']}>
      <Routes>
        <Route path="/" element={<p>Tableau de bord</p>} />
        <Route path="/connexion" element={<GuestRoute><p>Formulaire de connexion</p></GuestRoute>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  localStorage.clear()
})

describe('page de connexion', () => {
  it('renvoie vers l’application quand la session est ouverte', () => {
    useAuthStore.setState({ isAuthenticated: true, isLoading: false })
    renderLogin()
    expect(screen.getByText('Tableau de bord')).toBeTruthy()
  })

  it('reste accessible sans session', () => {
    useAuthStore.setState({ isAuthenticated: false, isLoading: false })
    renderLogin()
    expect(screen.getByText('Formulaire de connexion')).toBeTruthy()
  })
})

describe('session verrouillée', () => {
  it('reste verrouillée après un rechargement', () => {
    localStorage.setItem('ft_last_activity', String(Date.now()))
    const first = render(<LockScreen />)
    expect(screen.queryByText('Session verrouillée')).toBeNull()

    act(() => {
      window.dispatchEvent(new Event('ft-lock-manual'))
    })
    expect(screen.getByText('Session verrouillée')).toBeTruthy()

    // Rechargement : nouveau montage du composant.
    first.unmount()
    render(<LockScreen />)
    expect(screen.getByText('Session verrouillée')).toBeTruthy()
  })

  it('se verrouille dès l’ouverture après une longue inactivité', () => {
    localStorage.setItem('ft_last_activity', String(Date.now() - 6 * 60 * 1000))
    render(<LockScreen />)
    expect(screen.getByText('Session verrouillée')).toBeTruthy()
  })
})
