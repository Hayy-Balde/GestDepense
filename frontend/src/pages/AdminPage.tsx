import { useCallback, useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import {
  ShieldCheck, Users, UserPlus, Activity, Smartphone, Monitor, Globe, Laptop, RefreshCw,
  Search, ChevronLeft, ChevronRight, Lock, LogIn, AlertTriangle,
} from 'lucide-react'
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts'
import { api } from '@/services/api'
import { useAuthStore } from '@/stores/authStore'
import { useChartColors } from '@/hooks/useChartColors'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { InactivityReminders } from '@/components/admin/InactivityReminders'

interface Feature { key: string; label: string; total: number; users: number; last_30_days: number; users_30_days: number }
interface Overview {
  generated_at: string
  users: {
    total: number; verified: number; onboarded: number; two_factor: number; google: number; admins: number
    with_operations: number; without_operations: number
    new: { day: number; week: number; month: number }
    active: { day: number; week: number; month: number }
  }
  signups: { monthly: Array<{ month: string; count: number; total: number }> }
  activity: Array<{ date: string; expenses: number; incomes: number; signups: number; logins: number; active_users: number }>
  platforms: Array<{ platform: string; sessions: number; users: number }>
  features: Feature[]
  top_categories: Array<{ name: string; operations: number; users: number }>
  currencies: {
    users: Array<{ currency: string; users: number }>
    expenses: Array<{ currency: string; operations: number; amount: number }>
    incomes: Array<{ currency: string; operations: number; amount: number }>
  }
  security: { logins_30_days: number; failed_logins_30_days: number; two_factor_failures_30_days: number; accounts_deleted_30_days: number; open_sessions: number }
}
interface AdminUser {
  id: string; name: string; email: string; created_at: string | null; last_active_at: string | null
  email_verified: boolean; onboarded: boolean; two_factor: boolean; google: boolean; is_admin: boolean
  currency_code: string | null; platforms: string[]; last_reminder_sent_at: string | null
  expenses_count: number; incomes_count: number; accounts_count: number
}
interface Paginated<T> { data: T[]; current_page: number; last_page: number; total: number }

const PLATFORMS: Record<string, { label: string; icon: typeof Globe }> = {
  web: { label: 'Site web (ordinateur)', icon: Globe },
  web_mobile: { label: 'Site web (mobile)', icon: Smartphone },
  android: { label: 'Application Android', icon: Smartphone },
  desktop: { label: 'Application macOS', icon: Laptop },
  unknown: { label: 'Appareil non renseigné (anciennes sessions)', icon: Monitor },
}

const nf = new Intl.NumberFormat('fr-FR')
const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0)
const day = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })
const month = (ym: string) => {
  const [y, m] = ym.split('-').map(Number)
  return new Date(y ?? 2000, (m ?? 1) - 1, 1).toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' })
}
function ago(iso: string | null): string {
  if (!iso) return 'Jamais'
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (minutes < 2) return "À l'instant"
  if (minutes < 60) return `Il y a ${minutes} min`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `Il y a ${hours} h`
  const days = Math.round(hours / 24)
  if (days < 30) return `Il y a ${days} j`
  return new Date(iso).toLocaleDateString('fr-FR')
}

function Kpi({ icon: Icon, label, value, hint }: { icon: typeof Users; label: string; value: number | string; hint?: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Icon className="w-4 h-4" aria-hidden="true" />
          {label}
        </div>
        <p className="mt-1 text-2xl font-bold tabular-nums">{typeof value === 'number' ? nf.format(value) : value}</p>
        {hint && <p className="text-xs text-muted-foreground mt-0.5">{hint}</p>}
      </CardContent>
    </Card>
  )
}

function Meter({ label, value, max, detail }: { label: string; value: number; max: number; detail: string }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-semibold truncate">{label}</span>
        <span className="text-muted-foreground tabular-nums shrink-0">{detail}</span>
      </div>
      <div className="mt-1.5 h-2 rounded-full bg-muted overflow-hidden" role="presentation">
        <div className="h-full rounded-full bg-primary" style={{ width: `${max > 0 ? Math.max(2, (value / max) * 100) : 0}%` }} />
      </div>
    </div>
  )
}

