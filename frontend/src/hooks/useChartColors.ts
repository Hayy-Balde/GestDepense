import { useEffect, useState } from 'react'

const NAMES = ['chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5', 'chart-6',
  'border', 'muted-foreground', 'card', 'foreground', 'coin-face', 'coin-edge'] as const
export type ChartColors = Record<(typeof NAMES)[number], string>

function read(): ChartColors {
  const style = getComputedStyle(document.documentElement)
  return Object.fromEntries(NAMES.map((n) => [n, style.getPropertyValue(`--${n}`).trim()])) as ChartColors
}

/**
 * Couleurs du thème pour Recharts, qui ne lit pas les variables CSS partout
 * (docs/DESIGN.md § 8). Recalculées quand la classe `.dark` change.
 */
export function useChartColors(): ChartColors {
  const [colors, setColors] = useState<ChartColors>(read)
  useEffect(() => {
    const observer = new MutationObserver(() => setColors(read()))
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [])
  return colors
}
