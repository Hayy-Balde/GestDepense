/**
 * URL de l'API, partagée par le client axios, la connexion Google et
 * l'échange du code OAuth.
 *
 * `API_ORIGIN` est la racine du serveur (sans `/api/v1`), sans barre finale.
 * Auparavant chaque appelant reconstruisait cette origine à la main et
 * oubliait la barre oblique (`https://hôteapi/auth/...`).
 */
export const API_URL: string =
  import.meta.env.VITE_API_URL || "http://localhost:12000/api/v1";

export const API_ORIGIN: string = API_URL.replace(/\/api\/v1\/?$/, "").replace(/\/+$/, "");
