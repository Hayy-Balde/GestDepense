import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuthStore } from "../../stores/authStore";

export default function ProtectedRoute({ children, onboarding = false }: { children: React.ReactNode; onboarding?: boolean }) {
  const { isAuthenticated, isLoading, user } = useAuthStore();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-screen bg-[var(--background)]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[var(--primary)]" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/connexion" state={{ from: location }} replace />;
  }

  if (user && !user.email_verified_at) {
    return <Navigate to="/verifier-email" replace />;
  }

  // Première connexion : le tutoriel de configuration passe avant l'app.
  if (user && !user.onboarded_at && !onboarding) {
    return <Navigate to="/bienvenue" replace />;
  }

  // Tutoriel déjà terminé : la page n'a plus lieu d'être.
  if (user && user.onboarded_at && onboarding) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
