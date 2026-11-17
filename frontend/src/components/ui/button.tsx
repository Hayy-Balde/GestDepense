import React from "react";
import { cn } from "@/lib/utils";

type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";
type ButtonSize = "default" | "sm" | "lg" | "icon" | "icon-sm";

/*
 * Bouton « Sauge & Or » (docs/DESIGN.md § 6.1) : pilule, une seule couleur
 * d'action (sauge), hauteur ≥ 44 px pour les cibles tactiles.
 * `cn` fusionne les classes : un `className` passé par l'appelant (h-9, px-2…)
 * remplace proprement la valeur par défaut au lieu de s'y ajouter.
 */
const baseStyle =
  "inline-flex items-center justify-center gap-2 rounded-full font-semibold whitespace-nowrap cursor-pointer " +
  "transition-colors duration-150 " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--background)] " +
  "disabled:opacity-50 disabled:pointer-events-none";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-primary text-primary-foreground hover:bg-primary-hover",
  secondary: "bg-card text-foreground border border-border hover:bg-muted",
  danger: "bg-expense text-[var(--destructive-foreground)] hover:opacity-90",
  ghost: "bg-transparent text-foreground hover:bg-muted",
};

const sizes: Record<ButtonSize, string> = {
  default: "h-11 px-5 text-[15px]",
  sm: "h-10 px-4 text-sm",
  lg: "h-12 px-6 text-base",
  icon: "h-11 w-11 p-0",
  "icon-sm": "h-10 w-10 p-0",
};

export function Button({
  children, variant = "primary", size = "default", className = "", ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant
  size?: ButtonSize
}) {
  // Pas de `type` imposé : des formulaires s'appuient sur le `submit` natif.
  return (
    <button className={cn(baseStyle, sizes[size], variants[variant], className)} {...props}>
      {children}
    </button>
  );
}
