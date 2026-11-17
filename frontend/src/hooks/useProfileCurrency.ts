import { useEffect } from 'react'
import { create } from 'zustand'
import { api } from '@/services/api'
import { useAuthStore } from '@/stores/authStore'
import { FALLBACK_CURRENCY } from '@/lib/formatters'

export { FALLBACK_CURRENCY }

interface RatesState {
  currency: string | null
  rates: Record<string, number>
  missing: string[]
  loading: boolean
  load: (currency: string) => void
}

/** Taux vers la devise du profil, partagés par toutes les pages (un seul appel). */
const useRatesStore = create<RatesState>((set, get) => ({
  currency: null,
  rates: {},
  missing: [],
  loading: false,
  load: (currency) => {
    if (get().loading || get().currency === currency) return
    set({ loading: true })
    api.get('/reporting-rates')
      .then((res) => {
        const data = res.data as { currency: string; rates: Record<string, number>; missing: string[] }
        set({ currency: data.currency, rates: data.rates ?? {}, missing: data.missing ?? [] })
      })
      .catch(() => set({ currency, rates: { [currency]: 1 }, missing: [] }))
      .finally(() => set({ loading: false }))
  },
}))

/**
 * Devise de configuration (profil) et conversion vers elle.
 *
 * `toProfile(montant, devise)` renvoie le montant converti, ou `null` si aucun
 * taux n'est connu : l'appelant l'exclut alors du total et le signale, au lieu
 * d'additionner silencieusement des devises différentes.
 */
export function useProfileCurrency() {
  const currency = useAuthStore((s) => s.user?.currency_code) || FALLBACK_CURRENCY
  const { rates, currency: ratesCurrency, load } = useRatesStore()

  useEffect(() => {
    load(currency)
  }, [currency, load])

  const ready = ratesCurrency === currency

  const toProfile = (amount: number, from?: string | null): number | null => {
    const value = Number(amount) || 0
    if (!from || from === currency) return value
    const rate = ready ? rates[from] : undefined
    return rate === undefined ? null : value * rate
  }

  /**
   * Somme convertie d'une liste ; `unconverted` liste les devises exclues
   * faute de taux.
   */
  const sumInProfile = <T,>(items: T[], amountOf: (item: T) => number, currencyOf: (item: T) => string | null | undefined) => {
    let total = 0
    const unconverted = new Set<string>()
    for (const item of items) {
      const from = currencyOf(item) || currency
      const converted = toProfile(amountOf(item), from)
      if (converted === null) unconverted.add(from)
      else total += converted
    }
    return { total, unconverted: Array.from(unconverted) }
  }

  return { currency, ready, toProfile, sumInProfile }
}
