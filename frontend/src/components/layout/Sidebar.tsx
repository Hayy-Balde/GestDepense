import { NavLink, useLocation } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  LayoutDashboard, ArrowDownCircle, ArrowUpCircle, Wallet, FolderOpen,
  PiggyBank, Calculator, RefreshCw, HandCoins, BarChart3, Settings,
  ChevronLeft, ChevronRight, LogOut, X, ChevronDown, Building2, CreditCard,
  Bitcoin, Tags, History, ArrowRightLeft, FileSpreadsheet, Receipt, ListPlus, ShieldCheck,
} from 'lucide-react'
import { useState } from 'react'
import { cn } from '@/lib/utils'
import { useUIStore } from '@/stores/uiStore'
import { useAuthStore } from '@/stores/authStore'
import { authService } from '@/services/auth'
import { CoinMark } from '@/components/ui/coin-ring'
import { useMonthBudgetUsage } from '@/hooks/useMonthBudgetUsage'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { getInitials } from '@/lib/utils'

const navItems = [
  { section: 'Principal', items: [
    { path: '/', label: 'Accueil', icon: LayoutDashboard },
    { path: '/depenses', label: 'Dépenses', icon: ArrowDownCircle },
    { path: '/revenus', label: 'Revenus', icon: ArrowUpCircle },
    { path: '/saisie-rapide', label: 'Saisie rapide', icon: ListPlus },
    { path: '/comptes', label: 'Comptes', icon: Wallet },
  ]},
  { section: 'Finances', items: [
    { path: '/caisses', label: 'Caisses', icon: FolderOpen },
    { path: '/mouvements', label: 'Mouvements', icon: History },
    { path: '/migration', label: 'Migration', icon: ArrowRightLeft },
    { path: '/rapports', label: 'Rapports', icon: FileSpreadsheet },
    { path: '/epargnes', label: 'Épargnes', icon: PiggyBank },
    { path: '/budgets', label: 'Budgets', icon: Calculator },
  ]},
  { section: 'Autres', items: [
    { path: '/abonnements', label: 'Abonnements', icon: RefreshCw },
    { path: '/dettes', label: 'Dettes', icon: HandCoins },
    { path: '/factures', label: 'Factures', icon: Receipt },
    { path: '/analytiques', label: 'Analytiques', icon: BarChart3 },
  ]},
]

const configItems = [
  { path: '/configuration/types-de-comptes', label: 'Types de Comptes', icon: Building2 },
  { path: '/configuration/methodes-de-paiement', label: 'Méthodes de Paiement', icon: CreditCard },
  { path: '/configuration/cycles-de-facturation', label: 'Cycles de Facturation', icon: RefreshCw },
  { path: '/configuration/types-de-dette', label: 'Types de Dettes', icon: HandCoins },
  { path: '/configuration/devises', label: 'Devises', icon: Bitcoin },
  { path: '/configuration/categories', label: 'Catégories', icon: Tags },
]

