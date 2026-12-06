import { create } from "zustand";
import type { User } from "@/types/auth";
import { authService } from "@/services/auth";
import { clearOfflineCache, setOfflineUser } from "@/lib/offline/engine";

/** Seul un refus explicite de l'API invalide la session, pas une coupure réseau. */
function isUnauthorized(error: unknown): boolean {
  const status = (error as { response?: { status?: number } })?.response?.status;
  return status === 401;
}

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  setAuth: (user: User, token: string) => void;
  setUser: (user: User) => void;
  logout: () => void;
  setLoading: (loading: boolean) => void;
  fetchUser: () => Promise<User | null>;
  init: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  token: null,
  isAuthenticated: false,
  isLoading: true,
  setAuth: (user, token) => {
    localStorage.setItem("auth_token", token);
    // Nouvelle session : l'horodatage d'inactivité de la session précédente
    // ne doit pas déclencher le verrouillage/déconnexion automatique.
    localStorage.setItem("ft_last_activity", String(Date.now()));
    localStorage.removeItem("ft_session_locked");
    setOfflineUser(String(user.id));
    set({ user, token, isAuthenticated: true, isLoading: false });
  },
  setUser: (user) => {
    set({ user });
  },
  logout: () => {
    // Les données en cache ne doivent pas rester lisibles sur l'appareil. Les
    // écritures en attente sont conservées et partiront à la reconnexion.
    void clearOfflineCache();
    setOfflineUser(null);
    localStorage.removeItem("auth_token");
    localStorage.removeItem("ft_last_activity");
    localStorage.removeItem("ft_session_locked");
    set({ user: null, token: null, isAuthenticated: false, isLoading: false });
  },
  setLoading: (loading) => {
    set({ isLoading: loading });
  },
  fetchUser: async () => {
    try {
      const user = await authService.getUser();
      if (user?.id) setOfflineUser(String(user.id));
      set({ user, isAuthenticated: true, isLoading: false });
      return user;
    } catch (error) {
      if (!isUnauthorized(error)) {
        // Hors ligne sans copie locale du profil : on garde la session, elle
        // sera revalidée au retour du réseau.
        set({ isLoading: false });
        return null;
      }
      localStorage.removeItem("auth_token");
      set({ user: null, token: null, isAuthenticated: false, isLoading: false });
      return null;
    }
  },
  init: async () => {
    const token = localStorage.getItem("auth_token");
    if (!token) {
      set({ token: null, isAuthenticated: false, isLoading: false, user: null });
      return;
    }

    set({ token, isAuthenticated: true, isLoading: true });
    await get().fetchUser();
  },
}));
