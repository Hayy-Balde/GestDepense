import { CloudOff } from 'lucide-react'
import { OFFLINE_FLAG } from '@/lib/offline/local'

/** Pastille « En attente » des lignes saisies hors ligne, pas encore envoyées. */
export function PendingBadge({ row }: { row: object }) {
  if (!(row as Record<string, unknown>)[OFFLINE_FLAG]) return null
  return (
    <span
      className="ml-2 inline-flex items-center gap-1 rounded-full bg-[var(--warning-bg)] px-2 py-0.5 align-middle text-[11px] font-semibold text-[var(--warning-foreground)]"
      title="Saisie hors ligne : sera envoyée au retour de la connexion"
    >
      <CloudOff className="h-3 w-3" aria-hidden="true" /> En attente
    </span>
  )
}
