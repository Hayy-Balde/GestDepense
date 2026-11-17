import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border border-transparent px-3 py-1 text-xs font-bold transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--ring)] focus:ring-offset-2',
  {
    variants: {
      variant: {
        default: 'bg-primary-soft text-primary-hover',
        secondary: 'bg-muted text-muted-foreground',
        destructive: 'bg-expense-soft text-expense',
        success: 'bg-income-soft text-primary-hover',
        warning: 'bg-saving-soft text-saving-strong',
        outline: 'border-border text-foreground',
        // Sens financier (doublé d'un signe dans le libellé : + / − / ◎)
        income: 'bg-income-soft text-primary-hover',
        expense: 'bg-expense-soft text-expense',
        saving: 'bg-saving-soft text-saving-strong',
        neutral: 'bg-muted text-muted-foreground',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
)

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />
}

export { Badge }
