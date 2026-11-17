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
    user_id: 'user-1',
    name: 'Alimentation',
    type: 'expense',
    icon: 'Utensils',
    color: '#EF4444',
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

/** Le moyen de paiement vit dans le détail repliable de la ligne. */
async function openOptions(user = userEvent.setup()) {
  await user.click(screen.getByLabelText('Paiement et note — Ligne 1'))
  return user
}

const optionValues = (select: HTMLElement) =>
  Array.from(select.querySelectorAll('option')).map((o) => (o as HTMLOptionElement).value)

describe('QuickEntryRowView — moyens de paiement', () => {
  it('replie le moyen de paiement par défaut', () => {
    renderRow()
    expect(screen.queryByLabelText('Moyen de paiement — Ligne 1')).not.toBeInTheDocument()
  })

  it('propose les moyens autorisés par le type du compte sélectionné', async () => {
    renderRow({ account_id: 'acc-savings' })
    await openOptions()

    const values = optionValues(screen.getByLabelText('Moyen de paiement — Ligne 1'))
    // Une épargne n'accepte ni carte ni chèque : ne pas les proposer évite
    // d'envoyer une valeur que l'API refusera.
    expect(values).toContain('bank_transfer')
    expect(values).not.toContain('credit_card')
    expect(values).not.toContain('debit_card')
    expect(values).not.toContain('check')
  })

  it('limite les moyens aux espèces pour un compte espèces ou une caisse', async () => {
    renderRow({ account_id: '', caisse_id: 'caisse-1' })
    await openOptions()
    expect(optionValues(screen.getByLabelText('Moyen de paiement — Ligne 1'))).toEqual(['cash', 'other'])
  })

  it('retombe sur un moyen autorisé quand la valeur devient invalide', () => {
    // `check` est autorisé sur un compte bancaire mais pas sur une épargne.
    const { onChange } = renderRow({ account_id: 'acc-savings', payment_method: 'check' })
    expect(onChange).toHaveBeenCalledWith({ payment_method: 'bank_transfer' })
  })

  it('ne corrige pas une valeur déjà autorisée', () => {
    const { onChange } = renderRow({ account_id: 'acc-savings', payment_method: 'cash' })
    expect(onChange).not.toHaveBeenCalled()
  })
})

describe('QuickEntryRowView — montant', () => {
  it('accepte la virgule décimale française', () => {
    renderRow({ amount: '12,50' })
    // `type="number"` refuserait cette valeur en locale française.
    expect(screen.getByLabelText('Montant — Ligne 1')).toHaveValue('12,50')
  })

  it('signe le montant selon le type de ligne', () => {
    renderRow({ amount: '1000' })
    expect(screen.getByTestId('amount-sign')).toHaveTextContent('−')
  })

  it('affiche un signe + pour un revenu', () => {
    renderRow({ type: 'income', amount: '1000' })
    expect(screen.getByTestId('amount-sign')).toHaveTextContent('+')
  })

  it('affiche la devise de la source', () => {
    renderRow({ amount: '1000' })
    expect(screen.getByText('GNF')).toBeInTheDocument()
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
    const { onChange } = renderRow({ type: 'expense', account_id: '', caisse_id: 'caisse-1' })
    await user.click(screen.getByTitle('Revenu'))
    // Une caisse ne reçoit pas de revenu : la conserver produirait une ligne incohérente.
    expect(onChange).toHaveBeenCalledWith({ type: 'income', caisse_id: '' })
  })

  it('réunit comptes et caisses dans « Payé depuis » pour une dépense', async () => {
    const user = userEvent.setup()
    const { onChange } = renderRow({ type: 'expense' })
    const select = screen.getByLabelText('Payé depuis — Ligne 1')
    expect(optionValues(select)).toContain('c:caisse-1')

    await user.selectOptions(select, 'c:caisse-1')
    expect(onChange).toHaveBeenCalledWith({ account_id: '', caisse_id: 'caisse-1' })
  })

  it('ne propose pas de caisse pour un revenu', () => {
    renderRow({ type: 'income' })
    expect(optionValues(screen.getByLabelText('Versé sur — Ligne 1'))).not.toContain('c:caisse-1')
  })

  it('marque les champs invalides et affiche le message', () => {
    renderRow({}, { title: ['Libellé manquant.'], caisse_id: ['Caisse inconnue.'] })
    // `aria-invalid` plutôt qu'une couleur seule : c'est ce que lit le lecteur d'écran.
    expect(screen.getByLabelText('Libellé — Ligne 1')).toHaveAttribute('aria-invalid', 'true')
    // Une erreur d'API sur `caisse_id` s'affiche sur le champ unique « Payé depuis ».
    expect(screen.getByLabelText('Payé depuis — Ligne 1')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent('Libellé manquant. · Caisse inconnue.')
  })
})
