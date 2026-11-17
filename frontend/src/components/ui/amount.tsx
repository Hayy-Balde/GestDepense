import { cn } from '@/lib/utils'
import { currencyDecimals } from '@/lib/formatters'

type AmountKind = 'auto' | 'income' | 'expense' | 'saving' | 'neutral'

interface AmountProps {
  value: number
  currency: string
  /** 'auto' : revenu si positif, dépense si négatif. */
  kind?: AmountKind
  /** Affiche + / − (le sens ne repose jamais sur la seule couleur). */
  signed?: boolean
  className?: string
}

const KIND_CLASS: Record<Exclude<AmountKind, 'auto'>, string> = {
  income: 'text-income',
  expense: 'text-expense',
  saving: 'text-saving',
  neutral: 'text-foreground',
}

/** Montant : signe explicite, couleur sémantique, devise en retrait. */
export function Amount({ value, currency, kind = 'auto', signed = true, className }: AmountProps) {
  const resolved = kind === 'auto' ? (value < 0 ? 'expense' : 'income') : kind
  const decimals = currencyDecimals(currency)
  const digits = new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Math.abs(value))
  const sign = !signed || value === 0 ? '' : value < 0 || resolved === 'expense' ? '− ' : '+ '

  return (
    <span className={cn('font-extrabold tabular-nums', KIND_CLASS[resolved], className)}>
      {/* Le nombre ne se coupe jamais ; la devise peut passer à la ligne si la place manque. */}
      <span className="whitespace-nowrap">{sign}{digits}</span>{' '}
      <span className="text-[0.75em] font-bold text-muted-foreground">{currency}</span>
    </span>
  )
}
