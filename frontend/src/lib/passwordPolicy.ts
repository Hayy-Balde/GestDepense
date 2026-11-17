/**
 * Règle de mot de passe — miroir exact de celle du serveur
 * (`Password::min(12)->letters()->mixedCase()->numbers()->symbols()`).
 * Afficher une règle plus souple que celle du serveur fait échouer
 * l'inscription après coup, sans que l'utilisateur comprenne pourquoi.
 */
export const PASSWORD_HINT = '12 caractères min., majuscule, minuscule, chiffre et symbole'

export function passwordPolicyError(value: string): string | null {
  if (value.length < 12) return 'Au moins 12 caractères.'
  if (!/[a-z]/.test(value) || !/[A-Z]/.test(value)) return 'Au moins une majuscule et une minuscule.'
  if (!/[0-9]/.test(value)) return 'Au moins un chiffre.'
  if (!/[^A-Za-z0-9]/.test(value)) return 'Au moins un symbole (ex. ! ? # -).'
  return null
}
