/**
 * Vue locale des données hors ligne, sans effet de bord (testée unitairement).
 *
 * Sans réseau, l'appli répond à partir de la dernière copie téléchargée, à
 * laquelle on applique les opérations encore en file d'attente : une dépense
 * saisie hors ligne apparaît tout de suite dans la liste (marquée
 * `_offline`), une ligne supprimée disparaît, et les soldes des comptes,
 * caisses et épargnes en tiennent compte. Le serveur reste la référence :
 * à la synchronisation, tout est relu depuis l'API.
 *
 * Les statistiques, tableaux de bord et rapports, calculés par le serveur,
 * restent ceux du dernier téléchargement.
 */
import { normalizePath } from "./policy";
import type { QueuedWrite } from "./store";

/** Marque des lignes issues d'une saisie hors ligne pas encore synchronisée. */
export const OFFLINE_FLAG = "_offline";
/** Préfixe des identifiants provisoires des lignes créées hors ligne. */
export const TEMP_PREFIX = "offline-";

type Row = Record<string, unknown>;

export interface LocalRefs {
  accounts: Row[];
  caisses: Row[];
  categories: Row[];
}

/** Lignes d'une réponse de liste : tableau brut, `{ data: [...] }` ou pagination Laravel. */
export function rowsOf(body: unknown): Row[] | null {
  if (Array.isArray(body)) return body as Row[];
  if (body && typeof body === "object" && Array.isArray((body as { data?: unknown }).data)) {
    return (body as { data: Row[] }).data;
  }
  return null;
}

function withRows(body: unknown, rows: Row[]): unknown {
  if (Array.isArray(body)) return rows;
  if (body && typeof body === "object") return { ...(body as Row), data: rows };
  return rows;
}

function asRecord(data: unknown): Row {
  return data && typeof data === "object" && !Array.isArray(data) ? (data as Row) : {};
}

