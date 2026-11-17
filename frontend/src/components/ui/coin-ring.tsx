import { useId } from 'react'
import { coinTone, TONE_VAR } from './coinTone'

interface CoinRingProps {
  /** 0 à 100 (borné). */
  value: number
  /** Diamètre en px. */
  size?: number
  /** Libellé accessible complet, ex. « Alimentation : 82 % du budget consommé ». */
  label: string
  /** Texte court au centre (grandes tailles), ex. « RESTE À VIVRE ». */
  caption?: string
  /** 'auto' applique les seuils 70 / 90 % (docs/DESIGN.md § 5.2). */
  tone?: 'auto' | keyof typeof TONE_VAR
  /** La valeur est un « reste » : les seuils s'appliquent à 100 − valeur. */
  inverted?: boolean
  showValue?: boolean
  /** Remplace le pourcentage au centre (ex. « — » quand la valeur est inconnue). */
  centerText?: string
  className?: string
}

/** La pièce : élément signature du design « Sauge & Or ». */
export function CoinRing({
  value, size = 52, label, caption, tone = 'auto', inverted = false, showValue = size >= 120, centerText, className,
}: CoinRingProps) {
  const id = useId()
  const v = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0))
  const colour = TONE_VAR[tone === 'auto' ? coinTone(v, inverted) : tone]
  const r = 90
  const circumference = 2 * Math.PI * r
  const dash = `${(circumference * v) / 100} ${circumference}`
  const large = size >= 120

  return (
    <svg width={size} height={size} viewBox="0 0 220 220" role="img" aria-labelledby={id} className={className} data-tone={tone === 'auto' ? coinTone(v, inverted) : tone}>
      <title id={id}>{label}</title>
      <circle cx="110" cy="110" r="104" fill="var(--coin-face)" stroke="var(--coin-edge)"
        strokeWidth={large ? 5 : 8} strokeDasharray={large ? '3 3.4' : '6 6.8'} />
      <circle cx="110" cy="110" r={r} fill="none" stroke="var(--coin-track)" strokeWidth="12" />
      {/* À 0 %, l'extrémité arrondie dessinerait un point : on n'affiche pas l'arc. */}
      {v > 0 && (
        <circle cx="110" cy="110" r={r} fill="none" stroke={colour} strokeWidth="12"
          strokeLinecap="round" strokeDasharray={dash} transform="rotate(-90 110 110)" className="coin-ring-arc" />
      )}
      <circle cx="110" cy="110" r="72" fill="var(--card)" />
      {showValue && (
        <>
          {caption && (
            <text x="110" y="100" textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--muted-foreground)">{caption}</text>
          )}
          <text x="110" y={caption ? 132 : 122} textAnchor="middle" fontSize="34" fontWeight="800" fill="var(--foreground)">
            {centerText ?? `${Math.round(v)} %`}
          </text>
        </>
      )}
    </svg>
  )
}

/** Logo Fin-Track : la pièce, décorative (le nom est écrit à côté). */
export function CoinMark({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 220 220" aria-hidden="true" className={className}>
      <circle cx="110" cy="110" r="104" fill="var(--coin-face)" stroke="var(--coin-edge)" strokeWidth="10" strokeDasharray="7 7.6" />
      <circle cx="110" cy="110" r="84" fill="none" stroke="var(--coin-track)" strokeWidth="22" />
      <circle cx="110" cy="110" r="84" fill="none" stroke="var(--primary)" strokeWidth="22" strokeLinecap="round"
        strokeDasharray={`${2 * Math.PI * 84 * 0.7} ${2 * Math.PI * 84}`} transform="rotate(-90 110 110)" />
      <circle cx="110" cy="110" r="62" fill="var(--card)" />
    </svg>
  )
}
