import { createElement, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowLeft, ArrowRight, Check, Globe2, Loader2, PartyPopper, Tags, Wallet, Sparkles,
} from 'lucide-react'
import { api } from '../services/api'
import { useAuthStore } from '../stores/authStore'
import { useConfigStore } from '../stores/configStore'
import { getApiErrorMessage } from '../stores/toastStore'
import { resolveIcon } from '../lib/iconMap'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Label } from '../components/ui/label'
import type { User } from '../types/auth'

interface Category {
  id: string
  name: string
  type: 'expense' | 'income'
  icon: string | null
  color: string | null
}

const STEPS = [
  { key: 'preferences', title: 'Vos préférences', icon: Globe2 },
  { key: 'account', title: 'Votre premier compte', icon: Wallet },
  { key: 'categories', title: 'Vos catégories', icon: Tags },
  { key: 'done', title: 'C’est prêt', icon: PartyPopper },
] as const

const selectClass =
  'flex h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 text-sm text-[var(--foreground)] cursor-pointer focus:outline-none focus:ring-2 focus:ring-[var(--ring)]'

function timeZones(): string[] {
  const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] }
  try {
    return intl.supportedValuesOf?.('timeZone') ?? []
  } catch {
    return []
  }
}

/**
 * Tutoriel de configuration proposé à la première connexion.
 *
 * Chaque étape enregistre immédiatement ce qu'elle configure (préférences,
 * compte, catégories) : quitter en cours de route ne perd rien. « Passer »
 * marque le tutoriel comme terminé ; tout reste modifiable dans Paramètres.
 */
