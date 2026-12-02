import { Outlet } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { Header } from './Header'
import { MobileNav } from './MobileNav'
import { QuickAddModals } from './QuickAddModals'
import { LockScreen } from './LockScreen'
import { Toaster } from '../ui/toaster'
import { OfflineStatus } from '../offline/OfflineStatus'
import { useOfflineStore } from '@/lib/offline/store'

export function AppLayout() {
  // Après une synchronisation, la page courante est remontée pour relire des
  // soldes et listes à jour (les copies locales ont été invalidées).
  const syncVersion = useOfflineStore((s) => s.syncVersion)

  return (
    <div className="flex h-[calc(100dvh-env(safe-area-inset-top))] overflow-hidden bg-background">
      {/* Sidebar */}
      <Sidebar />

      {/* Main Content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <Header />

        <main className="flex-1 overflow-y-auto">
          {/* Pleine largeur : le contenu occupe toute la place restante à côté
              de la sidebar. Les pages qui doivent rester étroites (paramètres,
              migration) limitent elles-mêmes leur largeur, plutôt que d'imposer
              ici une contrainte à toute l'application. */}
          <div className="w-full px-4 pt-5 pb-[calc(7rem+env(safe-area-inset-bottom))] md:px-6 lg:px-10 lg:pt-8 lg:pb-12">
            <Outlet key={syncVersion} />
          </div>
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <MobileNav />

      {/* Global quick-add dialogs (accessible from anywhere) */}
      <QuickAddModals />

      {/* Session inactivity lock */}
      <LockScreen />

      {/* Mode hors ligne : connexion, opérations en attente ou refusées */}
      <OfflineStatus />

      {/* Global toasts */}
      <Toaster />
    </div>
  )
}
