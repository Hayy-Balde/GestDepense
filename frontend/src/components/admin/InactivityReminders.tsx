import { useEffect, useMemo, useState } from 'react'
import { Mail, Send, Loader2, CheckCircle2, AlertTriangle } from 'lucide-react'
import { api } from '@/services/api'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

interface Candidate {
  id: string; name: string; email: string; last_active_at: string; days_inactive: number; last_reminder_sent_at: string | null
}
interface CandidatesResponse { days: number; cooldown_days: number; max_per_send: number; total: number; data: Candidate[] }

const PRESETS = [7, 14, 30, 60, 90]
const nf = new Intl.NumberFormat('fr-FR')

/**
 * Relance manuelle par email des comptes qui ne se sont pas connectés depuis
 * un certain nombre de jours.
 */
export function InactivityReminders() {
  const [days, setDays] = useState(14)
  const [custom, setCustom] = useState('')
  const [result, setResult] = useState<CandidatesResponse | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [sending, setSending] = useState(false)
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let cancelled = false
    const run = async () => {
      setLoading(true)
      try {
        const res = await api.get<CandidatesResponse>('/admin/reminders', { params: { days }, offline: false })
        if (cancelled) return
        setResult(res.data)
        setSelected(new Set(res.data.data.map((c) => c.id)))
      } catch {
        if (!cancelled) setResult(null)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    run()
    return () => { cancelled = true }
  }, [days, reload])

  const candidates = useMemo(() => result?.data ?? [], [result])
  const allSelected = candidates.length > 0 && selected.size === candidates.length

  const toggle = (id: string) => setSelected((prev) => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })

  const applyCustom = () => {
    const n = Number.parseInt(custom, 10)
    if (Number.isFinite(n) && n >= 1 && n <= 365) setDays(n)
  }

  const send = async () => {
    setSending(true)
    setFeedback(null)
    try {
      const res = await api.post<{ sent: number; message: string }>(
        '/admin/reminders',
        { days, user_ids: [...selected] },
        { offline: false },
      )
      setFeedback({ type: 'success', message: res.data.message })
      setConfirmOpen(false)
      setReload((r) => r + 1)
    } catch {
      setFeedback({ type: 'error', message: "L'envoi a échoué. Réessayez dans quelques instants." })
    } finally {
      setSending(false)
    }
  }

  return (
    <Card>
      <CardHeader className="gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2"><Mail className="w-5 h-5 text-primary" aria-hidden="true" />Relancer les utilisateurs inactifs</CardTitle>
          <CardDescription>
            Envoie un email chaleureux qui invite à revenir sur l'application. Les comptes non vérifiés, ceux qui ont
            désactivé les emails et ceux relancés depuis moins de {result?.cooldown_days ?? 7} jours sont exclus.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <span className="text-sm font-semibold">Sans connexion depuis</span>
          <div className="flex flex-wrap rounded-xl bg-muted p-1" role="group" aria-label="Nombre de jours sans connexion">
            {PRESETS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => { setDays(d); setCustom('') }}
                aria-pressed={days === d}
                className={cn('px-3 min-h-9 rounded-lg text-sm font-semibold', days === d ? 'bg-card shadow-sm' : 'text-muted-foreground')}
              >
                {d} j
              </button>
            ))}
          </div>
          <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); applyCustom() }}>
            <Input
              type="number" min={1} max={365} inputMode="numeric"
              value={custom} onChange={(e) => setCustom(e.target.value)}
              placeholder="Autre" className="w-24" aria-label="Nombre de jours personnalisé"
            />
            <Button type="submit" variant="secondary" size="sm" disabled={!custom}>OK</Button>
          </form>
        </div>

        {feedback && (
          <p className={cn('flex items-center gap-2 text-sm', feedback.type === 'success' ? 'text-income' : 'text-expense')} role="status">
            {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            {feedback.message}
          </p>
        )}

        {loading && !result ? (
          <p className="text-sm text-muted-foreground py-6 text-center"><Loader2 className="w-4 h-4 animate-spin inline mr-2" />Recherche des comptes inactifs…</p>
        ) : candidates.length === 0 ? (
          <p className="text-sm text-muted-foreground py-6 text-center">Aucun compte à relancer pour {days} jours d'inactivité. 🎉</p>
        ) : (
          <>
            <div className={cn('max-h-80 overflow-y-auto rounded-xl border border-border', loading && 'opacity-60')}>
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-card">
                  <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="px-3 py-2 w-10">
                      <input
                        type="checkbox" checked={allSelected}
                        onChange={() => setSelected(allSelected ? new Set() : new Set(candidates.map((c) => c.id)))}
                        aria-label="Tout sélectionner" className="w-4 h-4 accent-[var(--primary)]"
                      />
                    </th>
                    <th className="px-2 py-2 font-semibold">Utilisateur</th>
                    <th className="px-2 py-2 font-semibold whitespace-nowrap">Inactif depuis</th>
                    <th className="px-2 py-2 font-semibold whitespace-nowrap">Dernière relance</th>
                  </tr>
                </thead>
                <tbody>
                  {candidates.map((c) => (
                    <tr key={c.id} className="border-t border-border">
                      <td className="px-3 py-2">
                        <input
                          type="checkbox" checked={selected.has(c.id)} onChange={() => toggle(c.id)}
                          aria-label={`Relancer ${c.name}`} className="w-4 h-4 accent-[var(--primary)]"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <div className="font-semibold">{c.name}</div>
                        <div className="text-xs text-muted-foreground">{c.email}</div>
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap tabular-nums">{nf.format(c.days_inactive)} j</td>
                      <td className="px-2 py-2 whitespace-nowrap">
                        {c.last_reminder_sent_at ? new Date(c.last_reminder_sent_at).toLocaleDateString('fr-FR') : <span className="text-muted-foreground">Jamais</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                {nf.format(selected.size)} sélectionné(s) sur {nf.format(candidates.length)}
                {result && selected.size > result.max_per_send && ` · ${result.max_per_send} au maximum par envoi`}
              </p>
              <Button onClick={() => setConfirmOpen(true)} disabled={selected.size === 0 || sending}>
                <Send className="w-4 h-4" />
                Envoyer la relance
              </Button>
            </div>
          </>
        )}
      </CardContent>

      <Dialog open={confirmOpen} onOpenChange={(o) => { if (!sending) setConfirmOpen(o) }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Envoyer {nf.format(selected.size)} email(s) de relance ?</DialogTitle>
            <DialogDescription className="pt-1">
              Chaque personne sélectionnée recevra un message personnalisé l'invitant à revenir sur Fin-Track.
              Elle ne pourra pas être relancée à nouveau avant {result?.cooldown_days ?? 7} jours.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 pt-2">
            <Button variant="secondary" onClick={() => setConfirmOpen(false)} disabled={sending}>Annuler</Button>
            <Button onClick={() => { void send() }} disabled={sending}>
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              Envoyer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
