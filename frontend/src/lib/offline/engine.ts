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
 * - Autres écritures (sécurité du compte…) : refusées sans réseau avec un
 *   message clair (503).
 * - Toutes les données de l'utilisateur sont téléchargées à la connexion puis
 *   régulièrement (`syncAll`) : listes, 12 mois de dépenses et de revenus,
 *   tableaux de bord des derniers mois. Sans réseau, les listes sont
 *   calculées sur l'appareil à partir de cette copie et des opérations en
 *   attente (`local.ts`).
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
  applyQueue,
  coveredBy,
  createdId,
  listResource,
  OFFLINE_FLAG,
  overlayList,
  queryRows,
  replaceId,
  rowsOf,
  TEMP_PREFIX,
  type LocalRefs,
} from "./local";
import {
  cacheKeyFor,
  classifyStatus,
  creationTarget,
  extractVersions,
  normalizePath,
  queueRuleFor,
  RESOURCES,
  versionedTarget,
  versionKey,
  type HttpMethod,
} from "./policy";
import { useOfflineStore, type QueuedError, type QueuedWrite } from "./store";

declare module "axios" {
  interface AxiosRequestConfig {
    /** `false` : contourne le mode hors ligne (utilisé par la synchronisation). */
    offline?: boolean;
    /** Requête de préchargement : un refus pour quota (429) reste un échec. */
    prefetch?: boolean;
  }
}

const USER_KEY = "ft_offline_user";
const PING_INTERVAL_MS = 15_000;

/** Téléchargement complet au plus toutes les 10 minutes (forcé au retour du réseau). */
const FULL_SYNC_INTERVAL_MS = 10 * 60_000;
/** Profondeur de l'historique de dépenses et revenus consultable hors ligne. */
const HISTORY_MONTHS = 12;
/** Tableaux de bord et statistiques préchargés : mois courant et deux précédents. */
const STATS_MONTHS = 3;
const ANALYTICS_PERIODS = ["7d", "30d", "90d", "6m", "365d"];
/** Après un refus pour quota (429), nouvel essai de téléchargement au bout d'une minute. */
const RETRY_AFTER_THROTTLE_MS = 60_000;
let lastFullSyncAt = 0;
let fullSync: Promise<void> | null = null;

interface Replica {
  since: string;
  rows: Array<Record<string, unknown>>;
  savedAt: string;
}

const replicaKey = (userId: string, resource: string) => `rep|${userId}|${resource}`;
const downloadedKey = (userId: string) => `ft_offline_downloaded|${userId}`;

interface CachedResponse {
  data: unknown;
  savedAt: string;
}

let api: AxiosInstance | null = null;
let pingUrl = "";
/**
 * API servie par cette machine (localhost, *.test…) : joignable même sans
 * Wi-Fi, alors que `navigator.onLine` passe à false. On ne s'y fie donc pas
 * et on tente toujours l'appel ; seul un vrai échec réseau bascule hors ligne.
 */
let apiIsLocal = false;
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
  let downloadedAt: string | null = null;
  try {
    downloadedAt = userId ? localStorage.getItem(downloadedKey(userId)) : null;
  } catch {
    /* stockage indisponible */
  }
  useOfflineStore.getState().setDownload({ downloadedAt });
  void refreshQueue();
  if (userId) {
    void flushQueue();
    void syncAll();
  }
}

