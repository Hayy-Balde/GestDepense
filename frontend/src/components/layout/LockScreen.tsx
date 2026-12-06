import { useCallback, useEffect, useRef, useState } from "react";
import { KeyRound, Loader2, LogOut } from "lucide-react";
import { useAuthStore } from "@/stores/authStore";
import { authService } from "@/services/auth";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { CoinMark } from "../ui/coin-ring";

const IDLE_LOCK_MS = 5 * 60 * 1000;
const IDLE_LOGOUT_MS = 20 * 60 * 1000;
const STORAGE_KEY = "ft_last_activity";
/** Verrou mémorisé : il survit à un rechargement de la page et vaut pour tous les onglets. */
const LOCKED_KEY = "ft_session_locked";
const CHECK_INTERVAL = 5000;

function readLastActivity(): number {
  const stored = Number(localStorage.getItem(STORAGE_KEY));
  return Number.isFinite(stored) && stored > 0 ? stored : Date.now();
}

function storedLock(): boolean {
  return localStorage.getItem(LOCKED_KEY) === "1";
}

export function LockScreen() {
  const logout = useAuthStore((s) => s.logout);
  // Verrouillée d'emblée si elle l'était avant le rechargement, ou si
  // l'inactivité a dépassé le délai pendant que la page était fermée : sans
  // ça, un simple mouvement de souris après rechargement relançait le compteur.
  const [locked, setLockedState] = useState(
    () => storedLock() || Date.now() - readLastActivity() >= IDLE_LOCK_MS,
  );
  const setLocked = useCallback((value: boolean) => {
    if (value) localStorage.setItem(LOCKED_KEY, "1");
    else localStorage.removeItem(LOCKED_KEY);
    setLockedState(value);
  }, []);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const lastActivityRef = useRef(readLastActivity());

  const recordActivity = useCallback(() => {
    if (locked) return;
    lastActivityRef.current = Date.now();
    localStorage.setItem(STORAGE_KEY, String(lastActivityRef.current));
  }, [locked]);

  const handleLogout = useCallback(() => {
    // Le jeton doit encore être présent pendant l'appel, sinon le serveur
    // répond 401 et ne le révoque jamais : on ne vide l'état local qu'après.
    authService.logout()
      .catch(() => {
        // ignore — le token est supprimé localement de toute façon
      })
      .finally(() => {
        localStorage.removeItem(STORAGE_KEY);
        logout();
      });
  }, [logout]);

  useEffect(() => {
    const events: Array<keyof WindowEventMap> = [
      "mousemove",
      "mousedown",
      "keydown",
      "scroll",
      "touchstart",
      "wheel",
    ];
    events.forEach((eventName) => window.addEventListener(eventName, recordActivity));
    window.addEventListener("storage", recordActivity);
    // Verrouillage ou déverrouillage depuis un autre onglet.
    const syncLock = (e: StorageEvent) => {
      if (e.key === LOCKED_KEY) setLockedState(e.newValue === "1");
    };
    window.addEventListener("storage", syncLock);

    const manualLock = () => {
      lastActivityRef.current = Date.now();
      localStorage.setItem(STORAGE_KEY, String(lastActivityRef.current));
      setPassword("");
      setError("");
      setLocked(true);
    };
    window.addEventListener("ft-lock-manual", manualLock);

    const interval = window.setInterval(() => {
      const delta = Date.now() - lastActivityRef.current;
      if (delta >= IDLE_LOGOUT_MS) {
        handleLogout();
        return;
      }
      if (delta >= IDLE_LOCK_MS) {
        setLocked(true);
      }
    }, CHECK_INTERVAL);

    return () => {
      events.forEach((eventName) => window.removeEventListener(eventName, recordActivity));
      window.removeEventListener("storage", recordActivity);
      window.removeEventListener("storage", syncLock);
      window.removeEventListener("ft-lock-manual", manualLock);
      window.clearInterval(interval);
    };
  }, [recordActivity, handleLogout, setLocked]);

  useEffect(() => {
    if (!locked) return;
    const delta = Date.now() - lastActivityRef.current;
    if (delta >= IDLE_LOGOUT_MS) {
      handleLogout();
    }
  }, [locked, handleLogout]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim() || submitting) return;
    setSubmitting(true);
    setError("");
    try {
      await authService.verifyPassword(password);
      lastActivityRef.current = Date.now();
      localStorage.setItem(STORAGE_KEY, String(lastActivityRef.current));
      setPassword("");
      setLocked(false);
    } catch {
      setError("Mot de passe incorrect.");
    } finally {
      setSubmitting(false);
    }
  };

  if (!locked) return null;

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="lock-title" className="fixed inset-0 z-[100] flex items-center justify-center bg-background">
      <div className="w-full max-w-sm mx-4 rounded-[28px] bg-card p-8 shadow-[var(--shadow-soft)]">
        <div className="flex flex-col items-center text-center mb-6">
          <CoinMark size={64} className="mb-4" />
          <h2 id="lock-title" className="text-[22px] font-extrabold text-foreground">Session verrouillée</h2>
          <p className="text-sm text-muted-foreground mt-1">
            Entrez votre mot de passe pour continuer.
          </p>
        </div>

        <form onSubmit={handleUnlock} className="space-y-3">
          <div className="relative">
            <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mot de passe"
              aria-label="Mot de passe"
              aria-invalid={error ? true : undefined}
              autoComplete="current-password"
              autoFocus
              className="pl-9"
            />
          </div>

          {error && (
            <p role="alert" className="text-sm font-semibold text-[var(--destructive)]">{error}</p>
          )}

          <Button type="submit" disabled={submitting} className="w-full">
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : null}
            Déverrouiller
          </Button>

          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 min-h-11 rounded-full text-sm font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Se déconnecter
          </button>
        </form>
      </div>
    </div>
  );
}
