/**
 * Règles du mode hors ligne, sans effet de bord (testées unitairement).
 */

export type HttpMethod = "get" | "post" | "put" | "patch" | "delete";

/** Ressources dont on suit la version (`updated_at`) pour détecter les conflits. */
const VERSIONED = ["expenses", "incomes"] as const;

interface QueueRule {
  /** Libellé lisible de l'opération, affiché dans la liste des opérations en attente. */
  label: (method: HttpMethod, data: unknown) => string;
}

function titleOf(data: unknown): string {
  if (data && typeof data === "object") {
    const d = data as Record<string, unknown>;
    const name = d.title ?? d.description ?? d.source ?? d.name ?? d.label;
    const amount = d.amount;
    const parts = [typeof name === "string" ? name : null, amount != null ? String(amount) : null].filter(Boolean);
    if (parts.length) return ` « ${parts.join(" · ")} »`;
  }
  return "";
}

const VERBS: Record<HttpMethod, string> = {
  get: "Lecture",
  post: "Ajout",
  put: "Modification",
  patch: "Modification",
  delete: "Suppression",
};

/** Ressources gérées hors ligne : libellés et clé de l'objet dans les réponses. */
export const RESOURCES: Record<string, { one: string; created: string; key: string }> = {
  expenses: { one: "d'une dépense", created: "Nouvelle dépense", key: "expense" },
  incomes: { one: "d'un revenu", created: "Nouveau revenu", key: "income" },
  accounts: { one: "d'un compte", created: "Nouveau compte", key: "account" },
  caisses: { one: "d'une caisse", created: "Nouvelle caisse", key: "caisse" },
  savings: { one: "d'une épargne", created: "Nouvelle épargne", key: "saving" },
  debts: { one: "d'une dette", created: "Nouvelle dette", key: "debt" },
  subscriptions: { one: "d'un abonnement", created: "Nouvel abonnement", key: "subscription" },
  invoices: { one: "d'une facture", created: "Nouvelle facture", key: "invoice" },
  categories: { one: "d'une catégorie", created: "Nouvelle catégorie", key: "category" },
  budgets: { one: "d'un budget", created: "Budget", key: "budget" },
};

/** Actions sur une ligne (`/accounts/{id}/transfer`…) acceptées hors ligne. */
const ACTIONS: Record<string, { methods: HttpMethod[]; label: string }> = {
  "accounts/apport": { methods: ["post"], label: "Apport sur un compte" },
  "accounts/regulate": { methods: ["post"], label: "Régularisation d'un compte" },
  "accounts/transfer": { methods: ["post"], label: "Virement depuis un compte" },
  "caisses/fund": { methods: ["post"], label: "Alimentation d'une caisse" },
  "caisses/close": { methods: ["post"], label: "Clôture d'une caisse" },
  "caisses/transfer": { methods: ["post"], label: "Virement depuis une caisse" },
  "savings/deposit": { methods: ["post"], label: "Dépôt sur une épargne" },
  "savings/withdraw": { methods: ["post"], label: "Retrait d'une épargne" },
  "debts/payments": { methods: ["post"], label: "Remboursement d'une dette" },
  "invoices/payments": { methods: ["post"], label: "Paiement d'une facture" },
  "subscriptions/pay": { methods: ["post"], label: "Paiement d'un abonnement" },
  "subscriptions/toggle": { methods: ["put"], label: "Pause ou reprise d'un abonnement" },
  "notifications/read": { methods: ["put"], label: "Notification lue" },
};

/** Ressources dont on ne crée pas de ligne (pas de suppression ni modification unitaire). */
const NO_ROW = new Set(["budgets"]);

/**
 * Écritures acceptées hors ligne : la saisie et la gestion courante (dépenses,
 * revenus, comptes, caisses, épargnes, dettes, abonnements, factures,
 * catégories, budgets, préférences). Restent refusées hors ligne, avec un
 * message clair, les actions de sécurité ou irréversibles qui exigent le
 * serveur : mot de passe, double authentification, sessions, photo de
 * profil, suppression du compte, restauration des catégories, paramétrage
 * des listes de référence.
 */
export function queueRuleFor(method: HttpMethod, url: string | undefined): QueueRule | null {
  if (method === "get") return null;
  const path = normalizePath(url);
  if (method === "post" && /^\/quick-entries$/.test(path)) {
    return {
      label: (_m, d) => {
        const n = Array.isArray((d as { entries?: unknown[] } | null)?.entries)
          ? (d as { entries: unknown[] }).entries.length
          : null;
        return n ? `Saisie rapide (${n} ligne${n > 1 ? "s" : ""})` : "Saisie rapide";
      },
    };
  }
  if (method === "put" && /^\/auth\/(preferences|profile)$/.test(path)) {
    return { label: () => "Mise à jour du profil" };
  }

  const [resource, id, action, extra] = path.slice(1).split("/");
  if (!resource || extra !== undefined) return null;
  if (action) {
    const rule = ACTIONS[`${resource}/${action}`];
    if (!rule || !id || !rule.methods.includes(method)) return null;
    return { label: (_m, d) => `${rule.label}${titleOf(d)}` };
  }
  const meta = RESOURCES[resource];
  if (!meta) return null;
  if (!id) {
    if (method !== "post") return null;
    return { label: (_m, d) => `${meta.created}${titleOf(d)}` };
  }
  if (NO_ROW.has(resource) || !["put", "patch", "delete"].includes(method)) return null;
  return { label: (m, d) => `${VERBS[m]} ${meta.one}${titleOf(d)}` };
}

