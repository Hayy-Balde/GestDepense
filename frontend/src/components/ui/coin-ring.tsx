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

/**
 * Logo Fin-Track : la pièce. Sans `value`, elle est décorative (le nom est
 * écrit à côté). Avec `value`, l'arc et le chiffre central montrent la
 * consommation du budget du mois, avec les seuils 70 / 90 % de la page Budgets.
 */
export function CoinMark({ size = 36, className, value, label }: {
  size?: number
  className?: string
  /** Pourcentage consommé (peut dépasser 100). */
  value?: number | null
  /** Libellé accessible, requis dès que `value` est fourni. */
  label?: string
}) {
  const id = useId()
  const circumference = 2 * Math.PI * 84
  const hasValue = value !== undefined && value !== null && Number.isFinite(value)
  const pct = hasValue ? Math.max(0, Math.round(value)) : null
  const arc = pct === null ? 70 : Math.min(100, pct)
  const colour = pct === null ? 'var(--primary)' : TONE_VAR[coinTone(arc)]

  return (
    <svg
      width={size} height={size} viewBox="0 0 220 220" className={className}
      {...(pct === null ? { 'aria-hidden': true } : { role: 'img', 'aria-labelledby': id })}
    >
      {pct !== null && <title id={id}>{label ?? `${pct} %`}</title>}
      <circle cx="110" cy="110" r="104" fill="var(--coin-face)" stroke="var(--coin-edge)" strokeWidth="10" strokeDasharray="7 7.6" />
      <circle cx="110" cy="110" r="84" fill="none" stroke="var(--coin-track)" strokeWidth="22" />
      {arc > 0 && (
        <circle cx="110" cy="110" r="84" fill="none" stroke={colour} strokeWidth="22" strokeLinecap="round"
          strokeDasharray={`${(circumference * arc) / 100} ${circumference}`} transform="rotate(-90 110 110)"
          className={pct === null ? undefined : 'coin-ring-arc'} />
      )}
      <circle cx="110" cy="110" r="62" fill="var(--card)" />
      {pct !== null && (
        <text x="110" y="110" textAnchor="middle" dominantBaseline="central" fontWeight="800" fill="var(--foreground)"
          fontSize={pct >= 100 ? 54 : 66}>
          {pct}<tspan fontSize={pct >= 100 ? 34 : 40} dx="2">%</tspan>
        </text>
      )}
    </svg>
  )
}