export function Sidebar() {
  const { sidebarCollapsed, setSidebarCollapsed, mobileMenuOpen, setMobileMenuOpen } = useUIStore()
  const { user, logout } = useAuthStore()
  // Révoquer le jeton côté serveur avant de vider l'état local (comme MobileNav).
  const handleLogout = () => { authService.logout().catch(() => undefined).finally(logout) }
  const location = useLocation()
  const budgetUsage = useMonthBudgetUsage()
  const [configOpen, setConfigOpen] = useState(() =>
    location.pathname.startsWith('/configuration'),
  )
  const configActive = configItems.some((item) => location.pathname === item.path)

  return (
    <>
      {/* Mobile overlay */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-[rgb(30_42_43/0.4)] backdrop-blur-[2px] z-[55] lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <motion.aside
        className={cn(
          'fixed left-0 top-0 h-full z-[60] flex flex-col border-r border-border bg-surface-subtle',
          'transition-all duration-300 ease-out',
          'lg:relative lg:translate-x-0',
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
        )}
        style={{ width: sidebarCollapsed ? 76 : 272 }}
      >
        {/* Logo */}
        <div className="flex items-center gap-3 px-4 h-16 border-b border-border">
          <NavLink
            to="/budgets"
            onClick={() => setMobileMenuOpen(false)}
            title={budgetUsage === null ? 'Budgets' : `Budget du mois : ${budgetUsage} % consommé`}
            aria-label={budgetUsage === null ? 'Budgets' : `Budget du mois : ${budgetUsage} % consommé`}
            className="shrink-0 rounded-full"
          >
            <CoinMark size={40} value={budgetUsage} label={`Budget du mois : ${budgetUsage} % consommé`} />
          </NavLink>
          {!sidebarCollapsed && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col">
              <span className="font-extrabold text-[17px] tracking-tight">Fin-Track</span>
              <span className="text-xs text-muted-foreground -mt-0.5">Suivi de finances</span>
            </motion.div>
          )}

          {/* Mobile close button */}
          <Button
            variant="ghost"
            size="icon-sm"
            className="ml-auto lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Fermer le menu"
          >
            <X className="w-4 h-4" />
          </Button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-6">
          {navItems.map((group) => (
            <div key={group.section}>
              {!sidebarCollapsed && (
                <h3 className="px-3 mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  {group.section}
                </h3>
              )}
              <div className="space-y-1">
                {group.items.map((item) => {
                  const isActive = location.pathname === item.path ||
                    (item.path !== '/' && location.pathname.startsWith(item.path))
                  return (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      onClick={() => setMobileMenuOpen(false)}
                      className={cn(
                        'flex items-center gap-3 px-3 min-h-11 rounded-[14px] text-[15px] transition-colors duration-150',
                        isActive
                          ? 'bg-primary-soft text-primary-hover font-bold'
                          : 'font-semibold text-muted-foreground hover:bg-muted hover:text-foreground',
                        sidebarCollapsed && 'justify-center px-2',
                      )}
                    >
                      <item.icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                      {!sidebarCollapsed && <span>{item.label}</span>}
                    </NavLink>
                  )
                })}
              </div>
            </div>
          ))}

          {/* Configuration section */}
          <div>
            {!sidebarCollapsed && (
              <h3 className="px-3 mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Configuration
              </h3>
            )}
            {sidebarCollapsed ? (
              <div className="space-y-1">
                <div className="flex items-center justify-center px-3 min-h-11 rounded-[14px] text-muted-foreground">
                  <Settings className="w-5 h-5 shrink-0" />
                </div>
              </div>
            ) : (
              <div className="space-y-1">
                <NavLink
                  to="/configuration"
                  onClick={() => { setConfigOpen(!configOpen); setMobileMenuOpen(false) }}
                  className={cn(
                    'flex items-center justify-between px-3 min-h-11 rounded-[14px] text-[15px] font-semibold transition-colors duration-150',
                    configActive ? 'text-foreground' : 'text-muted-foreground',
                    'hover:bg-muted hover:text-foreground',
                  )}
                >
                  <span className="flex items-center gap-3">
                    <Settings className="w-5 h-5 shrink-0" />
                    <span>Configuration</span>
                  </span>
                  <ChevronDown className={cn('w-4 h-4 shrink-0 transition-transform duration-200', configOpen && 'rotate-180')} />
                </NavLink>

                <AnimatePresence initial={false}>
                  {configOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="overflow-hidden"
                    >
                      <div className="mt-1 space-y-1 ml-5 pl-3 border-l border-border">
                        {configItems.map((item) => {
                          const isActive = location.pathname === item.path
                          return (
                            <NavLink
                              key={item.path}
                              to={item.path}
                              onClick={() => setMobileMenuOpen(false)}
                              className={cn(
                                'flex items-center gap-3 px-3 min-h-10 rounded-xl text-sm transition-colors duration-150',
                                isActive
                                  ? 'bg-primary-soft text-primary-hover font-bold'
                                  : 'font-semibold text-muted-foreground hover:bg-muted hover:text-foreground',
                              )}
                            >
                              <item.icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                              <span>{item.label}</span>
                            </NavLink>
                          )
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}
          </div>
        </nav>

        <Separator />

        {/* Settings link */}
        <div className="px-3 py-2 space-y-1">
          {user?.is_admin && (
            <NavLink
              to="/administration"
              onClick={() => setMobileMenuOpen(false)}
              className={cn(
                'flex items-center gap-3 px-3 min-h-11 rounded-[14px] text-[15px] transition-colors duration-150',
                location.pathname === '/administration'
                  ? 'bg-primary-soft text-primary-hover font-bold'
                  : 'font-semibold text-muted-foreground hover:bg-muted hover:text-foreground',
                sidebarCollapsed && 'justify-center px-2',
              )}
              title="Administration"
            >
              <ShieldCheck className="w-5 h-5 shrink-0" aria-hidden="true" />
              {!sidebarCollapsed && <span>Administration</span>}
            </NavLink>
          )}
          <NavLink
            to="/parametres"
            onClick={() => setMobileMenuOpen(false)}
            className={cn(
              'flex items-center gap-3 px-3 min-h-11 rounded-[14px] text-[15px] transition-colors duration-150',
              location.pathname === '/parametres'
                ? 'bg-primary-soft text-primary-hover font-bold'
                : 'font-semibold text-muted-foreground hover:bg-muted hover:text-foreground',
              sidebarCollapsed && 'justify-center px-2',
            )}
          >
            <Settings className="w-5 h-5 shrink-0" />
            {!sidebarCollapsed && <span>Paramètres</span>}
          </NavLink>
        </div>

        {/* User section */}
        <div className={cn('p-3 border-t border-border', sidebarCollapsed && 'flex justify-center')}>
          {!sidebarCollapsed ? (
            <div className="flex items-center gap-3 p-2 rounded-2xl bg-card">
              <Avatar className="h-9 w-9">
                <AvatarFallback className="text-xs">{getInitials(user?.name || 'U')}</AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold truncate">{user?.name}</p>
                <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
              </div>
              <Button variant="ghost" size="icon-sm" onClick={handleLogout} title="Déconnexion" aria-label="Déconnexion">
                <LogOut className="w-4 h-4" />
              </Button>
            </div>
          ) : (
            <Button variant="ghost" size="icon" onClick={handleLogout} title="Déconnexion" aria-label="Déconnexion">
              <LogOut className="w-4 h-4" />
            </Button>
          )}
        </div>

        {/* Collapse button (desktop only) */}
        <button
          type="button"
          onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
          aria-label={sidebarCollapsed ? 'Déplier le menu' : 'Replier le menu'}
          className={cn(
            'hidden lg:flex absolute -right-3.5 top-20 w-7 h-7 items-center justify-center',
            'rounded-full border border-border bg-card text-muted-foreground',
            'hover:text-foreground hover:bg-muted transition-colors',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
          )}
        >
          {sidebarCollapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronLeft className="w-3 h-3" />}
        </button>
      </motion.aside>
    </>
  )
}
