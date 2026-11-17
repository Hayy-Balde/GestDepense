/** Seuils de la pièce (docs/DESIGN.md § 5.2). */
export const TONE_VAR = {
  primary: 'var(--primary)',
  saving: 'var(--saving)',
  expense: 'var(--expense)',
} as const

export function coinTone(value: number, inverted = false): keyof typeof TONE_VAR {
  const used = inverted ? 100 - value : value
  if (used >= 90) return 'expense'
  if (used >= 70) return 'saving'
  return 'primary'
}