/** Requêtes GET préchargées : exactement celles des pages, pour être servies hors ligne. */
export function prefetchRequests(now: Date): Array<{ path: string; params?: Record<string, unknown> }> {
  const requests: Array<{ path: string; params?: Record<string, unknown> }> = [
    "/auth/user",
    "/accounts",
    "/accounts/summary",
    "/caisses",
    "/categories",
    "/config",
    "/reporting-rates",
    "/savings",
    "/debts",
    "/subscriptions",
    "/invoices",
    "/movements",
    "/movements/stats",
    "/notifications",
  ].map((path) => ({ path }));
  requests.push(
    { path: "/analytics/breakdown", params: { type: "expense" } },
    { path: "/analytics/breakdown", params: { type: "income" } },
    ...ANALYTICS_PERIODS.map((period) => ({ path: "/analytics/trends", params: { period } })),
  );

  for (let i = 0; i < STATS_MONTHS; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const params = { month: d.getMonth() + 1, year: d.getFullYear() };
    requests.push(
      { path: "/dashboard", params },
      { path: "/analytics/trends", params },
      { path: "/analytics/breakdown", params: { ...params, type: "expense" } },
      { path: "/movements", params: { ...params, limit: 6 } },
      { path: "/budgets/by-category", params },
      { path: "/budgets", params },
      { path: "/incomes/stats", params },
      { path: "/expenses/stats", params },
    );
  }

  // Rapports : les périodes proposées par défaut (ce mois, mois dernier, 6 mois, année).
  const m = now.getMonth() + 1;
  const y = now.getFullYear();
  const prev = new Date(y, now.getMonth() - 1, 1);
  const six = new Date(y, now.getMonth() - 5, 1);
  const report = (sm: number, sy: number) => ({ path: "/reports/summary", params: { start_month: sm, start_year: sy, end_month: m, end_year: y } });
  requests.push(
    report(m, y),
    { path: "/reports/summary", params: { start_month: prev.getMonth() + 1, start_year: prev.getFullYear(), end_month: prev.getMonth() + 1, end_year: prev.getFullYear() } },
    report(six.getMonth() + 1, six.getFullYear()),
    report(1, y),
  );
  return requests;
}