function UsersTable() {
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<'created_at' | 'last_active_at' | 'operations'>('created_at')
  const [page, setPage] = useState(1)
  const [result, setResult] = useState<Paginated<AdminUser> | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const t = setTimeout(() => { setQuery(search.trim()); setPage(1) }, 300)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => {
    let cancelled = false
    const run = async () => {
      setLoading(true)
      try {
        const res = await api.get<Paginated<AdminUser>>('/admin/users', {
          params: { search: query || undefined, sort, page, per_page: 20 },
          offline: false,
        })
        if (!cancelled) setResult(res.data)
      } catch {
        if (!cancelled) setResult(null)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    run()
    return () => { cancelled = true }
  }, [query, sort, page])

  const sorts = [
    { value: 'created_at', label: 'Inscription' },
    { value: 'last_active_at', label: 'Activité' },
    { value: 'operations', label: 'Opérations' },
  ] as const

  return (
    <Card>
      <CardHeader className="gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <CardTitle>Utilisateurs</CardTitle>
          <CardDescription>{result ? `${nf.format(result.total)} compte(s)` : 'Comptes de la plateforme'}</CardDescription>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nom ou e-mail" className="pl-9 sm:w-60" aria-label="Rechercher un utilisateur" />
          </div>
          <div className="flex rounded-xl bg-muted p-1" role="group" aria-label="Trier par">
            {sorts.map((s) => (
              <button
                key={s.value}
                type="button"
                onClick={() => { setSort(s.value); setPage(1) }}
                aria-pressed={sort === s.value}
                className={cn('px-3 min-h-9 rounded-lg text-sm font-semibold', sort === s.value ? 'bg-card shadow-sm' : 'text-muted-foreground')}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {loading && !result ? (
          <div className="space-y-2">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
        ) : !result || result.data.length === 0 ? (
          <p className="text-sm text-muted-foreground py-8 text-center">Aucun utilisateur trouvé.</p>
        ) : (
          <div className={cn('overflow-x-auto -mx-2', loading && 'opacity-60')}>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-2 py-2 font-semibold">Utilisateur</th>
                  <th className="px-2 py-2 font-semibold">Inscrit le</th>
                  <th className="px-2 py-2 font-semibold">Dernière activité</th>
                  <th className="px-2 py-2 font-semibold">Appareils</th>
                  <th className="px-2 py-2 font-semibold text-right">Dépenses</th>
                  <th className="px-2 py-2 font-semibold text-right">Revenus</th>
                  <th className="px-2 py-2 font-semibold text-right">Comptes</th>
                </tr>
              </thead>
              <tbody>
                {result.data.map((u) => (
                  <tr key={u.id} className="border-t border-border align-top">
                    <td className="px-2 py-2.5">
                      <div className="font-semibold flex items-center gap-1.5 flex-wrap">
                        {u.name}
                        {u.is_admin && <Badge variant="saving">Admin</Badge>}
                        {!u.email_verified && <Badge variant="expense">Non vérifié</Badge>}
                        {u.two_factor && <Badge variant="neutral">2FA</Badge>}
                        {u.google && <Badge variant="neutral">Google</Badge>}
                      </div>
                      <div className="text-xs text-muted-foreground">{u.email}{u.currency_code ? ` · ${u.currency_code}` : ''}</div>
                    </td>
                    <td className="px-2 py-2.5 whitespace-nowrap">{u.created_at ? new Date(u.created_at).toLocaleDateString('fr-FR') : '—'}</td>
                    <td className="px-2 py-2.5 whitespace-nowrap">
                      {ago(u.last_active_at)}
                      {u.last_reminder_sent_at && (
                        <div className="text-xs text-muted-foreground">Relancé le {new Date(u.last_reminder_sent_at).toLocaleDateString('fr-FR')}</div>
                      )}
                    </td>
                    <td className="px-2 py-2.5">
                      <div className="flex gap-1.5">
                        {u.platforms.length === 0 ? <span className="text-muted-foreground">—</span> : u.platforms.map((p) => {
                          const info = PLATFORMS[p] ?? PLATFORMS.unknown!
                          return <span key={p} title={info.label} aria-label={info.label} role="img"><info.icon className="w-4 h-4 text-muted-foreground" aria-hidden="true" /></span>
                        })}
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-right tabular-nums">{nf.format(u.expenses_count)}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums">{nf.format(u.incomes_count)}</td>
                    <td className="px-2 py-2.5 text-right tabular-nums">{nf.format(u.accounts_count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {result && result.last_page > 1 && (
          <div className="flex items-center justify-end gap-2 mt-4 text-sm">
            <Button variant="ghost" size="icon-sm" onClick={() => setPage((p) => p - 1)} disabled={page <= 1} aria-label="Page précédente">
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="tabular-nums">{result.current_page} / {result.last_page}</span>
            <Button variant="ghost" size="icon-sm" onClick={() => setPage((p) => p + 1)} disabled={page >= result.last_page} aria-label="Page suivante">
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export default function AdminPage() {
  const isAdmin = useAuthStore((s) => s.user?.is_admin === true)
  const chart = useChartColors()
  const [data, setData] = useState<Overview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await api.get<Overview>('/admin/overview', { offline: false })
      setData(res.data)
    } catch (e) {
      const status = (e as { response?: { status?: number } }).response?.status
      setError(status === 403
        ? 'Accès réservé aux administrateurs.'
        : "Impossible de charger les statistiques. L'espace d'administration nécessite une connexion.")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!isAdmin) return
    const run = async () => { await load() }
    run()
  }, [isAdmin, load])

  if (!isAdmin) return <Navigate to="/" replace />

  const tooltipStyle = { background: 'var(--popover)', border: '1px solid var(--border)', borderRadius: 12, fontSize: 13 }
  const u = data?.users
  const maxFeatureUsers = Math.max(1, ...(data?.features.map((f) => f.users) ?? [0]))
  const maxCategory = Math.max(1, ...(data?.top_categories.map((c) => c.operations) ?? [0]))
  const maxPlatform = Math.max(1, ...(data?.platforms.map((p) => p.users) ?? [0]))

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-primary-soft">
            <ShieldCheck className="w-6 h-6 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-[var(--foreground)]">Administration</h1>
            <p className="text-sm text-[var(--muted-foreground)]">
              Vue d'ensemble de la plateforme{data ? ` · mise à jour ${ago(data.generated_at).toLowerCase()}` : ''}.
            </p>
          </div>
        </div>
        <Button variant="secondary" onClick={() => { void load() }} disabled={loading}>
          <RefreshCw className={cn('w-4 h-4', loading && 'animate-spin')} />
          Actualiser
        </Button>
      </div>

      {error && (
        <Card><CardContent className="p-4 flex items-center gap-3 text-sm"><AlertTriangle className="w-5 h-5 text-expense" />{error}</CardContent></Card>
      )}

      {loading && !data ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}</div>
      ) : data && u && (
        <>
          <section aria-label="Utilisateurs" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Kpi icon={Users} label="Comptes" value={u.total} hint={`${pct(u.verified, u.total)} % vérifiés`} />
            <Kpi icon={UserPlus} label="Nouveaux (30 j)" value={u.new.month} hint={`${u.new.week} cette semaine · ${u.new.day} aujourd'hui`} />
            <Kpi icon={Activity} label="Actifs (30 j)" value={u.active.month} hint={`${u.active.week} sur 7 j · ${u.active.day} sur 24 h`} />
            <Kpi icon={Activity} label="Utilisent l'appli" value={u.with_operations} hint={`${u.without_operations} sans aucune opération`} />
            <Kpi icon={ShieldCheck} label="Tutoriel terminé" value={`${pct(u.onboarded, u.total)} %`} hint={`${u.onboarded} compte(s)`} />
            <Kpi icon={Lock} label="2FA activée" value={u.two_factor} hint={`${pct(u.two_factor, u.total)} % des comptes`} />
            <Kpi icon={Globe} label="Connexion Google" value={u.google} hint={`${u.total - u.google} par mot de passe`} />
            <Kpi icon={LogIn} label="Connexions (30 j)" value={data.security.logins_30_days} hint={`${data.security.open_sessions} sessions ouvertes`} />
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>Activité des 30 derniers jours</CardTitle>
                <CardDescription>Utilisateurs actifs et opérations saisies par jour</CardDescription>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={280}>
                  <AreaChart data={data.activity} margin={{ left: -20, right: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={chart.border} vertical={false} />
                    <XAxis dataKey="date" tickFormatter={day} tick={{ fontSize: 12, fill: chart['muted-foreground'] }} minTickGap={24} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: chart['muted-foreground'] }} />
                    <Tooltip labelFormatter={(l) => day(String(l))} contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: 13 }} />
                    <Area type="monotone" dataKey="active_users" name="Utilisateurs actifs" stroke={chart['chart-1']} fill={chart['chart-1']} fillOpacity={0.15} strokeWidth={2} />
                    <Area type="monotone" dataKey="expenses" name="Dépenses" stroke={chart['chart-3']} fill={chart['chart-3']} fillOpacity={0.08} strokeWidth={2} />
                    <Area type="monotone" dataKey="incomes" name="Revenus" stroke={chart['chart-2']} fill={chart['chart-2']} fillOpacity={0.08} strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Inscriptions</CardTitle>
                <CardDescription>Nouveaux comptes par mois sur 12 mois ({nf.format(u.total)} au total)</CardDescription>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={data.signups.monthly} margin={{ left: -20, right: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={chart.border} vertical={false} />
                    <XAxis dataKey="month" tickFormatter={month} tick={{ fontSize: 12, fill: chart['muted-foreground'] }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: chart['muted-foreground'] }} />
                    <Tooltip labelFormatter={(l) => month(String(l))} contentStyle={tooltipStyle} />
                    <Bar dataKey="count" name="Inscriptions" fill={chart['chart-1']} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Fonctionnalités les plus utilisées</CardTitle>
                <CardDescription>Nombre de comptes qui s'en servent, éléments créés au total et sur 30 jours</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {data.features.map((f) => (
                  <Meter
                    key={f.key}
                    label={f.label}
                    value={f.users}
                    max={maxFeatureUsers}
                    detail={`${nf.format(f.users)} util. (${pct(f.users, u.total)} %) · ${nf.format(f.total)} élém. · +${nf.format(f.last_30_days)} en 30 j`}
                  />
                ))}
              </CardContent>
            </Card>

            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Appareils</CardTitle>
                  <CardDescription>Sessions des 30 derniers jours</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {data.platforms.length === 0 ? <p className="text-sm text-muted-foreground">Aucune session récente.</p> : data.platforms.map((p) => (
                    <Meter key={p.platform} label={(PLATFORMS[p.platform] ?? PLATFORMS.unknown!).label} value={p.users} max={maxPlatform} detail={`${p.users} util. · ${p.sessions} sess.`} />
                  ))}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Sécurité (30 j)</CardTitle>
                </CardHeader>
                <CardContent>
                  <dl className="grid grid-cols-2 gap-3 text-sm">
                    <div><dt className="text-muted-foreground">Connexions</dt><dd className="font-bold text-lg tabular-nums">{nf.format(data.security.logins_30_days)}</dd></div>
                    <div><dt className="text-muted-foreground">Échecs</dt><dd className="font-bold text-lg tabular-nums">{nf.format(data.security.failed_logins_30_days)}</dd></div>
                    <div><dt className="text-muted-foreground">Codes 2FA faux</dt><dd className="font-bold text-lg tabular-nums">{nf.format(data.security.two_factor_failures_30_days)}</dd></div>
                    <div><dt className="text-muted-foreground">Comptes supprimés</dt><dd className="font-bold text-lg tabular-nums">{nf.format(data.security.accounts_deleted_30_days)}</dd></div>
                  </dl>
                </CardContent>
              </Card>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>Catégories de dépenses favorites</CardTitle>
                <CardDescription>Les 10 plus utilisées, tous comptes confondus</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {data.top_categories.length === 0 ? <p className="text-sm text-muted-foreground">Aucune dépense pour le moment.</p> : data.top_categories.map((c) => (
                  <Meter key={c.name} label={c.name} value={c.operations} max={maxCategory} detail={`${nf.format(c.operations)} dép. · ${c.users} util.`} />
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Devises</CardTitle>
                <CardDescription>Devise des profils et volumes saisis</CardDescription>
              </CardHeader>
              <CardContent className="space-y-5 text-sm">
                <div className="flex flex-wrap gap-2">
                  {data.currencies.users.map((c) => <Badge key={c.currency} variant="neutral">{c.currency} · {c.users} compte(s)</Badge>)}
                </div>
                {(['expenses', 'incomes'] as const).map((kind) => (
                  <div key={kind}>
                    <h3 className="font-semibold mb-2">{kind === 'expenses' ? 'Dépenses saisies' : 'Revenus saisis'}</h3>
                    {data.currencies[kind].length === 0 ? <p className="text-muted-foreground">Aucune.</p> : (
                      <ul className="space-y-1">
                        {data.currencies[kind].map((c) => (
                          <li key={c.currency} className="flex justify-between gap-3 tabular-nums">
                            <span>{nf.format(c.operations)} opération(s)</span>
                            <span className="font-semibold">
                              {new Intl.NumberFormat('fr-FR', { style: 'currency', currency: c.currency, maximumFractionDigits: 0 }).format(c.amount)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          <InactivityReminders />

          <UsersTable />
        </>
      )}
    </div>
  )
}