export default function OnboardingPage() {
  const navigate = useNavigate()
  const { user, setUser } = useAuthStore()
  const { accountTypes, currencies, loadConfig, refresh: refreshConfig } = useConfigStore()

  const [step, setStep] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Étape 1 — préférences
  const detectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone
  const [currencyCode, setCurrencyCode] = useState(user?.currency_code || 'EUR')
  const [timezone, setTimezone] = useState(user?.timezone && user.timezone !== 'UTC' ? user.timezone : detectedTz || 'UTC')
  const zones = useMemo(() => {
    const list = timeZones()
    return list.includes(timezone) ? list : [timezone, ...list]
  }, [timezone])

  // Étape 2 — premier compte
  const [accountName, setAccountName] = useState('Compte courant')
  const [accountType, setAccountType] = useState('bank')
  const [accountBalance, setAccountBalance] = useState('0')
  const [accountCurrency, setAccountCurrency] = useState(currencyCode)
  const [existingAccounts, setExistingAccounts] = useState<number | null>(null)

  // Étape 3 — catégories (cochées = conservées)
  const [categories, setCategories] = useState<Category[]>([])
  const [kept, setKept] = useState<Set<string>>(new Set())

  useEffect(() => {
    loadConfig()
    api.get('/accounts').then((res) => {
      const list = res.data?.data || res.data || []
      setExistingAccounts(Array.isArray(list) ? list.length : 0)
    }).catch(() => setExistingAccounts(0))
    api.get<Category[]>('/categories').then((res) => {
      const list = Array.isArray(res.data) ? res.data : []
      setCategories(list)
      setKept(new Set(list.map((c) => c.id)))
    }).catch(() => setCategories([]))
  }, [loadConfig])

  const finish = async () => {
    setBusy(true)
    setError(null)
    try {
      const res = await api.post<{ user: User }>('/auth/onboarding/complete')
      setUser(res.data.user)
      await refreshConfig()
      navigate('/', { replace: true })
    } catch (err) {
      setError(getApiErrorMessage(err, 'Impossible de terminer la configuration.'))
      setBusy(false)
    }
  }

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await action()
      setStep((s) => Math.min(s + 1, STEPS.length - 1))
    } catch (err) {
      setError(getApiErrorMessage(err, 'Une erreur est survenue. Réessayez.'))
    } finally {
      setBusy(false)
    }
  }

  const savePreferences = () => run(async () => {
    const res = await api.put<{ user: User }>('/auth/preferences', { currency_code: currencyCode, timezone })
    if (res.data?.user) setUser(res.data.user)
    setAccountCurrency(currencyCode)
  })

  const saveAccount = () => run(async () => {
    const balance = Number(accountBalance.replace(',', '.'))
    if (!accountName.trim()) throw { response: { data: { message: 'Donnez un nom à votre compte.' } } }
    if (!Number.isFinite(balance) || balance < 0) throw { response: { data: { message: 'Le solde initial doit être un nombre positif ou nul.' } } }
    await api.post('/accounts', {
      name: accountName.trim(),
      type: accountType,
      balance,
      currency_code: accountCurrency,
      is_active: true,
    })
    setExistingAccounts((n) => (n ?? 0) + 1)
  })

  const saveCategories = () => run(async () => {
    const removed = categories.filter((c) => !kept.has(c.id))
    for (const c of removed) {
      await api.delete(`/categories/${c.id}`)
    }
    setCategories((list) => list.filter((c) => kept.has(c.id)))
  })

  const toggle = (id: string) => {
    setKept((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const current = STEPS[step] ?? STEPS[0]
  const isLast = step === STEPS.length - 1

  return (
    <div className="min-h-screen bg-[var(--background)] flex items-start sm:items-center justify-center p-4 sm:p-6">
      <main className="w-full max-w-2xl rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-lg shadow-black/5 overflow-hidden">
        {/* En-tête + progression */}
        <div className="px-5 sm:px-8 pt-6 pb-4 border-b border-[var(--border)]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-medium text-indigo-500">
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              Configuration de Fin-Track
            </div>
            {!isLast && (
              <button
                type="button"
                onClick={finish}
                disabled={busy}
                className="text-sm text-[var(--muted-foreground)] hover:text-[var(--foreground)] underline-offset-4 hover:underline cursor-pointer min-h-[44px] px-2"
              >
                Passer le tutoriel
              </button>
            )}
          </div>
          <ol className="mt-4 grid grid-cols-4 gap-2" aria-label="Étapes de configuration">
            {STEPS.map((s, i) => (
              <li key={s.key} aria-current={i === step ? 'step' : undefined}>
                <div className={`h-1.5 rounded-full transition-colors ${i <= step ? 'bg-indigo-500' : 'bg-[var(--border)]'}`} />
                <p className={`mt-1.5 hidden sm:block text-xs ${i === step ? 'text-[var(--foreground)] font-medium' : 'text-[var(--muted-foreground)]'}`}>
                  {i + 1}. {s.title}
                </p>
              </li>
            ))}
          </ol>
          <p className="sm:hidden mt-2 text-xs text-[var(--muted-foreground)]">Étape {step + 1} sur {STEPS.length} — {current.title}</p>
        </div>

        <div className="px-5 sm:px-8 py-6 space-y-5">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-500">
              <current.icon className="w-5 h-5" aria-hidden="true" />
            </div>
            <h1 className="text-xl font-bold text-[var(--foreground)]">{current.title}</h1>
          </div>

          {step === 0 && (
            <div className="space-y-4">
              <p className="text-sm text-[var(--muted-foreground)]">
                Bienvenue {user?.name?.split(' ')[0] || ''} ! Tous vos totaux (tableau de bord, budgets, rapports) seront
                exprimés dans votre devise principale ; les comptes dans d’autres devises sont convertis au taux du jour.
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="ob-currency">Devise principale</Label>
                  <select id="ob-currency" className={selectClass} value={currencyCode} onChange={(e) => setCurrencyCode(e.target.value)}>
                    {currencies.map((c) => <option key={c.code} value={c.code}>{c.code} — {c.name}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ob-timezone">Fuseau horaire</Label>
                  <select id="ob-timezone" className={selectClass} value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                    {zones.map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}
                  </select>
                  <p className="text-xs text-[var(--muted-foreground)]">Détecté automatiquement : {detectedTz}</p>
                </div>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <p className="text-sm text-[var(--muted-foreground)]">
                Un compte représente un endroit où se trouve votre argent : compte bancaire, espèces, mobile money…
                Indiquez son solde actuel ; vous pourrez en ajouter d’autres plus tard.
              </p>
              {existingAccounts !== null && existingAccounts > 0 && (
                <p className="rounded-lg bg-emerald-500/10 px-3 py-2 text-sm text-emerald-600">
                  Vous avez déjà {existingAccounts} compte(s). Vous pouvez en ajouter un autre ou continuer.
                </p>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="ob-account-name">Nom du compte</Label>
                  <Input id="ob-account-name" value={accountName} onChange={(e) => setAccountName(e.target.value)} maxLength={255} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ob-account-type">Type</Label>
                  <select id="ob-account-type" className={selectClass} value={accountType} onChange={(e) => setAccountType(e.target.value)}>
                    {accountTypes.filter((t) => t.is_active !== false).map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ob-account-currency">Devise du compte</Label>
                  <select id="ob-account-currency" className={selectClass} value={accountCurrency} onChange={(e) => setAccountCurrency(e.target.value)}>
                    {currencies.map((c) => <option key={c.code} value={c.code}>{c.code} — {c.name}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="ob-account-balance">Solde actuel</Label>
                  <Input id="ob-account-balance" inputMode="decimal" value={accountBalance} onChange={(e) => setAccountBalance(e.target.value)} />
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <p className="text-sm text-[var(--muted-foreground)]">
                Ces catégories vous appartiennent. Décochez celles dont vous n’avez pas besoin ; vous pourrez les
                renommer, en créer d’autres ou les restaurer depuis Configuration › Catégories.
              </p>
              {(['expense', 'income'] as const).map((type) => (
                <fieldset key={type} className="space-y-2">
                  <legend className="text-sm font-semibold text-[var(--foreground)] mb-2">
                    {type === 'expense' ? 'Dépenses' : 'Revenus'}
                  </legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {categories.filter((c) => c.type === type).map((c) => {
                      const checked = kept.has(c.id)
                      return (
                        <label
                          key={c.id}
                          className={`flex min-h-[44px] items-center gap-3 rounded-lg border px-3 py-2 cursor-pointer transition-colors ${checked ? 'border-indigo-500/50 bg-indigo-500/5' : 'border-[var(--border)] opacity-60'}`}
                        >
                          <input type="checkbox" className="h-4 w-4 accent-indigo-500" checked={checked} onChange={() => toggle(c.id)} />
                          <span className="flex h-7 w-7 items-center justify-center rounded-md" style={{ backgroundColor: `${c.color || '#6B7280'}22`, color: c.color || '#6B7280' }}>
                            {createElement(resolveIcon(c.icon), { className: 'w-4 h-4', 'aria-hidden': true })}
                          </span>
                          <span className="text-sm text-[var(--foreground)]">{c.name}</span>
                        </label>
                      )
                    })}
                  </div>
                </fieldset>
              ))}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <p className="text-sm text-[var(--muted-foreground)]">Votre espace est configuré. Pour aller plus loin :</p>
              <ul className="space-y-2 text-sm">
                {[
                  'Créez une caisse pour réserver une enveloppe (courses, voyage…).',
                  'Fixez un budget mensuel par catégorie dans Budgets.',
                  'Utilisez la saisie rapide pour enregistrer plusieurs opérations d’un coup.',
                ].map((tip) => (
                  <li key={tip} className="flex items-start gap-2">
                    <Check className="w-4 h-4 mt-0.5 text-emerald-500 shrink-0" aria-hidden="true" />
                    <span className="text-[var(--foreground)]">{tip}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {error && <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-600">{error}</p>}
        </div>

        <div className="flex items-center justify-between gap-3 px-5 sm:px-8 py-4 border-t border-[var(--border)] bg-[var(--muted)]/30">
          <Button
            variant="ghost"
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            disabled={step === 0 || busy}
            className="cursor-pointer min-h-[44px]"
          >
            <ArrowLeft className="w-4 h-4 mr-1.5" /> Retour
          </Button>
          <div className="flex items-center gap-2">
            {step === 1 && (
              <Button variant="secondary" onClick={() => setStep(2)} disabled={busy} className="cursor-pointer min-h-[44px]">
                Plus tard
              </Button>
            )}
            <Button
              onClick={step === 0 ? savePreferences : step === 1 ? saveAccount : step === 2 ? saveCategories : finish}
              disabled={busy}
              className="cursor-pointer min-h-[44px]"
            >
              {busy && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
              {isLast ? 'Accéder au tableau de bord' : step === 1 ? 'Créer le compte' : 'Continuer'}
              {!busy && !isLast && <ArrowRight className="w-4 h-4 ml-1.5" />}
            </Button>
          </div>
        </div>
      </main>
    </div>
  )
}
