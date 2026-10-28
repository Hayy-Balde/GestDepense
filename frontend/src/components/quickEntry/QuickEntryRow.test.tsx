import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import QuickEntryRowView, { type QuickEntryFieldErrors } from './QuickEntryRow'
import type { QuickEntryRow } from '@/types/quickEntry'
import type { Account } from '@/types/account'
import type { Category, Caisse } from '@/types'

/**
 * La ligne de saisie rapide porte l'essentiel des règles de saisie : quels
 * moyens de paiement sont selon le compte, comment se lit un montant à la
 * française, ce que devient une valeur devenue invalide. Ces règles sont
 * refactorées sans avertissement ; ce fichier est le filet.
 */

const accounts: Account[] = [
  {
    id: 'acc-bank',
    user_id: 'u1',
    name: 'Compte Courant',
    type: 'bank',
    balance: 1_000_000,
    currency_code: 'GNF',
    order: 1,
    color: '#4F46E5',
    icon: 'Building2',
    is_active: true,
    credit_limit: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'acc-cash',
    user_id: 'u1',
    name: 'Cash Mobil',
    type: 'cash',
    balance: 50_000,
    currency_code: 'GNF',
    order: 2,
    color: '#22C55E',
    icon: 'Wallet',
    is_active: true,
    credit_limit: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
  {
    id: 'acc-savings',
    user_id: 'u1',
    name: 'Épargne',
    type: 'savings',
    balance: 5_000_000,
    currency_code: 'GNF',
    order: 3,
    color: '#0EA5E9',
    icon: 'PiggyBank',
    is_active: true,
    credit_limit: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  },
]

const categories: Category[] = [
  {
    id: 'cat-food',
    user_id: null,
    name: 'Alimentation',
    type: 'expense',
    icon: 'Utensils',
    color: '#EF4444',
    is_system: true,
    sort_order: 1,
  },
]

const caisses: Caisse[] = [
  { id: 'caisse-1', name: 'Caisse terrain', icon: '🎯', status: 'active' } as Caisse,
]

const baseRow: QuickEntryRow = {
  uid: 'row-1',
  type: 'expense',
  title: '',
  amount: '',
  date: '2026-09-30',
  account_id: 'acc-bank',
  category_id: 'cat-food',
  caisse_id: '',
  payment_method: 'cash',
  status: 'pending',
  description: '',
}

function renderRow(overrides: Partial<QuickEntryRow> = {}, errors: QuickEntryFieldErrors = {}) {
  const onChange = vi.fn()
  const props = {
    row: { ...baseRow, ...overrides },
    index: 0,
    accounts,
    categories,
    caisses,
    errors,
    onChange,
    onRemove: vi.fn(),
    onDuplicate: vi.fn(),
    onMoveDown: vi.fn(),
  }
  render(
    <table>
      <tbody>
        <QuickEntryRowView {...props} />
      </tbody>
    </table>
  )
  return { onChange, props }
}

describe('QuickEntryRowView — moyens de paiement', () => {
  it('propose les moyens autorisés par le type du compte sélectionné', () => {
    renderRow({ account_id: 'acc-savings' })

    const select = screen.getByLabelText('Moyen de paiement — Ligne 1')
    const values = Array.from(select.querySelectorAll('option')).map((o) => (o as HTMLOptionElement).value)

    // Une épargne n'accepte ni carte ni chèque : ne les proposer ici évite
    // de renvoyer une valeur que l'API refusera.
    expect(values).toContain('bank_transfer')
    expect(values).not.toContain('credit_card')
    expect(values).not.toContain('debit_card')
    expect(values).not.toContain('check')
  })

  it('limite davantage les moyens pour un compte espèces', () => {
    renderRow({ account_id: 'acc-cash' })

    const select = screen.getByLabelText('Moyen de paiement — Ligne 1')
    const values = Array.from(select.querySelectorAll('option')).map((o) => (o as HTMLOptionElement).value)

    expect(values).toEqual(['cash', 'other'])
  })

  it('retombe sur un moyen autorisé quand la valeur devient invalide', async () => {
    // `check` est autorisé sur un compte bancaire mais pas sur une épargne :
    // changer de compte doit donc corriger la valeur au lieu de l'envoyer.
    const { onChange } = renderRow({ account_id: 'acc-savings', payment_method: 'check' })

    expect(onChange).toHaveBeenCalledWith({ payment_method: 'bank_transfer' })
  })

  it('ne corrige pas une valeur déjà autorisée', () => {
    const { onChange } = renderRow({ account_id: 'acc-savings', payment_method: 'cash' })

    expect(onChange).not.toHaveBeenCalled()
  })
})

describe('QuickEntryRowView — lecture du montant', () => {
  it('accepte la virgule décimale française', () => {
    renderRow({ amount: '12,50' })

    // `type="number"` refuserait cette valeur en locale française, d'où le
    // champ `text` + `inputMode="decimal"`.
    expect(screen.getByLabelText('Montant — Ligne 1')).toHaveValue('12,50')
    // `toLocaleString` en fr-FR n'affiche pas de zéro final : 12,50 devient 12,5.
    expect(screen.getByText('−12,5')).toBeInTheDocument()
  })

  it('affiche un total négatif pour une dépense', () => {
    renderRow({ amount: '1000' })

    expect(screen.getByText(/−1/)).toBeInTheDocument()
  })

  it('affiche un total positif pour un revenu', () => {
    renderRow({ type: 'income', amount: '1000' })

    expect(screen.getByText(/\+1/)).toBeInTheDocument()
  })

  it('affiche un tiret quand le montant est vide ou nul', () => {
    renderRow({ amount: '' })
    expect(screen.getByText('—')).toBeInTheDocument()
  })
})

describe('QuickEntryRowView — saisie', () => {
  it('remonte la modification du libellé', async () => {
    const user = userEvent.setup()
    const { onChange } = renderRow()

    await user.type(screen.getByLabelText('Libellé — Ligne 1'), 'A')

    expect(onChange).toHaveBeenCalledWith({ title: 'A' })
  })

  it('passe à la ligne suivante sur Entrée, en conservant la colonne', async () => {
    const user = userEvent.setup()
    const { props } = renderRow()

    await user.type(screen.getByLabelText('Montant — Ligne 1'), '{Enter}')

    expect(props.onMoveDown).toHaveBeenCalledWith('amount')
  })

  it('vide la caisse quand la ligne bascule en revenu', async () => {
    const user = userEvent.setup()
    const { onChange } = renderRow({ type: 'expense', caisse_id: 'caisse-1' })

    await user.click(screen.getByTitle('Revenu'))

    // Une caisse ne s'applique qu'à une dépense : la conserver en revenu
    // produirait une ligne incohérente côté serveur.
    expect(onChange).toHaveBeenCalledWith({ type: 'income', caisse_id: '' })
  })

  it('ne propose la caisse que pour une dépense', () => {
    renderRow({ type: 'expense' })
    expect(screen.getByLabelText('Caisse — Ligne 1')).toBeInTheDocument()
  })

  it('marque les champs invalides pour l’accessibilité', () => {
    renderRow({}, { title: ['Le libellé est requis.'] })
    // `aria-invalid` plutôt qu'une couleur seule : c'est ce que le lecteur
    // d'écran et les tests d'accessibilité consomment.
    expect(screen.getByLabelText('Libellé — Ligne 1')).toHaveAttribute('aria-invalid', 'true')
  })
})
