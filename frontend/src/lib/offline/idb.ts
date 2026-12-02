/**
 * Accès minimal à IndexedDB pour le mode hors ligne.
 *
 * Deux magasins :
 * - `cache` : dernières réponses GET de l'API (consultation sans réseau) et
 *   versions (`updated_at`) des lignes vues, pour détecter les conflits ;
 * - `queue` : écritures saisies hors ligne, en attente de synchronisation.
 *
 * IndexedDB est disponible sur le web, dans la WebView Android et dans
 * Electron (origine `app://fintrack`). Si elle manque (navigation privée
 * stricte), les fonctions échouent en silence : l'appli reste utilisable en
 * ligne, simplement sans cache.
 */

const DB_NAME = "fintrack-offline";
const DB_VERSION = 1;

export type StoreName = "cache" | "queue";

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("indexeddb_unavailable"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("cache")) db.createObjectStore("cache");
      if (!db.objectStoreNames.contains("queue")) db.createObjectStore("queue", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  dbPromise.catch(() => {
    dbPromise = null;
  });
  return dbPromise;
}

function run<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const request = fn(tx.objectStore(store));
        tx.oncomplete = () => resolve(request.result as T);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      }),
  );
}

export function idbGet<T>(store: StoreName, key: string): Promise<T | undefined> {
  return run<T | undefined>(store, "readonly", (s) => s.get(key)).catch(() => undefined);
}

export function idbPut(store: StoreName, value: unknown, key?: string): Promise<void> {
  return run<unknown>(store, "readwrite", (s) => (key === undefined ? s.put(value) : s.put(value, key)))
    .then(() => undefined)
    .catch(() => undefined);
}

export function idbDelete(store: StoreName, key: string): Promise<void> {
  return run<unknown>(store, "readwrite", (s) => s.delete(key))
    .then(() => undefined)
    .catch(() => undefined);
}

export function idbAll<T>(store: StoreName): Promise<T[]> {
  return run<T[]>(store, "readonly", (s) => s.getAll()).catch(() => []);
}

/** Supprime les clés du magasin qui commencent par `prefix`. */
export function idbDeletePrefix(store: StoreName, prefix: string): Promise<void> {
  const range = IDBKeyRange.bound(prefix, `${prefix}￿`);
  return run<unknown>(store, "readwrite", (s) => s.delete(range))
    .then(() => undefined)
    .catch(() => undefined);
}
