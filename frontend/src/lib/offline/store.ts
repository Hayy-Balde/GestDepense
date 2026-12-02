import { create } from "zustand";
import type { HttpMethod } from "./policy";

export type QueuedStatus = "pending" | "rejected";

export interface QueuedError {
  status: number;
  message: string;
  code?: string;
  /** Erreurs de validation (422), indexées par champ (`amount`, `entries.0.date`). */
  errors?: Record<string, string[]>;
  /** Version actuelle côté serveur (409 conflit). */
  current?: unknown;
}

/** Écriture saisie hors ligne, en attente d'envoi à l'API. */
export interface QueuedWrite {
  id: string;
  userId: string;
  method: HttpMethod;
  url: string;
  data: unknown;
  label: string;
  idempotencyKey: string;
  /** `updated_at` de la version vue au moment de la saisie (PUT/DELETE). */
  expectedUpdatedAt?: string;
  /** Identifiant provisoire de la ligne créée (`offline-…`), remplacé par le vrai à l'envoi. */
  tempId?: string;
  createdAt: string;
  attempts: number;
  status: QueuedStatus;
  error?: QueuedError;
}

interface OfflineState {
  /** Faux dès qu'une requête échoue faute de réseau, vrai au premier succès. */
  online: boolean;
  syncing: boolean;
  queue: QueuedWrite[];
  /** Date de la réponse en cache la plus ancienne affichée depuis la coupure. */
  servedFromCacheAt: string | null;
  lastSyncAt: string | null;
  /** Incrémenté après une synchronisation réussie : les pages se rechargent. */
  syncVersion: number;
  /** Session expirée pendant une synchronisation. */
  authRequired: boolean;
  /** Dernier téléchargement complet des données de l'utilisateur. */
  downloadedAt: string | null;
  /** Téléchargement complet en cours. */
  downloading: boolean;
  setOnline: (online: boolean) => void;
  setQueue: (queue: QueuedWrite[]) => void;
  setSyncing: (syncing: boolean) => void;
  noteCacheServed: (savedAt: string) => void;
  markSynced: (changed: boolean) => void;
  setAuthRequired: (value: boolean) => void;
  setDownload: (patch: { downloadedAt?: string | null; downloading?: boolean }) => void;
}

export const useOfflineStore = create<OfflineState>((set) => ({
  online: typeof navigator === "undefined" ? true : navigator.onLine,
  syncing: false,
  queue: [],
  servedFromCacheAt: null,
  lastSyncAt: null,
  syncVersion: 0,
  authRequired: false,
  downloadedAt: null,
  downloading: false,
  setOnline: (online) =>
    set((s) => (s.online === online ? s : { online, servedFromCacheAt: online ? null : s.servedFromCacheAt })),
  setQueue: (queue) => set({ queue }),
  setSyncing: (syncing) => set({ syncing }),
  noteCacheServed: (savedAt) =>
    set((s) => ({
      servedFromCacheAt: !s.servedFromCacheAt || savedAt < s.servedFromCacheAt ? savedAt : s.servedFromCacheAt,
    })),
  markSynced: (changed) =>
    set((s) => ({
      lastSyncAt: new Date().toISOString(),
      syncVersion: changed ? s.syncVersion + 1 : s.syncVersion,
    })),
  setAuthRequired: (authRequired) => set({ authRequired }),
  setDownload: (patch) => set(patch),
}));
