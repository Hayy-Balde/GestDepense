/**
 * Mode hors ligne, branché sur le client axios (`api`).
 *
 * Toutes les pages appellent l'API via `api` : plutôt que de modifier chaque
 * écran, l'adaptateur axios est enveloppé.
 *
 * - GET : chaque réponse est copiée dans IndexedDB. Sans réseau, la dernière
 *   copie est renvoyée (en-tête `x-fintrack-offline: cache`).
 * - Écritures autorisées hors ligne (voir `policy.ts`) : sans réseau, elles
 *   sont mises en file d'attente et l'appel répond tout de suite « 202,
 *   enregistrée hors ligne ». Chacune porte une `Idempotency-Key` : si un
 *   envoi a atteint l'API sans que la réponse revienne, le rejeu ne crée pas
 *   de doublon. Les modifications et suppressions portent aussi la version
 *   vue (`X-Expected-Updated-At`) : l'API refuse en 409 si la ligne a changé.
 * - Autres écritures : refusées sans réseau avec un message clair (503).
 * - Au retour du réseau, la file est rejouée dans l'ordre de saisie. Les refus
 *   définitifs (409, 422, 403…) restent visibles pour que l'utilisateur
 *   corrige, force ou abandonne : rien n'est jeté en silence.
 */
import {
  AxiosError,
  AxiosHeaders,
  getAdapter,
  type AxiosAdapter,
  type AxiosInstance,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from "axios";
import { idbAll, idbDelete, idbDeletePrefix, idbGet, idbPut } from "./idb";
import {
  cacheKeyFor,
  classifyStatus,
  extractVersions,
  normalizePath,
  queueRuleFor,
  versionedTarget,
  versionKey,
  type HttpMethod,
} from "./policy";
import { useOfflineStore, type QueuedError, type QueuedWrite } from "./store";

declare module "axios" {
  interface AxiosRequestConfig {
    /** `false` : contourne le mode hors ligne (utilisé par la synchronisation). */
    offline?: boolean;
  }
}

const USER_KEY = "ft_offline_user";
const PING_INTERVAL_MS = 15_000;

/**
 * Données de référence des formulaires de saisie, préchargées dès que la
 * session est connue et à chaque retour du réseau : sans elles, ajouter une
 * dépense hors ligne échouerait faute de liste de comptes ou de catégories,
 * même si l'utilisateur n'a jamais ouvert la page correspondante.
 */
const WARM_PATHS = ["/auth/user", "/accounts", "/caisses", "/categories", "/config", "/reporting-rates"];
const WARM_INTERVAL_MS = 5 * 60_000;
let lastWarmAt = 0;

interface CachedResponse {
  data: unknown;
  savedAt: string;
}

let api: AxiosInstance | null = null;
let pingUrl = "";
let pingTimer: ReturnType<typeof setInterval> | null = null;
let flushing: Promise<void> | null = null;

/** Utilisateur courant : sépare les caches et files de plusieurs comptes sur un même appareil. */
export function setOfflineUser(userId: string | null): void {
  try {
    if (userId) localStorage.setItem(USER_KEY, userId);
    else localStorage.removeItem(USER_KEY);
  } catch {
    /* stockage indisponible */
  }
  void refreshQueue();
  if (userId) {
    void flushQueue();
    void warmCache();
  }
}

/** Précharge les données de référence (sans effet hors ligne ou si c'est récent). */
export async function warmCache(force = false): Promise<void> {
  if (!api || browserOffline() || !currentUser() || !localStorage.getItem("auth_token")) return;
  if (!force && Date.now() - lastWarmAt < WARM_INTERVAL_MS) return;
  lastWarmAt = Date.now();
  await Promise.allSettled(WARM_PATHS.map((path) => api!.get(path)));
}

function currentUser(): string | null {
  try {
    return localStorage.getItem(USER_KEY);
  } catch {
    return null;
  }
}

/** Efface les données en cache de l'utilisateur (déconnexion). La file est conservée. */
export async function clearOfflineCache(userId: string | null = currentUser()): Promise<void> {
  if (!userId) return;
  await idbDeletePrefix("cache", `get|${userId}|`);
  await idbDeletePrefix("cache", `ver|${userId}|`);
}

function isNetworkError(error: unknown): boolean {
  const e = error as AxiosError;
  return !!e && e.isAxiosError === true && !e.response && e.code !== AxiosError.ERR_CANCELED;
}

function browserOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

function parseBody(data: unknown): unknown {
  if (typeof data !== "string") return data;
  try {
    return JSON.parse(data);
  } catch {
    return data;
  }
}

function synthetic(config: InternalAxiosRequestConfig, status: number, data: unknown, headers: Record<string, string>): AxiosResponse {
  return { data, status, statusText: String(status), headers: new AxiosHeaders(headers), config, request: {} };
}

function goOffline(): void {
  useOfflineStore.getState().setOnline(false);
  startPing();
}

function goOnline(): void {
  const wasOffline = !useOfflineStore.getState().online;
  useOfflineStore.getState().setOnline(true);
  stopPing();
  if (wasOffline) {
    void flushQueue();
    void warmCache(true);
  }
}

/** Tant que l'API est injoignable, on la sonde régulièrement (requête sans authentification). */
function startPing(): void {
  if (pingTimer || !pingUrl) return;
  pingTimer = setInterval(() => {
    if (browserOffline()) return;
    fetch(pingUrl, { mode: "no-cors", cache: "no-store" })
      .then(() => goOnline())
      .catch(() => undefined);
  }, PING_INTERVAL_MS);
}

function stopPing(): void {
  if (pingTimer) clearInterval(pingTimer);
  pingTimer = null;
}

// ---------------------------------------------------------------- lecture

async function rememberResponse(userId: string, config: InternalAxiosRequestConfig, data: unknown): Promise<void> {
  if (config.responseType && config.responseType !== "json") return;
  await idbPut("cache", { data, savedAt: new Date().toISOString() } satisfies CachedResponse, cacheKeyFor(userId, config.url, config.params));
  for (const v of extractVersions(config.url, data)) {
    await idbPut("cache", v.updatedAt, versionKey(userId, v.resource, v.id));
  }
}

async function fromCache(userId: string | null, config: InternalAxiosRequestConfig): Promise<AxiosResponse | null> {
  if (!userId) return null;
  const hit = await idbGet<CachedResponse>("cache", cacheKeyFor(userId, config.url, config.params));
  if (!hit) return null;
  useOfflineStore.getState().noteCacheServed(hit.savedAt);
  return synthetic(config, 200, hit.data, { "x-fintrack-offline": "cache", "x-fintrack-saved-at": hit.savedAt });
}

// ---------------------------------------------------------------- écriture

async function enqueue(config: InternalAxiosRequestConfig, method: HttpMethod, label: string, idempotencyKey: string): Promise<AxiosResponse> {
  const userId = currentUser();
  if (!userId) throw offlineRefusal(config);

  const target = method !== "post" ? versionedTarget(config.url) : null;
  const expectedUpdatedAt = target
    ? await idbGet<string>("cache", versionKey(userId, target.resource, target.id))
    : undefined;

  const write: QueuedWrite = {
    id: newId(),
    userId,
    method,
    url: normalizePath(config.url),
    data: parseBody(config.data),
    label,
    idempotencyKey,
    expectedUpdatedAt,
    createdAt: new Date().toISOString(),
    attempts: 0,
    status: "pending",
  };
  await idbPut("queue", write);
  await refreshQueue();

  return synthetic(
    config,
    202,
    {
      message: "Enregistré hors ligne : l'opération sera envoyée dès le retour de la connexion.",
      offline: true,
      queued_id: write.id,
    },
    { "x-fintrack-offline": "queued" },
  );
}

function offlineRefusal(config: InternalAxiosRequestConfig): AxiosError {
  const response = synthetic(
    config,
    503,
    { message: "Vous êtes hors ligne : cette action sera possible au retour de la connexion.", code: "offline" },
    { "x-fintrack-offline": "refused" },
  );
  return new AxiosError(response.data.message, "ERR_OFFLINE", config, null, response);
}

function createAdapter(base: AxiosAdapter): AxiosAdapter {
  return async (config) => {
    if (config.offline === false) return base(config);

    const method = (config.method ?? "get").toLowerCase() as HttpMethod;
    const userId = currentUser();

    if (method === "get") {
      if (browserOffline()) {
        goOffline();
        const cached = await fromCache(userId, config);
        if (cached) return cached;
      }
      try {
        const response = await base(config);
        if (userId && response.status >= 200 && response.status < 300) {
          void rememberResponse(userId, config, response.data);
        }
        goOnline();
        return response;
      } catch (error) {
        if (!isNetworkError(error)) throw error;
        goOffline();
        const cached = await fromCache(userId, config);
        if (cached) return cached;
        throw error;
      }
    }

    const rule = queueRuleFor(method, config.url);
    if (!rule) {
      if (browserOffline()) {
        goOffline();
        throw offlineRefusal(config);
      }
      try {
        const response = await base(config);
        goOnline();
        return response;
      } catch (error) {
        if (!isNetworkError(error)) throw error;
        goOffline();
        throw offlineRefusal(config);
      }
    }

    // Écriture rejouable : clé d'idempotence posée dès le premier essai, pour
    // qu'un envoi arrivé à l'API sans réponse ne soit pas compté deux fois.
    const headers = AxiosHeaders.from(config.headers);
    const idempotencyKey = (headers.get("Idempotency-Key") as string | undefined) ?? newId();
    headers.set("Idempotency-Key", idempotencyKey);
    config.headers = headers;
    const label = rule.label(method, parseBody(config.data));

    if (browserOffline() || !useOfflineStore.getState().online) {
      goOffline();
      return enqueue(config, method, label, idempotencyKey);
    }
    try {
      const response = await base(config);
      goOnline();
      return response;
    } catch (error) {
      if (!isNetworkError(error)) throw error;
      goOffline();
      return enqueue(config, method, label, idempotencyKey);
    }
  };
}

// ---------------------------------------------------------------- synchronisation

export async function refreshQueue(): Promise<QueuedWrite[]> {
  const userId = currentUser();
  const all = await idbAll<QueuedWrite>("queue");
  const mine = all.filter((w) => w.userId === userId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  useOfflineStore.getState().setQueue(mine);
  return mine;
}

function errorFrom(error: AxiosError): QueuedError {
  const body = (error.response?.data ?? {}) as { message?: string; code?: string; errors?: Record<string, string[]>; current?: unknown };
  return {
    status: error.response?.status ?? 0,
    message: body.message || error.message || "Refusée par le serveur.",
    code: body.code,
    errors: body.errors,
    current: body.current,
  };
}

async function sendOne(write: QueuedWrite): Promise<"done" | "stop" | "rejected"> {
  if (!api) return "stop";
  const headers: Record<string, string> = { "Idempotency-Key": write.idempotencyKey };
  if (write.expectedUpdatedAt) headers["X-Expected-Updated-At"] = write.expectedUpdatedAt;

  try {
    await api.request({ method: write.method, url: write.url, data: write.data, headers, offline: false });
    await idbDelete("queue", write.id);
    return "done";
  } catch (err) {
    const error = err as AxiosError;
    const outcome = classifyStatus(isNetworkError(error) ? null : (error.response?.status ?? null));

    if (outcome === "done") {
      await idbDelete("queue", write.id);
      return "done";
    }
    if (outcome === "rejected") {
      await idbPut("queue", { ...write, attempts: write.attempts + 1, status: "rejected", error: errorFrom(error) } satisfies QueuedWrite);
      return "rejected";
    }
    if (outcome === "auth") useOfflineStore.getState().setAuthRequired(true);
    if (isNetworkError(error)) goOffline();
    else await idbPut("queue", { ...write, attempts: write.attempts + 1, error: errorFrom(error) } satisfies QueuedWrite);
    // Réseau absent, session expirée ou incident serveur : on garde l'ordre
    // de saisie et on reprendra plus tard.
    return "stop";
  }
}

/** Rejoue les écritures en attente, dans l'ordre de saisie. */
export function flushQueue(): Promise<void> {
  if (flushing) return flushing;
  flushing = (async () => {
    const store = useOfflineStore.getState();
    if (browserOffline() || !currentUser() || !localStorage.getItem("auth_token")) return;
    const pending = (await refreshQueue()).filter((w) => w.status === "pending");
    if (pending.length === 0) return;

    store.setSyncing(true);
    store.setAuthRequired(false);
    let synced = 0;
    try {
      for (const write of pending) {
        const result = await sendOne(write);
        if (result === "stop") break;
        if (result === "done") synced += 1;
      }
    } finally {
      await refreshQueue();
      store.setSyncing(false);
      if (synced > 0) {
        // Les copies locales ne reflètent plus les soldes : on les relit.
        await idbDeletePrefix("cache", `get|${currentUser()}|`);
        void warmCache(true);
      }
      store.markSynced(synced > 0);
      if (synced > 0) {
        window.dispatchEvent(new CustomEvent("fintrack:synced", { detail: { synced } }));
      }
    }
  })().finally(() => {
    flushing = null;
  });
  return flushing;
}

/** Remet une écriture refusée dans la file, éventuellement corrigée ou forcée. */
export async function retryWrite(id: string, patch: { data?: unknown; force?: boolean } = {}): Promise<void> {
  const write = await idbGet<QueuedWrite>("queue", id);
  if (!write) return;
  // L'API mémorise la réponse d'un refus (4xx) sous la clé d'idempotence :
  // un nouvel essai, corrigé ou non, doit donc porter une nouvelle clé. Après
  // un incident serveur (5xx, non mémorisé), la même clé est conservée.
  const refused = write.error !== undefined && write.error.status > 0 && write.error.status < 500;
  const next: QueuedWrite = {
    ...write,
    data: patch.data ?? write.data,
    idempotencyKey: refused || patch.data !== undefined || patch.force ? newId() : write.idempotencyKey,
    // « Écraser » : on renonce à la vérification de version.
    expectedUpdatedAt: patch.force ? undefined : write.expectedUpdatedAt,
    status: "pending",
    error: undefined,
  };
  await idbPut("queue", next);
  await refreshQueue();
  await flushQueue();
}

export async function discardWrite(id: string): Promise<void> {
  await idbDelete("queue", id);
  await refreshQueue();
}

/** Branche le mode hors ligne sur une instance axios. */
export function installOffline(instance: AxiosInstance, options: { pingUrl: string }): void {
  api = instance;
  pingUrl = options.pingUrl;
  instance.defaults.adapter = createAdapter(getAdapter(instance.defaults.adapter ?? ["xhr", "http", "fetch"]));

  if (typeof window === "undefined") return;
  window.addEventListener("online", () => goOnline());
  window.addEventListener("offline", () => goOffline());
  // Retour au premier plan (mobile, Mac) : bonne occasion de synchroniser.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && !browserOffline()) void flushQueue();
  });
  void refreshQueue().then(() => {
    if (!browserOffline()) void flushQueue();
  });
}
