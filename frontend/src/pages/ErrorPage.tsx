import { useRouteError, isRouteErrorResponse, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { AlertTriangle, Home, RefreshCw, ShieldAlert, Bug } from 'lucide-react';

function getErrorContent(status?: number) {
  switch (status) {
    case 401:
      return {
        icon: ShieldAlert,
        title: 'Session expirée',
        message: 'Votre session a expiré ou vous n\'êtes pas autorisé à accéder à cette page. Connectez-vous à nouveau pour continuer.',
        color: 'text-saving',
        bg: 'bg-saving-soft',
        ring: 'group-hover:border-saving/40',
      };
    case 403:
      return {
        icon: ShieldAlert,
        title: 'Accès refusé',
        message: 'Vous n\'avez pas les permissions nécessaires pour accéder à cette page.',
        color: 'text-expense',
        bg: 'bg-expense-soft',
        ring: 'group-hover:border-[var(--destructive-border)]',
      };
    case 404:
      return {
        icon: Bug,
        title: 'Page introuvable',
        message: 'La page que vous cherchez a été déplacée ou n\'existe plus. Vérifiez l\'URL ou revenez à l\'accueil.',
        color: 'text-primary',
        bg: 'bg-primary-soft',
        ring: 'group-hover:border-primary/40',
      };
    default:
      return {
        icon: AlertTriangle,
        title: 'Une erreur est survenue',
        message: 'Un problème inattendu est survenu. Veuillez réessayer dans un instant ou revenir à l\'accueil.',
        color: 'text-primary',
        bg: 'bg-primary-soft',
        ring: 'group-hover:border-primary/40',
      };
  }
}

export default function ErrorPage() {
  const error = useRouteError();
  const status = isRouteErrorResponse(error) ? error.status : undefined;
  const content = getErrorContent(status);

  const Icon = content.icon;

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--background)] px-4 py-12">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="text-center max-w-md w-full"
      >
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: 0.1, duration: 0.3 }}
          className={`mx-auto w-20 h-20 rounded-3xl ${content.bg} flex items-center justify-center mb-8 shadow-lg`}
        >
          <Icon className={`w-10 h-10 ${content.color}`} />
        </motion.div>

        <div className="mb-8">
          <p className={`text-xs font-bold uppercase tracking-[0.2em] ${content.color} mb-3`}>
            {status ? `Erreur ${status}` : 'Oups'}
          </p>
          <h1 className="text-4xl font-extrabold tracking-tight text-[var(--foreground)] mb-3">
            {content.title}
          </h1>
          <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">
            {content.message}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <Link
            to="/"
            className={`group inline-flex items-center justify-center gap-2 w-full sm:w-auto px-6 py-3 rounded-xl border border-[var(--border)] bg-[var(--card)] text-sm font-semibold text-[var(--foreground)] shadow-sm transition-all hover:shadow-md ${content.ring}`}
          >
            <Home className="w-4 h-4 text-[var(--muted-foreground)] group-hover:text-[var(--foreground)] transition-colors" />
            Retour à l'accueil
          </Link>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="group inline-flex items-center justify-center gap-2 w-full sm:w-auto px-6 py-3 rounded-full bg-primary text-primary-foreground text-sm font-semibold transition-all hover:bg-primary-hover"
          >
            <RefreshCw className="w-4 h-4 group-hover:rotate-180 transition-transform duration-300" />
            Réessayer
          </button>
        </div>
      </motion.div>
    </div>
  );
}