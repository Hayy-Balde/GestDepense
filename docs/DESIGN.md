# Design « Sauge & Or » — guide d'implémentation

Ce guide décrit comment appliquer au frontend (`frontend/`) la direction
visuelle retenue : **Sauge & Or**, épurée et douce, organisée autour d'un
élément signature, **la pièce**.

Maquettes de référence : canevas « Fin-Track — Nouveau design »
(<https://claude.ai/artifact/6s54wXKpQFwuZWFSZPXz7t>), artboards
*Tableau de bord — Sauge & Or*, *Mobile — clair* et *Système visuel — la
pièce*. Les autres artboards (Bleu nuit, écrans incomplets) ne font pas
partie de la direction retenue.

---

## 1. Principes

1. **Le calme d'abord.** Fond sable, cartes blanches, aucune bordure épaisse,
   ombres à peine perceptibles. L'œil va aux montants, pas au décor.
2. **Une seule couleur d'action** : la sauge. Tout bouton principal, lien,
   élément actif ou progression positive est sauge.
3. **Le sens par la couleur ET par un second signal.** Revenus, dépenses et
   épargne ont chacun une couleur, toujours doublée d'un signe (`+`, `−`), d'une
   flèche ou d'un libellé.
4. **La pièce porte les montants qui comptent** : solde, budgets, objectifs
   d'épargne. Elle n'est jamais décorative ailleurs.
5. **Des chiffres alignés.** Tous les montants utilisent des chiffres
   tabulaires, pour qu'ils s'alignent en colonne.

---

## 2. Jetons de design (tokens)

Le thème repose déjà sur des variables CSS (`--background`, `--primary`…)
dans `frontend/src/styles/globals.css`, avec une classe `.dark` posée par
`uiStore`. **On garde ces noms** pour ne pas casser les composants existants,
on change leurs valeurs et on ajoute des jetons sémantiques.

### 2.1 Palette

| Jeton | Clair | Sombre | Rôle |
|---|---|---|---|
| `--background` | `#F6F4EF` sable | `#131313` | Fond de l'application |
| `--surface-subtle` | `#FBFAF7` | `#171717` | Barre latérale, champs |
| `--card` | `#FFFFFF` | `#1C1C1C` | Cartes |
| `--foreground` | `#1E2A2B` encre | `#EDEDED` | Texte principal |
| `--muted-foreground` | `#5E6B6A` | `#A3A3A3` | Texte secondaire |
| `--border` | `#E4DED3` | `#2A2A2A` | Bordures, séparateurs |
| `--primary` | `#2F6F5E` sauge | `#7FAF9D` | Action, lien, progression |
| `--primary-hover` | `#24574A` | `#93C0AF` | Survol, texte sur fond sauge doux |
| `--primary-foreground` | `#FFFFFF` | `#101010` | Texte sur bouton sauge |
| `--primary-soft` | `#DCEAE3` | `#24302C` | Élément actif, badge revenu |
| `--income` | `#2F6F5E` | `#8FC0AD` | Montants entrants |
| `--expense` | `#A24A28` terre cuite | `#EFA889` | Montants sortants, dépassement |
| `--expense-soft` | `#F6E2D8` | `#3A2620` | Fond des pastilles de dépense |
| `--saving` | `#8A6A28` | `#D9B76E` | Épargne, état « vigilance » |
| `--saving-soft` | `#F3E7CC` | `#2A2618` | Fond épargne, encarts « astuce » |
| `--saving-strong` | `#6B5320` | `#D9B76E` | Texte posé sur `--saving-soft` (le doré simple n'y atteint que 4,1:1) |
| `--coin-edge` | `#C9A45C` or | `#D9B76E` | Tranche crénelée de la pièce (décor) |
| `--coin-face` | `#FBF5E6` | `#26231C` | Face de la pièce |
| `--coin-track` | `#EFE7D6` | `#2E2E2E` | Partie vide de l'anneau |

`--coin-edge` est purement décoratif : ne jamais l'utiliser pour du texte.

### 2.2 Contrastes vérifiés (WCAG AA ≥ 4,5:1)

| Paire | Ratio |
|---|---|
| Encre sur sable | 13,4:1 |
| Texte secondaire sur sable / sur blanc | 5,0:1 / 5,5:1 |
| Blanc sur bouton sauge | 5,9:1 |
| Sauge foncée sur sauge douce | 6,7:1 |
| Terre cuite sur blanc / sur terre douce | 5,9:1 / 4,7:1 |
| Or texte (`#8A6A28`) sur blanc | 5,0:1 |
| Sombre : texte sur fond / secondaire sur carte | 15,9:1 / 6,8:1 |
| Sombre : dépense sur carte / texte sur bouton sauge | 8,6:1 / 7,7:1 |
| Sombre : revenu sur carte / texte actif sur pastille sauge | 8,4:1 / 6,8:1 |

Toute nouvelle couleur de texte doit être vérifiée de la même façon.

### 2.3 Code à appliquer — `frontend/src/styles/globals.css`

Remplacer les blocs `:root` et `.dark` par :

```css
:root {
  --background: #F6F4EF;
  --surface-subtle: #FBFAF7;
  --foreground: #1E2A2B;
  --card: #FFFFFF;
  --card-foreground: #1E2A2B;
  --popover: #FFFFFF;
  --popover-foreground: #1E2A2B;

  --primary: #2F6F5E;
  --primary-hover: #24574A;
  --primary-foreground: #FFFFFF;
  --primary-soft: #DCEAE3;

  --secondary: #F3EFE7;
  --secondary-foreground: #1E2A2B;
  --muted: #F3EFE7;
  --muted-foreground: #5E6B6A;
  --accent: #C9A45C;
  --accent-foreground: #1E2A2B;

  --income: #2F6F5E;
  --income-soft: #DCEAE3;
  --expense: #A24A28;
  --expense-soft: #F6E2D8;
  --saving: #8A6A28;
  --saving-soft: #F3E7CC;

  --coin-edge: #C9A45C;
  --coin-face: #FBF5E6;
  --coin-track: #EFE7D6;

  /* Compatibilité avec les noms existants */
  --destructive: #A24A28;
  --destructive-foreground: #FFFFFF;
  --destructive-bg: #F6E2D8;
  --destructive-border: #E9C3B2;
  --success: #2F6F5E;
  --success-foreground: #FFFFFF;
  --success-bg: #DCEAE3;
  --warning: #8A6A28;
  --warning-foreground: #4A3D1C;
  --warning-bg: #F3E7CC;

  --border: #E4DED3;
  --input: #E4DED3;
  --ring: #2F6F5E;
  --radius: 1rem;

  /* Graphiques : revenus, dépenses, épargne, puis teintes neutres */
  --chart-1: #2F6F5E;
  --chart-2: #D9A08A;
  --chart-3: #C9A45C;
  --chart-4: #6E9C8D;
  --chart-5: #B9C4C1;
  --chart-6: #8A6A28;

  --shadow-soft: 0 1px 2px rgb(30 42 43 / 0.04), 0 12px 32px rgb(30 42 43 / 0.05);
}

.dark {
  /* Graphite neutre : surfaces grises sans teinte, la sauge reste en accent. */
  --background: #131313;
  --surface-subtle: #171717;
  --foreground: #EDEDED;
  --card: #1C1C1C;
  --card-foreground: #EDEDED;
  --popover: #222222;
  --popover-foreground: #EDEDED;

  --primary: #7FAF9D;
  --primary-hover: #93C0AF;
  --primary-foreground: #101010;
  --primary-soft: #24302C;

  --secondary: #242424;
  --secondary-foreground: #EDEDED;
  --muted: #242424;
  --muted-foreground: #A3A3A3;
  --accent: #D9B76E;
  --accent-foreground: #131313;

  --income: #8FC0AD;
  --income-soft: #24302C;
  --expense: #EFA889;
  --expense-soft: #3A2620;
  --saving: #D9B76E;
  --saving-soft: #2A2618;
  --saving-strong: #D9B76E;

  --coin-edge: #D9B76E;
  --coin-face: #26231C;
  --coin-track: #2E2E2E;

  --destructive: #EFA889;
  --destructive-foreground: #131313;
  --destructive-bg: #3A2620;
  --destructive-border: #5A3A2E;
  --success: #8FC0AD;
  --success-foreground: #131313;
  --success-bg: #24302C;
  --warning: #D9B76E;
  --warning-foreground: #131313;
  --warning-bg: #2A2618;

  --border: #2A2A2A;
  --input: #333333;
  --ring: #93C0AF;

  --chart-1: #8FC0AD;
  --chart-2: #EFA889;
  --chart-3: #D9B76E;
  --chart-4: #6E8F84;
  --chart-5: #4A4A4A;
  --chart-6: #B8954F;

  --shadow-soft: 0 0 0 1px #2A2A2A;
  --nav-bar: #1E1E1E;
  --nav-bar-foreground: #A3A3A3;
  --nav-bar-hover: #EDEDED;

  --scrollbar: #333333;
  --scrollbar-hover: #474747;
  --shimmer-base: #222222;
  --shimmer-highlight: #2A2A2A;
}
```

Dans le bloc `@theme`, exposer ces jetons comme utilitaires Tailwind (pour
écrire `bg-primary`, `text-expense`… au lieu de couleurs en dur) et remplacer
la police :

```css
@theme inline {
  --color-background: var(--background);
  --color-surface-subtle: var(--surface-subtle);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-border: var(--border);
  --color-primary: var(--primary);
  --color-primary-hover: var(--primary-hover);
  --color-primary-foreground: var(--primary-foreground);
  --color-primary-soft: var(--primary-soft);
  --color-income: var(--income);
  --color-income-soft: var(--income-soft);
  --color-expense: var(--expense);
  --color-expense-soft: var(--expense-soft);
  --color-saving: var(--saving);
  --color-saving-soft: var(--saving-soft);
  --color-coin-edge: var(--coin-edge);

  --font-sans: 'Manrope', system-ui, -apple-system, sans-serif;

  --radius-lg: 0.875rem;  /* 14 px : champs, pastilles */
  --radius-xl: 1.25rem;   /* 20 px : cartes secondaires */
  --radius-2xl: 1.75rem;  /* 28 px : cartes principales */

  --shadow-card: var(--shadow-soft);
}
```

Il n'y a plus d'échelle numérique (`primary-50…900`, indigo, violet) : seuls
les jetons sémantiques ci-dessus existent. Les barres de navigation mobile
ajoutent `--nav-bar`, `--nav-bar-foreground` et `--nav-bar-hover` (§ 7.2).

---

## 3. Typographie

- **Police** : Manrope (400, 500, 600, 700, 800). Dans `frontend/index.html` :

  ```html
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap" rel="stylesheet">
  ```

- **Chiffres tabulaires** sur tout le corps de l'application :

  ```css
  body { font-family: var(--font-sans); font-variant-numeric: tabular-nums; }
  ```

| Usage | Taille | Graisse | Interligne / approche |
|---|---|---|---|
| Montant héros (solde) | 44 px (32 px mobile) | 800 | 1 ; `letter-spacing: -0.03em` |
| Titre de page | 30 px (22 px mobile) | 800 | `-0.02em` |
| Titre de carte | 19 px (16 px mobile) | 800 | — |
| Montant de carte | 24 px | 800 | — |
| Texte courant | 15 px | 500–600 | 1,6 |
| Libellé secondaire | 13–14 px | 600 | couleur `muted-foreground` |
| Micro-libellé (dans la pièce) | 13 px | 700 | majuscules |

Jamais de texte sous 12 px.

---

## 4. Formes, espacements, ombres

- **Rayons** : 28 px cartes principales, 20–22 px cartes secondaires,
  14–16 px champs / pastilles / icônes, `999px` boutons et badges.
- **Espacements** : grille de 4 px. Padding de carte 28–32 px (20–24 px
  mobile), écart entre cartes 24 px, entre sections 28 px.
- **Ombres** : uniquement `--shadow-soft` sur la carte héros. Les autres cartes
  n'ont ni ombre ni bordure : elles se détachent par le blanc sur sable.
- **Cibles tactiles** : 44 × 44 px minimum (boutons 46 px de haut).
- **Animations** : 150–250 ms, `ease-out` ; l'anneau de la pièce s'anime de 0
  à sa valeur en 600 ms au chargement. Tout est désactivé sous
  `prefers-reduced-motion: reduce`.

---

## 5. L'élément signature : la pièce

### 5.1 Anatomie

1. **Tranche crénelée** — cercle extérieur, face `--coin-face`, contour
   `--coin-edge` en pointillé serré (`stroke-dasharray`), qui évoque le bord
   d'une pièce.
2. **Anneau** — piste `--coin-track`, arc coloré proportionnel à la valeur,
   extrémités arrondies, départ à midi.
3. **Centre** — face unie (`--card`) portant un libellé et la valeur.

### 5.2 États (seuils)

| Valeur | État | Couleur de l'arc |
|---|---|---|
| < 70 % | Serein | `--primary` |
| 70 – 89 % | Vigilance | `--saving` |
| ≥ 90 % | Atteint / dépassé | `--expense` |

Pour un **budget**, la valeur est le pourcentage consommé. Pour le **solde**
(« reste à vivre »), c'est le pourcentage restant : l'état s'inverse (moins de
10 % restant = terre cuite). Le pourcentage est toujours écrit en clair à côté
ou au centre de la pièce : la couleur n'est jamais le seul signal.

### 5.3 Où l'utiliser

| Écran | Taille | Valeur |
|---|---|---|
| Tableau de bord — héros | 220 px (180 px mobile) | Reste à vivre du mois |
| Tableau de bord — budgets | 52 px | % consommé par catégorie |
| Budgets | 96 px en tête, 52 px par catégorie | % consommé |
| Épargne | 72 px par objectif | % de l'objectif atteint |
| Logo / favicon | 36 px | décoratif, sans valeur |

**Reste à vivre** = `1 − dépenses du mois ÷ budget total du mois` s'il existe
un budget ; sinon `(revenus − dépenses) ÷ revenus`. Borné entre 0 et 100 %.
Les valeurs viennent de `GET /dashboard` (`total_incomes`, `total_expenses`) et
`GET /budgets/by-category` ; elles sont déjà converties dans la devise du profil.

### 5.4 Composant — `frontend/src/components/ui/coin-ring.tsx`

```tsx
import { useId } from 'react'

type CoinTone = 'auto' | 'primary' | 'saving' | 'expense'

interface CoinRingProps {
  /** 0 à 100 (borné). */
  value: number
  /** Diamètre en px. */
  size?: number
  /** Libellé accessible complet, ex. « Alimentation : 82 % du budget consommé ». */
  label: string
  /** Texte court au centre (grandes tailles seulement), ex. « RESTE À VIVRE ». */
  caption?: string
  /** 'auto' applique les seuils 70/90 ; `inverted` pour une valeur « restante ». */
  tone?: CoinTone
  inverted?: boolean
  showValue?: boolean
}

const TONE_VAR = {
  primary: 'var(--primary)',
  saving: 'var(--saving)',
  expense: 'var(--expense)',
} as const

function autoTone(value: number, inverted: boolean): keyof typeof TONE_VAR {
  const used = inverted ? 100 - value : value
  if (used >= 90) return 'expense'
  if (used >= 70) return 'saving'
  return 'primary'
}

export function CoinRing({
  value, size = 52, label, caption, tone = 'auto', inverted = false, showValue = size >= 120,
}: CoinRingProps) {
  const id = useId()
  const v = Math.max(0, Math.min(100, value))
  const colour = TONE_VAR[tone === 'auto' ? autoTone(v, inverted) : tone]
  // Géométrie exprimée dans un repère de 220 unités, mis à l'échelle par viewBox.
  const r = 90
  const circumference = 2 * Math.PI * r
  const dash = `${(circumference * v) / 100} ${circumference}`

  return (
    <svg width={size} height={size} viewBox="0 0 220 220" role="img" aria-labelledby={id}>
      <title id={id}>{label}</title>
      <circle cx="110" cy="110" r="104" fill="var(--coin-face)" stroke="var(--coin-edge)"
        strokeWidth={size >= 120 ? 5 : 8} strokeDasharray={size >= 120 ? '3 3.4' : '6 6.8'} />
      <circle cx="110" cy="110" r={r} fill="none" stroke="var(--coin-track)" strokeWidth="12" />
      <circle cx="110" cy="110" r={r} fill="none" stroke={colour} strokeWidth="12"
        strokeLinecap="round" strokeDasharray={dash} transform="rotate(-90 110 110)"
        className="coin-ring-arc" />
      <circle cx="110" cy="110" r="72" fill="var(--card)" />
      {showValue && (
        <>
          {caption && (
            <text x="110" y="100" textAnchor="middle" fontSize="13" fontWeight="700"
              fill="var(--muted-foreground)">{caption}</text>
          )}
          <text x="110" y={caption ? 132 : 122} textAnchor="middle" fontSize="34" fontWeight="800"
            fill="var(--foreground)">{Math.round(v)} %</text>
        </>
      )}
    </svg>
  )
}
```

Animation (dans `globals.css`) :

```css
.coin-ring-arc { transition: stroke-dasharray 600ms ease-out; }
@media (prefers-reduced-motion: reduce) { .coin-ring-arc { transition: none; } }
```

Utilisation :

```tsx
<CoinRing value={62} size={220} inverted caption="RESTE À VIVRE"
  label="Reste à vivre : 62 % du budget du mois" />

<CoinRing value={row.percentage_used} label={`${row.category.name} : ${row.percentage_used} % du budget consommé`} />
```

Ajouter un test (`coin-ring.test.tsx`) : bornage 0–100, seuils 70/90, mode
`inverted`, présence du `<title>` accessible.

---

## 6. Composants de base

### 6.1 `Button` (`components/ui/button.tsx`)

Variantes du composant :

```tsx
const baseStyle =
  'inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-colors ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 ' +
  'focus-visible:ring-offset-[var(--background)] disabled:opacity-50 disabled:pointer-events-none cursor-pointer'

const variants = {
  primary: 'bg-primary text-primary-foreground hover:bg-primary-hover',
  secondary: 'bg-card text-foreground border border-border hover:bg-muted',
  danger: 'bg-expense text-white hover:opacity-90',
  ghost: 'bg-transparent text-foreground hover:bg-muted',
}

const sizes = {
  default: 'h-[46px] px-5 text-[15px]',
  sm: 'h-10 px-4 text-sm',
  lg: 'h-12 px-6 text-base',
  icon: 'h-11 w-11 p-0',
  'icon-sm': 'h-10 w-10 p-0',
}
```

### 6.2 Autres composants

| Composant | Règle |
|---|---|
| `Card` | `bg-card rounded-[28px] p-7`, sans bordure ni ombre (sauf héros : `shadow-card`) |
| `Badge` | `rounded-full px-3.5 py-2 text-[13px] font-bold` ; variantes `income` (`bg-income-soft text-primary-hover`), `expense` (`bg-expense-soft text-expense`), `saving` (`bg-saving-soft text-saving-strong`), `neutral` (`bg-muted text-muted-foreground`) |
| `Input` / `select` | `h-[46px] rounded-[14px] border border-border bg-surface-subtle px-4 font-semibold`, focus `ring-2 ring-[var(--ring)]` ; libellé visible au-dessus, erreur en dessous |
| `Progress` (caisses) | piste `bg-primary-soft` 10 px, barre `bg-primary` ; ≥ 85 % : barre `bg-expense` |
| `Dialog` | `rounded-[28px]`, fond `bg-card`, voile `rgb(30 42 43 / 0.35)` |
| Pastille d'opération | carré 42 px, `rounded-[14px]`, fond `*-soft`, initiale ou icône en couleur pleine |
| Montant | composant `<Amount value currency kind>` : signe `+`/`−` explicite, couleur `income`/`expense`, `font-extrabold`, devise en plus petit et en `muted-foreground` |

Icônes : Lucide uniquement, trait 1,8, 20 px ; aucune émoji comme icône
(les catégories utilisent déjà `resolveIcon`).

---

## 7. Mise en page

### 7.1 Bureau (≥ 1024 px)

- **Barre latérale** (`components/layout/Sidebar.tsx`) : 272 px, fond
  `surface-subtle`, bordure droite `border`. Logo pièce + « Fin-Track ».
  Élément actif : `bg-primary-soft text-primary-hover font-bold rounded-[14px]`.
  En bas, encart « Astuce » (`bg-saving-soft`).
- **En-tête de page** : mois en `muted-foreground` 14 px, titre 30 px ; à droite
  « Nouveau revenu » (secondaire) et « Nouvelle dépense » (primaire).
- **Contenu** : `padding: 32px 40px 48px`, sections en `flex-wrap` (héros 2/3 +
  trois tuiles 1/3 ; graphique 3/5 + budgets 2/5 ; opérations 3/5 + caisses 2/5).

### 7.2 Mobile (< 768 px)

- Barre latérale masquée ; **barre de navigation flottante** en bas
  (`components/layout/MobileNav.tsx`) : fond encre `bg-nav-bar` (`--nav-bar`
  `#1E2A2B`, texte inactif `--nav-bar-foreground` `#A9B7B3`, 7,2:1), rayon 26 px,
  4 entrées (Accueil, Opérations, Budgets, Profil) ; l'entrée active est une
  pastille sauge.
- Héros : pièce 180 px centrée, solde dessous, puis tuiles Revenus/Dépenses.
- **Actions rapides** : grille de 4 boutons de 72 px (Dépense en sauge plein,
  Revenu, Transfert, Épargner).

### 7.3 Mode sombre

Les jetons `.dark` (§ 2.3) suffisent si aucun composant n'utilise de couleur
en dur. Direction **graphite neutre** (choisie le 17 novembre 2026, à la place
d'un premier sombre à dominante vert-bleu jugé trop vert) : surfaces grises
sans teinte (`#131313` → `#1C1C1C`), la sauge désaturée `#7FAF9D` ne sert
qu'aux actions, à l'élément actif, aux revenus et à l'anneau de la pièce. La
pièce garde sa tranche dorée ; la barre de navigation mobile passe en
`#1E1E1E` avec une bordure `border`.

---

## 8. Graphiques (Recharts)

- Revenus : `var(--chart-1)` trait 3 px + aire en dégradé 16 % → 0 %.
- Dépenses : `var(--chart-2)` trait 3 px, sans aire.
- Grille horizontale seulement, `var(--border)` à 1 px ; pas d'axe Y visible,
  valeurs dans l'infobulle.
- Dernier point marqué d'une **petite pièce** (cercle `--coin-face`, contour
  `--coin-edge` 2,5 px).
- Répartition par catégorie : couleurs des catégories de l'utilisateur, jamais
  plus de 6 parts (regrouper le reste en « Autres »).
- Recharts ne lit pas les variables CSS dans tous ses attributs : passer par
  `getComputedStyle(document.documentElement).getPropertyValue('--chart-1')`
  dans un hook `useChartColors()` recalculé au changement de thème.

---

## 9. Plan de migration

État actuel mesuré : **563 classes de couleur Tailwind en dur dans 40
fichiers** (`red-*`, `indigo-*`, `emerald-*`, `amber-*`…) et **125 couleurs
hexadécimales** dans le code. Elles ne suivront ni la nouvelle palette ni le
mode sombre tant qu'elles ne sont pas remplacées.

### 9.1 Table de correspondance

| En dur aujourd'hui | Remplacer par |
|---|---|
| `bg-indigo-600`, `bg-indigo-500` | `bg-primary` |
| `hover:bg-indigo-700` | `hover:bg-primary-hover` |
| `text-indigo-*`, `ring-indigo-*` | `text-primary`, `ring-[var(--ring)]` |
| `bg-indigo-50/100`, `bg-indigo-500/10` | `bg-primary-soft` |
| `text-red-*`, `text-rose-*` (montants) | `text-expense` |
| `bg-red-50/100`, `bg-red-500/10` | `bg-expense-soft` |
| `text-red-*` (erreurs de formulaire) | `text-[var(--destructive)]` |
| `text-green-*`, `text-emerald-*` | `text-income` |
| `bg-green-*`/`bg-emerald-*` clairs | `bg-income-soft` |
| `text-amber-*`, `text-orange-*` | `text-saving` |
| `bg-amber-50/100` | `bg-saving-soft` |
| `text-gray-500/600`, `text-slate-*` | `text-muted-foreground` |
| `bg-gray-50/100` | `bg-muted` |
| `border-gray-*` | `border-border` |
| `bg-gradient-*`, `from-*`/`to-*` | supprimer (aplats uniquement) |

Lister les occurrences restantes :

```bash
cd frontend && grep -rnoE "(bg|text|border|ring|from|to|via)-(indigo|violet|purple|blue|emerald|green|red|rose|amber|orange|gray|slate)-[0-9]{2,3}" src | grep -v "\.test\."
```

```bash
cd frontend && grep -rnoE "#[0-9A-Fa-f]{6}" src --include="*.tsx" | grep -v "\.test\."
```

Les hexadécimaux des **catégories** et des **comptes** sont des données
choisies par l'utilisateur : ils restent tels quels.

### 9.2 Ordre de livraison (une PR par lot)

| Lot | Contenu | Fichiers principaux |
|---|---|---|
| 1. Fondations | Jetons, `@theme inline`, Manrope, chiffres tabulaires | `globals.css`, `index.html` |
| 2. Composants de base | `Button`, `Card`, `Badge`, `Input`, `Dialog`, `Progress`, `CoinRing` (+ test), `Amount` | `components/ui/*` |
| 3. Mise en page | Barre latérale, en-tête, navigation mobile, écran de verrouillage | `components/layout/*` |
| 4. Tableau de bord | Héros pièce, tuiles, fil de trésorerie, budgets, opérations, caisses | `pages/DashboardPage.tsx` |
| 5. Pages métier | Dépenses, Revenus, Comptes, Caisses, Budgets (pièces), Épargne (pièces), Abonnements, Dettes, Factures | `pages/*`, `components/<domaine>/*` |
| 6. Authentification et tutoriel | Connexion, inscription, vérification, `/bienvenue` | `pages/auth/*`, `OnboardingPage.tsx` |
| 7. Nettoyage | Supprimer les échelles indigo/violet de `@theme`, les dégradés, vérifier le grep à zéro | `globals.css` |

Chaque lot doit passer `npm run lint`, `npm test` et `npm run build`, et être
vérifié en clair **et** en sombre, à 375 px et 1440 px.

### 9.3 État (17 novembre 2026)

Les sept lots sont livrés. Le grep du § 9.1 ne remonte plus que des données
(couleurs de catégories et de comptes, logo Google, fond blanc du QR code).
Écarts assumés par rapport à ce guide :

- Tableau de bord : le dernier bloc montre la répartition par catégorie (barres)
  plutôt que la liste des caisses, déjà résumée dans une tuile.
- Épargne : la pièce reste dorée jusqu'à l'objectif puis passe en sauge ; les
  seuils 70 / 90 % ne s'appliquent qu'aux budgets.
- Navigation mobile : cinq entrées (Accueil, Dépenses, Revenus, Budgets, Plus)
  au lieu de quatre, pour garder l'accès direct aux revenus.

Reste à faire (hors migration des couleurs) : voir les cases non cochées du § 10.

---

## 10. Critères d'acceptation

- [x] Plus aucune classe de couleur Tailwind en dur hors données utilisateur
      (grep du § 9.1 vide).
- [x] Toutes les paires texte/fond des jetons ≥ 4,5:1 (§ 2.2).
- [ ] Revenus/dépenses distingués par couleur **et** signe `+`/`−` — fait sur
      le tableau de bord, la recherche et la fenêtre des lignes (`Amount`) ;
      les listes des pages métier affichent encore des montants sans signe.
- [x] La pièce affiche son pourcentage en clair (au centre ou à côté) et porte
      un libellé accessible (`<title>`).
- [ ] Cibles tactiles ≥ 44 px — vrai pour les composants de base, la mise en
      page et le tableau de bord ; pas audité bouton par bouton dans les
      formulaires métier. Focus clavier visible partout (anneau sauge) : fait.
- [ ] Aucune émoji utilisée comme icône d'interface — restent : moyens de
      paiement (`PAYMENT_METHOD_ICONS`), filtres de `ExpenseList`, titres de
      dialogues d'épargne, et les icônes de caisses / objectifs **stockées en
      base** sous forme d'émoji (migration de données à prévoir vers les noms
      Lucide de `iconMap`).
- [x] `prefers-reduced-motion` respecté : CSS global + `MotionConfig
      reducedMotion="user"` pour framer-motion (`main.tsx`).
- [x] Aucun défilement horizontal de la page à 375 px (15 pages vérifiées).
- [x] Mode sombre complet ; seuls fonds blancs volontaires : QR code et
      pastille des interrupteurs.
- [x] Montants alignés (chiffres tabulaires, réglés sur `body`).
