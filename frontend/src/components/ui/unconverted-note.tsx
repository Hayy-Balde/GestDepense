/** Signale les devises exclues d'un total faute de taux de change. */
export function UnconvertedNote({ codes }: { codes: string[] }) {
  if (codes.length === 0) return null
  return (
    <p className="text-xs font-semibold text-saving-strong">
      Hors {codes.join(', ')} : aucun taux de change connu (Configuration › Devises).
    </p>
  )
}
