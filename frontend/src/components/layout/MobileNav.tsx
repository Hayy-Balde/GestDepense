import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useEffect, useState } from 'react'
import {
  LayoutDashboard, ArrowDownCircle, ArrowUpCircle, Calculator, Plus, X,
  Wallet, FolderOpen, History, ArrowRightLeft, FileSpreadsheet, PiggyBank,
  RefreshCw, HandCoins, Receipt, BarChart3, Settings, Lock, LogOut, Settings2, ListPlus, ShieldCheck,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/authStore'
import { authService } from '@/services/auth'
import { lockSession } from '@/lib/lockSession'

const primaryItems = [
  { path: '/', label: 'Accueil', icon: LayoutDashboard },
  { path: '/depenses', label: 'Dépenses', icon: ArrowDownCircle },
  { path: '/revenus', label: 'Revenus', icon: ArrowUpCircle },
  { path: '/budgets', label: 'Budgets', icon: Calculator },
]

const extraItems = [
  { path: '/saisie-rapide', label: 'Saisie rapide', icon: ListPlus },
  { path: '/comptes', label: 'Comptes', icon: Wallet },
  { path: '/caisses', label: 'Caisses', icon: FolderOpen },
  { path: '/mouvements', label: 'Mouvements', icon: History },
  { path: '/migration', label: 'Migration', icon: ArrowRightLeft },
  { path: '/rapports', label: 'Rapports', icon: FileSpreadsheet },
  { path: '/epargnes', label: 'Épargnes', icon: PiggyBank },
  { path: '/abonnements', label: 'Abonnements', icon: RefreshCw },
  { path: '/dettes', label: 'Dettes', icon: HandCoins },
  { path: '/factures', label: 'Factures', icon: Receipt },
  { path: '/analytiques', label: 'Analytiques', icon: BarChart3 },
  { path: '/configuration', label: 'Configuration', icon: Settings },
  { path: '/parametres', label: 'Paramètres', icon: Settings2 },
]

export function MobileNav() {
  const location = useLocation()
  const navigate = useNavigate()
  const { logout, user } = useAuthStore()
  const sheetItems = user?.is_admin
    ? [...extraItems, { path: '/administration', label: 'Administration', icon: ShieldCheck }]
    : extraItems
  const [plusOpen, setPlusOpen] = useState(false)

  useEffect(() => {
    if (!plusOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPlusOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [plusOpen])

  const handleLogout = () => {
    setPlusOpen(false)
    // Révoquer le jeton côté serveur : sans cet appel, effacer le localStorage
    // ne fait que masquer la session, qui reste valide jusqu'à expiration.
    authService.logout().catch(() => undefined).finally(logout)
  }

  const isActive = (path: string) =>
    location.pathname === path ||
    (path !== '/' && location.pathname.startsWith(path))

  return (
    <>
      {/* Bottom sheet "Plus" */}
      {plusOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-[rgb(30_42_43/0.4)] backdrop-blur-[2px]"
            onClick={() => setPlusOpen(false)}
          />
          <div role="dialog" aria-modal="true" aria-label="Plus de pages" className="absolute inset-x-0 bottom-0 bg-card rounded-t-[28px] max-h-[85vh] overflow-y-auto pb-[calc(6rem+env(safe-area-inset-bottom))]">
            <div className="flex items-center justify-between px-5 pt-4 pb-2">
              <p className="text-base font-extrabold text-foreground">Plus</p>
              <button
                onClick={() => setPlusOpen(false)}
                className="flex h-11 w-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
                aria-label="Fermer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-3 pt-3 pb-2 grid grid-cols-3 gap-2">
              {sheetItems.map((item) => {
                const active = isActive(item.path)
                return (
                  <button
                    key={item.path}
                    onClick={() => { setPlusOpen(false); navigate(item.path) }}
                    className={cn(
                      'flex flex-col items-center justify-center gap-1.5 px-2 min-h-[72px] rounded-2xl transition-colors text-center',
                      active
                        ? 'bg-primary-soft text-primary-hover font-bold'
                        : 'bg-surface-subtle text-muted-foreground font-semibold hover:bg-muted',
                    )}
                  >
                    <item.icon className="w-5 h-5" />
                    <span className="text-xs leading-tight">{item.label}</span>
                  </button>
                )
              })}
            </div>

            <div className="mx-3 my-2 h-px bg-border" />

            <div className="px-3 pb-5 space-y-1">
              <button
                onClick={() => { setPlusOpen(false); lockSession() }}
                className="w-full flex items-center gap-3 px-3 min-h-11 rounded-xl text-sm font-semibold text-foreground hover:bg-muted"
              >
                <Lock className="w-4 h-4" />
                Verrouiller la session
              </button>
              <button
                onClick={handleLogout}
                className="w-full flex items-center gap-3 px-3 min-h-11 rounded-xl text-sm font-semibold text-expense hover:bg-expense-soft"
              >
                <LogOut className="w-4 h-4" />
                Se déconnecter
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Barre flottante « encre » (docs/DESIGN.md § 7.2) : l'entrée active est une pastille sauge. */}
      <nav
        aria-label="Navigation principale"
        className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-50 lg:hidden rounded-[26px] bg-nav-bar shadow-[0_12px_32px_rgb(30_42_43/0.25)] dark:border dark:border-border"
      >
        <div className="flex items-center justify-between h-16 px-2">
          {primaryItems.map((item) => {
            const active = isActive(item.path)
            return (
              <NavLink
                key={item.path}
                to={item.path}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex flex-1 flex-col items-center justify-center gap-0.5 h-12 rounded-[18px] transition-colors duration-150',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
                  active
                    ? 'bg-primary text-primary-foreground'
                    : 'text-nav-bar-foreground hover:text-nav-bar-hover',
                )}
              >
                <item.icon className="w-5 h-5" aria-hidden="true" />
                <span className="text-[11px] font-bold leading-none">{item.label}</span>
              </NavLink>
            )
          })}

          <button
            type="button"
            onClick={() => setPlusOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={plusOpen}
            className={cn(
              'flex flex-1 flex-col items-center justify-center gap-0.5 h-12 rounded-[18px] transition-colors duration-150',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
              plusOpen ? 'bg-primary text-primary-foreground' : 'text-nav-bar-foreground hover:text-nav-bar-hover',
            )}
          >
            <Plus className="w-5 h-5" aria-hidden="true" />
            <span className="text-[11px] font-bold leading-none">Plus</span>
          </button>
        </div>
      </nav>
    </>
  )
}