function num(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

/** Conserve le format reçu de l'API (`"1500.00"` pour un décimal Laravel). */
function money(original: unknown, value: number): unknown {
  return typeof original === "string" ? value.toFixed(2) : value;
}

function byId(rows: Row[], id: unknown): Row | undefined {
  return id == null || id === "" ? undefined : rows.find((r) => String(r.id) === String(id));
}

/** Ligne affichée pour une création en attente, avec ses relations connues localement. */
function pendingRow(write: QueuedWrite, refs: LocalRefs): Row {
  const data = asRecord(write.data);
  const row: Row = {
    ...data,
    id: write.tempId ?? write.id,
    created_at: write.createdAt,
    updated_at: write.createdAt,
    [OFFLINE_FLAG]: true,
  };
  if (data.category_id && !row.category) row.category = byId(refs.categories, data.category_id) ?? null;
  if (data.account_id && !row.account) row.account = byId(refs.accounts, data.account_id) ?? null;
  if (data.caisse_id && !row.caisse) row.caisse = byId(refs.caisses, data.caisse_id) ?? null;
  return row;
}

/**
 * Applique la file d'attente à une liste de `resource` (`expenses`,
 * `accounts`…) : ajouts, modifications et suppressions en attente.
 */
export function applyQueue(resource: string, rows: Row[], queue: QueuedWrite[], refs: LocalRefs): Row[] {
  let out = rows.slice();
  for (const write of queue) {
    if (write.status !== "pending") continue;
    const [res, id, action] = write.url.slice(1).split("/");
    if (res !== resource || action) continue;

    if (!id && write.method === "post") {
      out = [pendingRow(write, refs), ...out];
    } else if (id && write.method === "delete") {
      out = out.filter((r) => String(r.id) !== id);
    } else if (id && (write.method === "put" || write.method === "patch")) {
      out = out.map((r) => (String(r.id) === id ? { ...r, ...asRecord(write.data), [OFFLINE_FLAG]: true } : r));
    }
  }
  return out;
}

interface Movement {
  /** `account`, `caisse` ou `saving`. */
  kind: string;
  id: unknown;
  delta: number;
  currency?: unknown;
}

/** Effet d'une opération en attente sur les soldes (au mieux : le serveur tranchera). */
function movementsOf(write: QueuedWrite): Movement[] {
  if (write.status !== "pending") return [];
  const d = asRecord(write.data);
  const [res, id, action] = write.url.slice(1).split("/");
  const amount = num(d.amount);

  const expense = (e: Row): Movement[] =>
    e.caisse_id
      ? [{ kind: "caisse", id: e.caisse_id, delta: -num(e.amount), currency: e.currency_code }]
      : e.account_id
        ? [{ kind: "account", id: e.account_id, delta: -num(e.amount), currency: e.currency_code }]
        : [];
  const income = (e: Row): Movement[] =>
    e.account_id ? [{ kind: "account", id: e.account_id, delta: num(e.amount), currency: e.currency_code }] : [];

  if (write.method === "post" && !id) {
    if (res === "expenses") return expense(d);
    if (res === "incomes") return income(d);
    if (res === "quick-entries" && Array.isArray(d.entries)) {
      return (d.entries as Row[]).flatMap((e) => (e.type === "income" ? income(e) : expense(e)));
    }
    return [];
  }
  if (write.method !== "post" || !id) return [];

  switch (`${res}/${action}`) {
    case "accounts/apport":
      return [{ kind: "account", id, delta: amount }];
    case "accounts/transfer":
    case "caisses/transfer": {
      const from = res === "accounts" ? "account" : "caisse";
      const to = d.to_type === "caisse" ? "caisse" : "account";
      return [
        { kind: from, id, delta: -amount },
        { kind: to, id: d.to_id, delta: amount },
      ];
    }
    case "caisses/fund":
      return [
        { kind: "account", id: d.source_account_id, delta: -amount },
        { kind: "caisse", id, delta: amount },
      ];
    case "savings/deposit":
      return [
        { kind: "account", id: d.source_account_id, delta: -amount },
        { kind: "saving", id, delta: amount },
      ];
    case "savings/withdraw":
      return [
        { kind: "account", id: d.source_account_id, delta: amount },
        { kind: "saving", id, delta: -amount },
      ];
    default:
      return [];
  }
}

function applyDelta(kind: string, row: Row, delta: number): Row {
  if (kind === "account") return { ...row, balance: money(row.balance, num(row.balance) + delta), [OFFLINE_FLAG]: true };
  if (kind === "saving") {
    return { ...row, current_amount: money(row.current_amount, num(row.current_amount) + delta), [OFFLINE_FLAG]: true };
  }
  // Caisse : une dépense augmente le consommé, un apport augmente l'enveloppe.
  const next: Row = delta < 0
    ? { ...row, spent_amount: money(row.spent_amount, num(row.spent_amount) - delta) }
    : { ...row, budget_amount: money(row.budget_amount, num(row.budget_amount) + delta) };
  const remaining = num(next.budget_amount) - num(next.spent_amount);
  return { ...next, remaining, [OFFLINE_FLAG]: true };
}

/**
 * Soldes des comptes (`account`), caisses (`caisse`) ou épargnes (`saving`)
 * après les opérations en attente. Une opération dans une autre devise que
 * celle du compte est ignorée : la conversion se fait côté serveur.
 */
export function adjustBalances(kind: "account" | "caisse" | "saving", rows: Row[], queue: QueuedWrite[]): Row[] {
  const moves = queue.flatMap(movementsOf).filter((m) => m.kind === kind);
  if (moves.length === 0) return rows;
  return rows.map((row) => {
    const mine = moves.filter((m) => String(m.id) === String(row.id));
    return mine.reduce((acc, m) => {
      if (m.currency && acc.currency_code && m.currency !== acc.currency_code) return acc;
      return applyDelta(kind, acc, m.delta);
    }, row);
  });
}

const BALANCE_KIND: Record<string, "account" | "caisse" | "saving"> = {
  accounts: "account",
  caisses: "caisse",
  savings: "saving",
};

/** Réponse locale d'une liste simple (`/accounts`, `/debts`…) : copie + file d'attente. */
export function overlayList(resource: string, body: unknown, queue: QueuedWrite[], refs: LocalRefs): unknown {
  const rows = rowsOf(body);
  if (!rows) return body;
  let out = applyQueue(resource, rows, queue, refs);
  const kind = BALANCE_KIND[resource];
  if (kind) out = adjustBalances(kind, out, queue);
  return withRows(body, out);
}

function dateOf(row: Row): string {
  return typeof row.date === "string" ? row.date.slice(0, 10) : "";
}

/**
 * Liste paginée de dépenses ou de revenus calculée sur l'appareil, au format
 * de l'API (`latest('date')->paginate()`), avec les mêmes filtres.
 */
export function queryRows(rows: Row[], params: unknown): Row {
  const p = asRecord(params);
  const month = num(p.month);
  const year = num(p.year);
  const filtered = rows
    .filter((row) => {
      const date = dateOf(row);
      if (p.category_id && String(row.category_id) !== String(p.category_id)) return false;
      if (p.account_id && String(row.account_id) !== String(p.account_id)) return false;
      if (p.start_date && date < String(p.start_date)) return false;
      if (p.end_date && date > String(p.end_date)) return false;
      if (month && year) {
        const [y, m] = date.split("-").map(Number);
        if (y !== year || m !== month) return false;
      }
      return true;
    })
    .sort((a, b) => dateOf(b).localeCompare(dateOf(a)) || String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")));

  const perPage = Math.min(Math.max(num(p.per_page) || 15, 1), 200);
  const total = filtered.length;
  const lastPage = Math.max(1, Math.ceil(total / perPage));
  const page = Math.min(Math.max(num(p.page) || 1, 1), lastPage);
  const data = filtered.slice((page - 1) * perPage, page * perPage);
  return {
    data,
    current_page: page,
    last_page: lastPage,
    per_page: perPage,
    total,
    from: data.length ? (page - 1) * perPage + 1 : null,
    to: data.length ? (page - 1) * perPage + data.length : null,
  };
}

/** La période demandée est-elle couverte par l'historique téléchargé (depuis `since`) ? */
export function coveredBy(since: string, params: unknown): boolean {
  const p = asRecord(params);
  if (p.month && p.year) {
    const start = `${String(p.year).padStart(4, "0")}-${String(p.month).padStart(2, "0")}-01`;
    return start >= since;
  }
  if (p.start_date) return String(p.start_date) >= since;
  return false;
}

/** Ressource d'une liste GET (`/expenses` → `expenses`), sinon null. */
export function listResource(url: string | undefined): string | null {
  return normalizePath(url).match(/^\/([a-z-]+)$/)?.[1] ?? null;
}

/**
 * Après la synchronisation d'une création, l'identifiant provisoire est
 * remplacé par le vrai dans les opérations suivantes (une dépense saisie sur
 * un compte créé hors ligne, par exemple).
 */
export function replaceId<T>(value: T, tempId: string, realId: string): T {
  return JSON.parse(JSON.stringify(value).split(tempId).join(realId)) as T;
}

/** Identifiant de la ligne créée, lu dans la réponse de l'API (`{ expense: {id} }`, `{ data: {id} }`, `{ id }`). */
export function createdId(body: unknown, key: string): string | null {
  const b = asRecord(body);
  const candidates = [asRecord(b[key]).id, asRecord(b.data).id, b.id];
  const id = candidates.find((c) => typeof c === "string" || typeof c === "number");
  return id === undefined ? null : String(id);
}
