import React from "react";
import { Navigate } from "react-router-dom";
import { useAuthStore } from "../../stores/authStore";

/**
 * Pages réservées aux visiteurs non connectés (connexion, inscription, mot de
 * passe oublié) : une session ouverte renvoie vers l'application.
 */
export default function GuestRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuthStore();

  // Session en cours de vérification : on attend plutôt que d'afficher le
  // formulaire de connexion une fraction de seconde.
  if (isLoading && localStorage.getItem("auth_token")) {
    return (
      <div className="flex items-center justify-center h-screen bg-[var(--background)]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[var(--primary)]" />
      </div>
    );
  }

  if (isAuthenticated) return <Navigate to="/" replace />;

  return <>{children}</>;
}
