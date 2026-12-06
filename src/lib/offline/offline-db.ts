"use client";

import {
  coalesceOutboxMutation,
  type GradeItemCreatePayload,
  type GradeMutationPayload,
  type OfflineMutationKind,
  type OfflineOutboxItem,
} from "./conflict-engine";

const DB_NAME = "koalify_offline_v1";
const DB_VERSION = 1;
const STORE_SNAPSHOTS = "snapshots";
const STORE_OUTBOX = "outbox";

interface SnapshotRecord<T = unknown> {
  key: string;
  userId: string;
  cacheKey: string;
  data: T;
  savedAt: number;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);

      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_SNAPSHOTS)) {
          db.createObjectStore(STORE_SNAPSHOTS, { keyPath: "key" });
        }
        if (!db.objectStoreNames.contains(STORE_OUTBOX)) {
          const outboxStore = db.createObjectStore(STORE_OUTBOX, {
            keyPath: "id",
          });
          outboxStore.createIndex("by_user", "userId", { unique: false });
        }
      };

      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

function makeSnapshotKey(userId: string, cacheKey: string): string {
  return `${userId}::${cacheKey}`;
}

export async function saveOfflineSnapshot<T>(
  userId: string,
  cacheKey: string,
  data: T
): Promise<void> {
  if (!userId) return;
  const db = await openOfflineDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_SNAPSHOTS, "readwrite");
      const store = tx.objectStore(STORE_SNAPSHOTS);
      const record: SnapshotRecord<T> = {
        key: makeSnapshotKey(userId, cacheKey),
        userId,
        cacheKey,
        data,
        savedAt: Date.now(),
      };
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadOfflineSnapshot<T>(
  userId: string,
  cacheKey: string
): Promise<{ data: T; savedAt: number } | null> {
  if (!userId) return null;
  const db = await openOfflineDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_SNAPSHOTS, "readonly");
      const store = tx.objectStore(STORE_SNAPSHOTS);
      const req = store.get(makeSnapshotKey(userId, cacheKey));
      req.onsuccess = () => {
        const res = req.result as SnapshotRecord<T> | undefined;
        if (!res) {
          resolve(null);
          return;
        }
        resolve({ data: res.data, savedAt: res.savedAt });
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function listOutboxForUser(
  userId: string
): Promise<OfflineOutboxItem[]> {
  if (!userId) return [];
  const db = await openOfflineDb();
  if (!db) return [];

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_OUTBOX, "readonly");
      const store = tx.objectStore(STORE_OUTBOX);
      const index = store.index("by_user");
      const req = index.getAll(userId);
      req.onsuccess = () => {
        const items = (req.result as OfflineOutboxItem[] | undefined) ?? [];
        items.sort((a, b) => a.createdAt - b.createdAt);
        resolve(items);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function enqueueOfflineMutation(input: {
  userId: string;
  kind: OfflineMutationKind;
  entityKey: string;
  label: string;
  classId?: string;
  baseValue: unknown;
  localValue: unknown;
  payload: Record<string, unknown>;
}): Promise<OfflineOutboxItem | null> {
  const db = await openOfflineDb();
  if (!db) return null;

  const existingItems = await listOutboxForUser(input.userId);
  // Look for matching mutation by entityKey (and matching kind, or note_create->note_update/delete)
  const existing =
    existingItems.find(
      (item) =>
        item.entityKey === input.entityKey &&
        (item.kind === input.kind ||
          (item.kind === "note_create" &&
            (input.kind === "note_update" || input.kind === "note_delete")))
    ) ?? null;

  const nextItem = coalesceOutboxMutation(existing, input, Date.now());

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_OUTBOX, "readwrite");
      const store = tx.objectStore(STORE_OUTBOX);
      if (nextItem === null) {
        if (existing) {
          store.delete(existing.id);
        }
      } else {
        store.put(nextItem);
      }
      tx.oncomplete = () => resolve(nextItem);
      tx.onerror = () => resolve(nextItem);
    } catch {
      resolve(nextItem);
    }
  });
}

export async function updateOutboxItem(
  item: OfflineOutboxItem
): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_OUTBOX, "readwrite");
      const store = tx.objectStore(STORE_OUTBOX);
      store.put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteOutboxItem(id: string): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_OUTBOX, "readwrite");
      const store = tx.objectStore(STORE_OUTBOX);
      store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Atomically rewrites all queued `grade_upsert` items pointing at `tempId`
 * to use the newly created server UUID `realId`.
 */
export async function remapOutboxGradeItemId(
  userId: string,
  tempId: string,
  realId: string
): Promise<number> {
  if (!userId || !tempId || !realId) return 0;
  const db = await openOfflineDb();
  if (!db) return 0;

  const existingItems = await listOutboxForUser(userId);
  const targets = existingItems.filter((item) => {
    if (item.kind !== "grade_upsert") return false;
    const p = item.payload as Partial<GradeMutationPayload>;
    return p.gradeItemId === tempId;
  });

  if (targets.length === 0) return 0;

  const now = Date.now();
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(STORE_OUTBOX, "readwrite");
      const store = tx.objectStore(STORE_OUTBOX);
      for (const item of targets) {
        const p = item.payload as Partial<GradeMutationPayload>;
        const studentId = p.studentId ?? "";
        store.put({
          ...item,
          entityKey: `grade::${realId}::${studentId}`,
          payload: {
            ...item.payload,
            gradeItemId: realId,
          },
          status: item.status === "error" ? "pending" : item.status,
          errorMessage: undefined,
          updatedAt: now,
        });
      }
      tx.oncomplete = () => resolve(targets.length);
      tx.onerror = () =>
        reject(tx.error ?? new Error("Failed to remap offline grade item ID."));
    } catch (err) {
      reject(err);
    }
  });
}

/**
 * Deletes an outbox item and—if it is an unsynced `grade_item_create`—also deletes
 * all dependent `grade_upsert` scores referencing its temporary ID in one transaction.
 */
export async function deleteOutboxItemWithDependents(
  userId: string,
  itemId: string
): Promise<string[]> {
  if (!userId || !itemId) return [];
  const db = await openOfflineDb();
  if (!db) return [];

  const existingItems = await listOutboxForUser(userId);
  const target = existingItems.find((item) => item.id === itemId);
  const idsToDelete = new Set<string>([itemId]);

  if (target?.kind === "grade_item_create") {
    const tempId = (target.payload as Partial<GradeItemCreatePayload>).tempId;
    if (tempId) {
      for (const item of existingItems) {
        if (item.kind !== "grade_upsert") continue;
        const p = item.payload as Partial<GradeMutationPayload>;
        if (p.gradeItemId === tempId) {
          idsToDelete.add(item.id);
        }
      }
    }
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_OUTBOX, "readwrite");
      const store = tx.objectStore(STORE_OUTBOX);
      for (const id of idsToDelete) {
        store.delete(id);
      }
      tx.oncomplete = () => resolve(Array.from(idsToDelete));
      tx.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

/**
 * Heuristic check for network/connectivity failures vs. server-side validation/RLS errors.
 */
export function isLikelyNetworkError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return true;
  }
  if (!err) return false;
  const msg =
    err instanceof Error
      ? `${err.name} ${err.message}`.toLowerCase()
      : String(err).toLowerCase();
  return (
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("network error") ||
    msg.includes("load failed") ||
    msg.includes("fetch failed") ||
    msg.includes("err_internet_disconnected") ||
    msg.includes("err_network") ||
    msg.includes("timeout") ||
    msg.includes("network request failed")
  );
}