/** Création d'une ligne (`POST /expenses`) : renvoie la ressource. */
export function creationTarget(method: HttpMethod, url: string | undefined): string | null {
  if (method !== "post") return null;
  const resource = normalizePath(url).match(/^\/([^/]+)$/)?.[1];
  return resource && RESOURCES[resource] && !NO_ROW.has(resource) ? resource : null;
}

/** Chemin relatif à `/api/v1`, sans query string. */
export function normalizePath(url: string | undefined): string {
  if (!url) return "";
  let path = url;
  const v1 = path.indexOf("/api/v1/");
  if (v1 >= 0) path = path.slice(v1 + "/api/v1".length);
  path = path.split("?")[0]?.split("#")[0] ?? "";
  return path.startsWith("/") ? path : `/${path}`;
}

/** Sérialisation stable des paramètres (ordre des clés indifférent). */
export function stableParams(params: unknown): string {
  if (!params || typeof params !== "object") return "";
  const entries = Object.entries(params as Record<string, unknown>)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .sort(([a], [b]) => a.localeCompare(b));
  return new URLSearchParams(entries.map(([k, v]) => [k, String(v)])).toString();
}

export function cacheKeyFor(userId: string, url: string | undefined, params: unknown): string {
  const query = stableParams(params);
  return `get|${userId}|${normalizePath(url)}${query ? `?${query}` : ""}`;
}

export function versionKey(userId: string, resource: string, id: string): string {
  return `ver|${userId}|${resource}/${id}`;
}

/** `/expenses/abc` → { resource: "expenses", id: "abc" } pour les ressources versionnées. */
export function versionedTarget(url: string | undefined): { resource: string; id: string } | null {
  const match = normalizePath(url).match(/^\/([^/]+)\/([^/]+)$/);
  const resource = match?.[1];
  const id = match?.[2];
  if (!resource || !id) return null;
  return (VERSIONED as readonly string[]).includes(resource) ? { resource, id } : null;
}

/**
 * Versions (`id` → `updated_at`) présentes dans une réponse GET d'une
 * ressource versionnée : liste paginée (`data: [...]`), tableau brut ou
 * ligne seule (`{ expense: {...} }`, `{ data: {...} }`, `{...}`).
 */
export function extractVersions(url: string | undefined, body: unknown): Array<{ resource: string; id: string; updatedAt: string }> {
  const resource = normalizePath(url).match(/^\/([^/]+)(?:\/[^/]+)?$/)?.[1];
  if (!resource || !(VERSIONED as readonly string[]).includes(resource)) return [];
  const singular = resource.replace(/s$/, "");

  const candidates: unknown[] = [];
  const push = (v: unknown) => {
    if (Array.isArray(v)) candidates.push(...v);
    else if (v && typeof v === "object") candidates.push(v);
  };
  if (Array.isArray(body)) push(body);
  else if (body && typeof body === "object") {
    const b = body as Record<string, unknown>;
    if ("data" in b) push(b.data);
    else if (singular in b) push(b[singular]);
    else push(b);
  }

  return candidates.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const { id, updated_at } = item as { id?: unknown; updated_at?: unknown };
    return (typeof id === "string" || typeof id === "number") && typeof updated_at === "string"
      ? [{ resource, id: String(id), updatedAt: updated_at }]
      : [];
  });
}

export type SyncOutcome = "done" | "retry" | "auth" | "rejected";

/**
 * Que faire d'une écriture différée selon la réponse de l'API.
 * - `null` (pas de réponse) : réseau absent, on réessaiera ;
 * - 2xx : synchronisée ;
 * - 401 : session expirée, on attend une reconnexion sans rien perdre ;
 * - 408, 425, 429, 5xx : incident passager, on réessaiera ;
 * - autres 4xx (403, 404, 409 conflit, 422 validation…) : refus définitif,
 *   l'utilisateur doit corriger, forcer ou abandonner.
 */
export function classifyStatus(status: number | null): SyncOutcome {
  if (status === null) return "retry";
  if (status >= 200 && status < 300) return "done";
  if (status === 401 || status === 419) return "auth";
  if (status === 408 || status === 425 || status === 429 || status >= 500) return "retry";
  return "rejected";
}

/** Lecture d'un champ par chemin pointé (`entries.0.amount`). */
export function getPath(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((acc, key) => {
    if (acc && typeof acc === "object") return (acc as Record<string, unknown>)[key];
    return undefined;
  }, obj);
}

/** Copie de `obj` avec `path` remplacé par `value`. */
export function setPath<T>(obj: T, path: string, value: unknown): T {
  const clone = structuredClone(obj) as unknown;
  const keys = path.split(".");
  let cursor = clone as Record<string, unknown>;
  keys.slice(0, -1).forEach((key) => {
    if (!cursor[key] || typeof cursor[key] !== "object") cursor[key] = {};
    cursor = cursor[key] as Record<string, unknown>;
  });
  const last = keys[keys.length - 1];
  if (last !== undefined) cursor[last] = value;
  return clone as T;
}
