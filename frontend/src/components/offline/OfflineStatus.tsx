import { useEffect, useState } from 'react'
import { AlertTriangle, CloudOff, Loader2, RefreshCw, Trash2, CheckCircle2 } from 'lucide-react'
import { format } from 'date-fns'
import { fr } from 'date-fns/locale'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useOfflineStore, type QueuedWrite } from '@/lib/offline/store'
import { discardWrite, flushQueue, retryWrite } from '@/lib/offline/engine'
import { getPath, setPath } from '@/lib/offline/policy'
import { useToastStore } from '@/stores/toastStore'

function formatDate(iso: string): string {
  try {
    return format(new Date(iso), "d MMM 'à' HH:mm", { locale: fr })
  } catch {
    return iso
  }
}

/**
 * État du mode hors ligne : pastille flottante (hors ligne, opérations en
 * attente ou refusées) et fenêtre de suivi. Une opération refusée par l'API
 * peut être corrigée (champs signalés en 422), forcée (conflit 409) ou
 * abandonnée : rien n'est supprimé sans action de l'utilisateur.
 */
export function OfflineStatus() {
  const { online, syncing, queue, servedFromCacheAt, authRequired, downloadedAt } = useOfflineStore()
  const [open, setOpen] = useState(false)
  const toast = useToastStore()

  const pending = queue.filter((w) => w.status === 'pending')
  const rejected = queue.filter((w) => w.status === 'rejected')

  useEffect(() => {
    const onSynced = (event: Event) => {
      const synced = (event as CustomEvent<{ synced: number }>).detail?.synced ?? 0
      toast.success(`${synced} opération${synced > 1 ? 's' : ''} hors ligne synchronisée${synced > 1 ? 's' : ''}.`)
    }
    window.addEventListener('fintrack:synced', onSynced)
    return () => window.removeEventListener('fintrack:synced', onSynced)
  }, [toast])

  // Un nouveau refus pendant la synchronisation ouvre le suivi : l'utilisateur
  // doit décider (corriger, écraser ou abandonner).
  useEffect(
    () =>
      useOfflineStore.subscribe((state, prev) => {
        const count = (q: QueuedWrite[]) => q.filter((w) => w.status === 'rejected').length
        if (count(state.queue) > count(prev.queue)) setOpen(true)
      }),
    [],
  )

  if (online && pending.length === 0 && rejected.length === 0 && !syncing) return null

  const tone = rejected.length > 0
    ? 'bg-expense-soft text-expense border-expense/30'
    : !online
      ? 'bg-[var(--warning-bg)] text-[var(--warning-foreground)] border-[var(--warning)]/40'
      : 'bg-card text-foreground border-border'

  const label = syncing
    ? 'Synchronisation…'
    : rejected.length > 0
      ? `${rejected.length} opération${rejected.length > 1 ? 's' : ''} à revoir`
      : !online
        ? pending.length > 0
          ? `Hors ligne · ${pending.length} en attente`
          : 'Hors ligne'
        : `${pending.length} en attente d'envoi`

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-live="polite"
        className={`fixed right-3 z-40 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] lg:bottom-4 flex items-center gap-2 rounded-full border px-4 h-10 text-sm font-semibold shadow-[0_8px_24px_rgb(30_42_43/0.15)] cursor-pointer ${tone}`}
      >
        {syncing ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : rejected.length > 0 ? (
          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
        ) : (
          <CloudOff className="h-4 w-4" aria-hidden="true" />
        )}
        {label}
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{online ? 'Synchronisation' : 'Vous êtes hors ligne'}</DialogTitle>
            <DialogDescription>
              {online
                ? 'Les opérations saisies sans connexion sont envoyées dans leur ordre de saisie.'
                : `Vous pouvez continuer à utiliser l'application : vos saisies sont gardées sur cet appareil et envoyées au retour du réseau. ${
                    downloadedAt || servedFromCacheAt
                      ? `Données téléchargées le ${formatDate((downloadedAt ?? servedFromCacheAt)!)}.`
                      : ''
                  }`}
            </DialogDescription>
          </DialogHeader>

          {!online && (
            <p className="rounded-xl bg-muted px-4 py-3 text-xs text-muted-foreground">
              Listes et soldes tiennent compte de vos saisies en attente. Les statistiques, tableaux de bord et
              rapports restent ceux du dernier téléchargement. Mot de passe, double authentification, sessions et
              photo de profil demandent une connexion.
            </p>
          )}

          {authRequired && (
            <p className="rounded-xl bg-[var(--warning-bg)] px-4 py-3 text-sm text-[var(--warning-foreground)]">
              Votre session a expiré : reconnectez-vous pour envoyer les opérations en attente. Elles sont conservées.
            </p>
          )}

          {rejected.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-expense">Refusées par le serveur</h3>
              {rejected.map((write) => (
                <RejectedWrite key={write.id} write={write} />
              ))}
            </section>
          )}

          {pending.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">En attente d'envoi ({pending.length})</h3>
              <ul className="divide-y divide-border rounded-xl border border-border">
                {pending.map((write) => (
                  <li key={write.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{write.label}</p>
                      <p className="text-xs text-muted-foreground">
                        Saisie le {formatDate(write.createdAt)}
                        {write.error ? ` · dernier essai : ${write.error.message}` : ''}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Abandonner : ${write.label}`}
                      onClick={() => void discardWrite(write.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {pending.length === 0 && rejected.length === 0 && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <CheckCircle2 className="h-4 w-4 text-income" aria-hidden="true" /> Aucune opération en attente.
            </p>
          )}

          {pending.length > 0 && (
            <div className="flex justify-end">
              <Button variant="secondary" size="sm" disabled={syncing} onClick={() => void flushQueue()}>
                <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} /> Réessayer maintenant
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}

function RejectedWrite({ write }: { write: QueuedWrite }) {
  const error = write.error
  const fieldErrors = Object.entries(error?.errors ?? {})
  // Seuls les champs saisis au clavier (montant, libellé, date…) se corrigent
  // ici ; une référence invalide (`category_id`, compte supprimé…) n'a pas de
  // sens en saisie libre : il faut réessayer plus tard ou abandonner.
  const editable = fieldErrors.filter(([path]) => {
    if (/(^|\.)[a-z]+_id$/.test(path)) return false
    const value = getPath(write.data, path)
    return value === undefined || ['string', 'number'].includes(typeof value)
  })
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(editable.map(([path]) => [path, String(getPath(write.data, path) ?? '')])),
  )
  const isConflict = error?.status === 409 && error.code === 'conflict'

  const resendCorrected = () => {
    const data = editable.reduce<unknown>((acc, [path]) => {
      const original = getPath(write.data, path)
      const raw = values[path] ?? ''
      const value = typeof original === 'number' && raw.trim() !== '' && !Number.isNaN(Number(raw)) ? Number(raw) : raw
      return setPath(acc, path, value)
    }, write.data)
    void retryWrite(write.id, { data })
  }

  return (
    <div className="space-y-3 rounded-xl border border-expense/30 bg-expense-soft/40 px-4 py-3 text-sm">
      <div>
        <p className="font-medium">{write.label}</p>
        <p className="text-xs text-muted-foreground">Saisie le {formatDate(write.createdAt)}</p>
        <p className="mt-1 text-expense">{error?.message ?? 'Refusée par le serveur.'}</p>
      </div>

      {isConflict && (
        <p className="text-xs text-muted-foreground">
          Écraser remplace la version du serveur par votre saisie hors ligne. Abandonner conserve la version du serveur.
        </p>
      )}

      {fieldErrors.length > 0 && editable.length === 0 && (
        <p className="text-xs text-muted-foreground">
          Un élément lié (catégorie, compte, caisse) n'existe plus ou a changé : abandonnez cette opération puis saisissez-la à nouveau.
        </p>
      )}

      {editable.length > 0 && (
        <div className="space-y-2">
          {editable.map(([path, messages]) => (
            <label key={path} className="block">
              <span className="text-xs font-medium">{messages[0] ?? path}</span>
              <input
                className="mt-1 h-10 w-full rounded-lg border border-input bg-card px-3 text-sm"
                value={values[path] ?? ''}
                onChange={(e) => setValues((v) => ({ ...v, [path]: e.target.value }))}
                aria-label={path}
              />
            </label>
          ))}
        </div>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={() => void discardWrite(write.id)}>
          Abandonner
        </Button>
        {isConflict ? (
          <Button variant="danger" size="sm" onClick={() => void retryWrite(write.id, { force: true })}>
            Écraser
          </Button>
        ) : editable.length > 0 ? (
          <Button size="sm" onClick={resendCorrected}>
            Corriger et renvoyer
          </Button>
        ) : (
          <Button variant="secondary" size="sm" onClick={() => void retryWrite(write.id)}>
            Réessayer
          </Button>
        )}
      </div>
    </div>
  )
}
