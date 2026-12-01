/**
 * Intégration avec l'application Android (Capacitor).
 *
 * Sur le web, toutes ces fonctions se replient sur le comportement du
 * navigateur : le même code sert donc aux deux plateformes.
 */
import { Capacitor } from "@capacitor/core";
import type { jsPDF } from "jspdf";
import { API_ORIGIN } from "./apiConfig";

export const isNative = Capacitor.isNativePlatform();

/** Schéma du lien profond qui ramène dans l'appli après la connexion Google. */
const DEEP_LINK_SCHEME = "fintrack:";

type Navigate = (to: string, opts?: { replace?: boolean }) => void;

/** Vérificateur PKCE en attente, conservé le temps de l'aller-retour Google. */
const PKCE_VERIFIER_KEY = "oauth_pkce_verifier";

function base64url(bytes: Uint8Array): string {
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function createPkcePair(): Promise<{ verifier: string; challenge: string }> {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return { verifier, challenge: base64url(new Uint8Array(digest)) };
}

/** Récupère (et efface) le vérificateur PKCE de la connexion en cours. */
export function takePkceVerifier(): string | null {
  try {
    const v = localStorage.getItem(PKCE_VERIFIER_KEY);
    localStorage.removeItem(PKCE_VERIFIER_KEY);
    return v;
  } catch {
    return null;
  }
}

/**
 * Lance la connexion Google.
 *
 * Google refuse l'authentification dans une WebView embarquée : sur Android,
 * la page s'ouvre dans un onglet Chrome (Custom Tab) et l'API renvoie vers
 * `fintrack://auth/callback?code=…`, intercepté par `initNative`. Ce lien
 * profond pouvant être déclaré par une autre appli, le code est lié à un défi
 * PKCE dont seul ce téléphone connaît le vérificateur.
 */
export async function startGoogleLogin(): Promise<void> {
  const url = `${API_ORIGIN}/api/auth/google/redirect`;
  if (!isNative) {
    window.location.href = url;
    return;
  }
  const { Browser } = await import("@capacitor/browser");
  const { verifier, challenge } = await createPkcePair();
  localStorage.setItem(PKCE_VERIFIER_KEY, verifier);
  const params = new URLSearchParams({ platform: "android", code_challenge: challenge });
  await Browser.open({ url: `${url}?${params}`, presentationStyle: "popover" });
}

/**
 * Enregistre un PDF. Sur le web : téléchargement classique. Sur Android, la
 * WebView ignore les téléchargements : le fichier est écrit dans le cache de
 * l'appli puis proposé via la feuille de partage (Drive, WhatsApp, Fichiers…).
 */
export async function savePdf(doc: jsPDF, filename: string): Promise<void> {
  if (!isNative) {
    doc.save(filename);
    return;
  }
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([
    import("@capacitor/filesystem"),
    import("@capacitor/share"),
  ]);
  const dataUri = doc.output("datauristring");
  const base64 = dataUri.slice(dataUri.indexOf(",") + 1);
  const { uri } = await Filesystem.writeFile({
    path: filename,
    data: base64,
    directory: Directory.Cache,
  });
  await Share.share({ title: filename, files: [uri], dialogTitle: "Enregistrer le rapport" });
}

/**
 * Branche les comportements natifs : liens profonds, bouton retour Android,
 * barre d'état et écran de démarrage. Sans effet sur le web.
 */
export async function initNative(navigate: Navigate): Promise<void> {
  if (!isNative) return;

  document.documentElement.classList.add("native");

  const [{ App }, { Browser }, { StatusBar, Style }, { SplashScreen }] = await Promise.all([
    import("@capacitor/app"),
    import("@capacitor/browser"),
    import("@capacitor/status-bar"),
    import("@capacitor/splash-screen"),
  ]);

  // Retour de la connexion Google : fintrack://auth/callback?code=…
  App.addListener("appUrlOpen", ({ url }) => {
    if (!url.startsWith(DEEP_LINK_SCHEME)) return;
    const parsed = new URL(url);
    // `fintrack://auth/callback` : « auth » est l'hôte, « /callback » le chemin.
    const path = `/${parsed.host}${parsed.pathname}`.replace(/\/+$/, "");
    if (path === "/auth/callback") {
      Browser.close().catch(() => undefined);
      navigate(`/auth/callback${parsed.search}`, { replace: true });
    }
  });

  // Bouton retour matériel : revenir en arrière, ou quitter depuis l'accueil.
  App.addListener("backButton", ({ canGoBack }) => {
    const atRoot = ["/", "/connexion"].includes(window.location.pathname);
    if (canGoBack && !atRoot) {
      window.history.back();
    } else {
      App.exitApp();
    }
  });

  const syncStatusBar = () => {
    const dark = document.documentElement.classList.contains("dark");
    StatusBar.setStyle({ style: dark ? Style.Dark : Style.Light }).catch(() => undefined);
    const bg = getComputedStyle(document.body).backgroundColor;
    const hex = rgbToHex(bg);
    if (hex) StatusBar.setBackgroundColor({ color: hex }).catch(() => undefined);
  };
  syncStatusBar();
  new MutationObserver(syncStatusBar).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });

  SplashScreen.hide().catch(() => undefined);
}

function rgbToHex(color: string): string | null {
  const m = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!m) return null;
  return "#" + m.slice(1, 4).map((n) => Number(n).toString(16).padStart(2, "0")).join("");
}