function historyStart(now: Date): string {
  const d = new Date(now.getFullYear(), now.getMonth() - (HISTORY_MONTHS - 1), 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}

async function runLimited<T>(items: T[], limit: number, task: (item: T) => Promise<unknown>): Promise<boolean> {
  let next = 0;
  let throttled = false;
  const worker = async () => {
    while (next < items.length && !throttled) {
      const item = items[next++] as T;
      await task(item).catch((error) => {
        // Quota dépassé : on arrête le préchargement au lieu d'insister,
        // pour laisser passer les requêtes des pages.
        if (isRateLimited(error)) throttled = true;
      });
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return !throttled;
}

/** Historique complet d'une ressource paginée, gardé comme copie locale de référence. */
async function downloadHistory(userId: string, resource: "expenses" | "incomes", since: string): Promise<void> {
  const rows: Array<Record<string, unknown>> = [];
  for (let page = 1; page <= 100; page++) {
    const res = await api!.get(`/${resource}`, {
      params: { start_date: since, end_date: "2999-12-31", per_page: 200, page },
      offline: false,
    });
    rows.push(...(rowsOf(res.data) ?? []));
    const lastPage = (res.data as { last_page?: number } | null)?.last_page;
    if (!lastPage || page >= lastPage) break;
  }
  for (const v of extractVersions(`/${resource}`, rows)) {
    await idbPut("cache", v.updatedAt, versionKey(userId, v.resource, v.id));
  }
  await idbPut("cache", { since, rows, savedAt: new Date().toISOString() } satisfies Replica, replicaKey(userId, resource));
}

/**
 * Télécharge toutes les données de l'utilisateur pour les consulter hors
 * ligne. Sans effet hors ligne, si un téléchargement est en cours ou s'il
 * date de moins de 10 minutes (sauf `force`).
 */
export function syncAll(force = false): Promise<void> {
  if (!api || browserOffline() || !currentUser() || !localStorage.getItem("auth_token")) return Promise.resolve();
  if (fullSync) return fullSync;
  if (!force && Date.now() - lastFullSyncAt < FULL_SYNC_INTERVAL_MS) return Promise.resolve();
  lastFullSyncAt = Date.now();
  const userId = currentUser()!;
  const store = useOfflineStore.getState();
  store.setDownload({ downloading: true });

  fullSync = (async () => {
    const now = new Date();
    const complete = await runLimited(prefetchRequests(now), 4, (r) =>
      api!.get(r.path, { params: r.params, prefetch: true }),
    );
    if (!complete) {
      // Reprise au prochain cycle plutôt que dans 10 minutes.
      lastFullSyncAt = Date.now() - FULL_SYNC_INTERVAL_MS + RETRY_AFTER_THROTTLE_MS;
      return;
    }
    if (!useOfflineStore.getState().online) return;
    const since = historyStart(now);
    await downloadHistory(userId, "expenses", since);
    await downloadHistory(userId, "incomes", since);
    if (currentUser() !== userId) return;
    const downloadedAt = new Date().toISOString();
    try {
      localStorage.setItem(downloadedKey(userId), downloadedAt);
    } catch {
      /* stockage indisponible */
    }
    useOfflineStore.getState().setDownload({ downloadedAt });
  })()
    .catch(() => undefined)
    .finally(() => {
      useOfflineStore.getState().setDownload({ downloading: false });
      fullSync = null;
    });
  return fullSync;
}

/** Ancien nom, conservé : précharge tout (voir `syncAll`). */
export const warmCache = syncAll;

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
  await idbDeletePrefix("cache", `rep|${userId}|`);
  try {
    localStorage.removeItem(downloadedKey(userId));
  } catch {
    /* stockage indisponible */
  }
  useOfflineStore.getState().setDownload({ downloadedAt: null });
}

function isNetworkError(error: unknown): boolean {
  const e = error as AxiosError;
  return !!e && e.isAxiosError === true && !e.response && e.code !== AxiosError.ERR_CANCELED;
}

function browserOffline(): boolean {
  return !apiIsLocal && typeof navigator !== "undefined" && navigator.onLine === false;
}

/** Hôte de développement ou de déploiement local, joignable sans réseau. */
export function isLocalHost(url: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  return (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "[::1]" ||
    host === "::1" ||
    host.endsWith(".localhost") ||
    host.endsWith(".test")
  );
}

/** Quota de requêtes de l'API dépassé (429) : l'API répond, mais refuse pour l'instant. */
function isRateLimited(error: unknown): boolean {
  return (error as AxiosError)?.response?.status === 429;
}

/** Horodatage strictement croissant : l'ordre de rejeu suit l'ordre de saisie, même à la milliseconde près. */
let lastStamp = 0;
function nextStamp(): string {
  lastStamp = Math.max(Date.now(), lastStamp + 1);
  return new Date(lastStamp).toISOString();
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
    void flushQueue().then(() => syncAll(true));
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
  // Les dépenses et revenus relus en ligne rafraîchissent aussi la copie locale.
  const resource = listResource(config.url);
  if (resource === "expenses" || resource === "incomes") await updateReplica(userId, resource, rowsOf(data) ?? [], []);
}

/** Met à jour la copie locale : lignes relues ou modifiées, lignes supprimées. */
async function updateReplica(userId: string, resource: string, upserts: Array<Record<string, unknown>>, deletedIds: string[]): Promise<void> {
  const replica = await idbGet<Replica>("cache", replicaKey(userId, resource));
  if (!replica || (upserts.length === 0 && deletedIds.length === 0)) return;
  const fresh = new Map(upserts.filter((r) => r.id != null).map((r) => [String(r.id), r]));
  const rows = replica.rows
    .filter((r) => !deletedIds.includes(String(r.id)))
    .map((r) => fresh.get(String(r.id)) ?? r);
  const known = new Set(rows.map((r) => String(r.id)));
  for (const [id, row] of fresh) if (!known.has(id)) rows.push(row);
  await idbPut("cache", { ...replica, rows }, replicaKey(userId, resource));
}

/** Écriture en ligne réussie sur une dépense ou un revenu : la copie locale suit. */
async function rememberWrite(userId: string, method: HttpMethod, url: string | undefined, body: unknown): Promise<void> {
  const [resource, id] = normalizePath(url).slice(1).split("/");
  if (resource !== "expenses" && resource !== "incomes") return;
  if (method === "delete" && id) return updateReplica(userId, resource, [], [id]);
  const row = (body as Record<string, unknown> | null)?.[RESOURCES[resource]!.key];
  if (row && typeof row === "object") await updateReplica(userId, resource, [row as Record<string, unknown>], []);
}

async function fromCache(userId: string | null, config: InternalAxiosRequestConfig): Promise<AxiosResponse | null> {
  if (!userId) return null;
  const hit = await idbGet<CachedResponse>("cache", cacheKeyFor(userId, config.url, config.params));
  if (!hit) return null;
  useOfflineStore.getState().noteCacheServed(hit.savedAt);
  return synthetic(config, 200, hit.data, { "x-fintrack-offline": "cache", "x-fintrack-saved-at": hit.savedAt });
}

async function cachedRows(userId: string, path: string): Promise<Array<Record<string, unknown>>> {
  const hit = await idbGet<CachedResponse>("cache", cacheKeyFor(userId, path, undefined));
  return rowsOf(hit?.data) ?? [];
}

async function localRefs(userId: string): Promise<LocalRefs> {
  const [accounts, caisses, categories] = await Promise.all(
    ["/accounts", "/caisses", "/categories"].map((path) => cachedRows(userId, path)),
  );
  return { accounts: accounts!, caisses: caisses!, categories: categories! };
}

/**
 * Réponse hors ligne d'un GET : listes de dépenses et revenus calculées sur
 * la copie locale, autres listes complétées par les opérations en attente,
 * le reste servi tel qu'il a été téléchargé.
 */
async function offlineGet(userId: string | null, config: InternalAxiosRequestConfig): Promise<AxiosResponse | null> {
  const cached = await fromCache(userId, config);
  const resource = listResource(config.url);
  if (!userId || !resource) return cached;
  const queue = useOfflineStore.getState().queue.filter((w) => w.status === "pending");

  if (resource === "expenses" || resource === "incomes") {
    const replica = await idbGet<Replica>("cache", replicaKey(userId, resource));
    if (replica && (!cached || coveredBy(replica.since, config.params))) {
      const rows = applyQueue(resource, replica.rows, queue, await localRefs(userId));
      useOfflineStore.getState().noteCacheServed(replica.savedAt);
      return synthetic(config, 200, queryRows(rows, config.params), {
        "x-fintrack-offline": "local",
        "x-fintrack-saved-at": replica.savedAt,
      });
    }
  }
  if (!cached || queue.length === 0 || !RESOURCES[resource]) return cached;
  cached.data = overlayList(resource, cached.data, queue, await localRefs(userId));
  return cached;
}

// ---------------------------------------------------------------- écriture

async function enqueue(config: InternalAxiosRequestConfig, method: HttpMethod, label: string, idempotencyKey: string): Promise<AxiosResponse> {
  const userId = currentUser();
  if (!userId) throw offlineRefusal(config);

  const url = normalizePath(config.url);
  const data = parseBody(config.data);

  // Modification ou suppression d'une ligne créée hors ligne et pas encore
  // envoyée : on corrige la création elle-même au lieu d'empiler.
  const [, tempTarget, action] = url.slice(1).split("/");
  if (tempTarget?.startsWith(TEMP_PREFIX) && !action && method !== "post") {
    const queued = (await idbAll<QueuedWrite>("queue")).filter((w) => w.userId === userId);
    const creation = queued.find((w) => w.tempId === tempTarget && w.status === "pending");
    if (creation) {
      if (method === "delete") {
        for (const w of queued) {
          if (w.id === creation.id || JSON.stringify([w.url, w.data]).includes(tempTarget)) await idbDelete("queue", w.id);
        }
      } else {
        const merged = { ...(creation.data as Record<string, unknown>), ...(data as Record<string, unknown>) };
        const resource = url.split("/")[1] ?? "";
        await idbPut("queue", {
          ...creation,
          data: merged,
          label: queueRuleFor("post", `/${resource}`)?.label("post", merged) ?? creation.label,
        } satisfies QueuedWrite);
      }
      await refreshQueue();
      return synthetic(config, 200, { message: "Opération hors ligne mise à jour.", offline: true }, { "x-fintrack-offline": "queued" });
    }
  }

  const target = method !== "post" ? versionedTarget(config.url) : null;
  const expectedUpdatedAt = target
    ? await idbGet<string>("cache", versionKey(userId, target.resource, target.id))
    : undefined;
  const created = creationTarget(method, config.url);
  const tempId = created ? `${TEMP_PREFIX}${newId()}` : undefined;

  const write: QueuedWrite = {
    id: newId(),
    userId,
    method,
    url,
    data,
    label,
    idempotencyKey,
    expectedUpdatedAt,
    tempId,
    createdAt: nextStamp(),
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
      // Ligne provisoire, au format d'une création réussie (`{ expense: {...} }`).
      ...(created && tempId
        ? { [RESOURCES[created]!.key]: { ...(data as Record<string, unknown>), id: tempId, [OFFLINE_FLAG]: true } }
        : {}),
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
        const cached = await offlineGet(userId, config);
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
        // Quota dépassé (429) : l'API est joignable, mais la page peut
        // s'afficher avec la dernière copie plutôt qu'en erreur.
        if (isRateLimited(error) && !config.prefetch) {
          const cached = await fromCache(userId, config);
          if (cached) return cached;
          throw error;
        }
        if (!isNetworkError(error)) throw error;
        goOffline();
        const cached = await offlineGet(userId, config);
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
      if (userId) void rememberWrite(userId, method, config.url, response.data);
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
    const response = await api.request({ method: write.method, url: write.url, data: write.data, headers, offline: false });
    await idbDelete("queue", write.id);
    await mapTempId(write, response.data);
    await rememberWrite(write.userId, write.method, write.url, response.data);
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

/** Ligne créée hors ligne puis envoyée : son vrai identifiant remplace le provisoire dans la file. */
async function mapTempId(write: QueuedWrite, body: unknown): Promise<void> {
  if (!write.tempId) return;
  const resource = write.url.split("/")[1] ?? "";
  const realId = createdId(body, RESOURCES[resource]?.key ?? "");
  if (!realId) return;
  for (const w of await idbAll<QueuedWrite>("queue")) {
    if (w.userId !== write.userId || !JSON.stringify([w.url, w.data]).includes(write.tempId)) continue;
    await idbPut("queue", { ...w, url: replaceId(w.url, write.tempId, realId), data: replaceId(w.data, write.tempId, realId) } satisfies QueuedWrite);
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
      for (const queued of pending) {
        // Relue à chaque tour : un envoi précédent a pu y remplacer un identifiant provisoire.
        const write = await idbGet<QueuedWrite>("queue", queued.id);
        if (!write || write.status !== "pending") continue;
        const result = await sendOne(write);
        if (result === "stop") break;
        if (result === "done") synced += 1;
      }
    } finally {
      await refreshQueue();
      store.setSyncing(false);
      // Les copies locales ne reflètent plus les soldes : on retélécharge tout.
      if (synced > 0) void syncAll(true);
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
  apiIsLocal = isLocalHost(options.pingUrl);
  instance.defaults.adapter = createAdapter(getAdapter(instance.defaults.adapter ?? ["xhr", "http", "fetch"]));

  if (typeof window === "undefined") return;
  window.addEventListener("online", () => goOnline());
  // API locale : la perte du Wi-Fi ne la rend pas injoignable. Seul un vrai
  // échec d'appel fera passer hors ligne.
  if (apiIsLocal) useOfflineStore.getState().setOnline(true);
  else window.addEventListener("offline", () => goOffline());
  // Retour au premier plan (mobile, Mac) : bonne occasion de synchroniser.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && !browserOffline()) void flushQueue();
  });
  void refreshQueue().then(() => {
    if (!browserOffline()) void flushQueue();
  });
}
