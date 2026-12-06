"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAuth } from "@/features/auth/auth-context";
import { appCache } from "@/lib/cache/data-cache";
import { isNativePlatform } from "@/lib/mobile/capacitor";
import {
  isUserActivelyEditingDom,
  mergeRemoteSyncEvents,
  subscribeAccountLiveSync,
  type RemoteSyncEvent,
} from "@/lib/offline/live-sync";
import type {
  OfflineMutationKind,
  OfflineOutboxItem,
} from "@/lib/offline/conflict-engine";
import {
  deleteOutboxItem,
  deleteOutboxItemWithDependents,
  enqueueOfflineMutation,
  listOutboxForUser,
} from "@/lib/offline/offline-db";
import { syncUserOutbox, type SyncRunSummary } from "@/lib/offline/sync-engine";
import { ActionErrorPopup } from "@/components/action-error-popup";

const AUTO_SYNC_STORAGE_KEY = "koalify_auto_sync_enabled";
const AUTO_REFRESH_STORAGE_KEY = "koalify_auto_refresh_remote";

interface EnqueueInput {
  kind: OfflineMutationKind;
  entityKey: string;
  label: string;
  classId?: string;
  baseValue: unknown;
  localValue: unknown;
  payload: Record<string, unknown>;
}

interface OfflineContextType {
  isOnline: boolean;
  justReconnected: boolean;
  isCheckingNetwork: boolean;
  isSyncing: boolean;
  autoSyncEnabled: boolean;
  setAutoSyncEnabled: (enabled: boolean) => void;
  autoRefreshRemote: boolean;
  setAutoRefreshRemote: (enabled: boolean) => void;
  remoteUpdateNotice: RemoteSyncEvent | null;
  justAutoRefreshed: boolean;
  isRefreshingRemote: boolean;
  applyRemoteRefresh: () => Promise<void>;
  dismissRemoteUpdate: () => void;
  lastSyncedAt: number | null;
  outboxItems: OfflineOutboxItem[];
  pendingCount: number;
  conflictCount: number;
  errorCount: number;
  isSyncModalOpen: boolean;
  openSyncModal: () => void;
  closeSyncModal: () => void;
  refreshOutbox: () => Promise<OfflineOutboxItem[]>;
  checkConnectionNow: () => Promise<boolean>;
  queueMutation: (input: EnqueueInput) => Promise<OfflineOutboxItem | null>;
  syncNow: () => Promise<SyncRunSummary>;
  resolveConflict: (
    itemId: string,
    choice: "keep_local" | "keep_server"
  ) => Promise<void>;
  resolveAllConflicts: (choice: "keep_local" | "keep_server") => Promise<void>;
  discardOutboxItem: (itemId: string) => Promise<void>;
  showOnlineOnlyAlert: (actionLabel: string) => void;
}

const OfflineContext = createContext<OfflineContextType | undefined>(undefined);

function readAutoSyncPreference(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = localStorage.getItem(AUTO_SYNC_STORAGE_KEY);
    return raw === null ? true : raw === "true";
  } catch {
    return true;
  }
}

function readAutoRefreshPreference(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(AUTO_REFRESH_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function OfflineProvider({ children }: { children: React.ReactNode }) {
  const { supabase, currentUser } = useAuth();
  const userId = currentUser?.id ?? null;

  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [justReconnected, setJustReconnected] = useState<boolean>(false);
  const [isCheckingNetwork, setIsCheckingNetwork] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [autoSyncEnabled, setAutoSyncEnabledState] = useState<boolean>(() =>
    readAutoSyncPreference()
  );
  const [autoRefreshRemote, setAutoRefreshRemoteState] = useState<boolean>(() =>
    readAutoRefreshPreference()
  );
  const [remoteUpdateNotice, setRemoteUpdateNotice] =
    useState<RemoteSyncEvent | null>(null);
  const [justAutoRefreshed, setJustAutoRefreshed] = useState<boolean>(false);
  const [isRefreshingRemote, setIsRefreshingRemote] = useState<boolean>(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [outboxItems, setOutboxItems] = useState<OfflineOutboxItem[]>([]);
  const [isSyncModalOpen, setIsSyncModalOpen] = useState<boolean>(false);
  const [onlineOnlyAction, setOnlineOnlyAction] = useState<string | null>(null);

  const wasOfflineRef = useRef<boolean>(false);
  const reconnectTimerRef = useRef<number | null>(null);
  const autoSyncTimerRef = useRef<number | null>(null);
  const autoRefreshTimerRef = useRef<number | null>(null);
  const autoRefreshRemoteRef = useRef<boolean>(autoRefreshRemote);
  const outboxRef = useRef<OfflineOutboxItem[]>(outboxItems);
  const isSyncingRef = useRef<boolean>(isSyncing);
  const remoteUpdateNoticeRef = useRef<RemoteSyncEvent | null>(
    remoteUpdateNotice
  );

  useEffect(() => {
    autoRefreshRemoteRef.current = autoRefreshRemote;
  }, [autoRefreshRemote]);

  useEffect(() => {
    outboxRef.current = outboxItems;
  }, [outboxItems]);

  useEffect(() => {
    isSyncingRef.current = isSyncing;
  }, [isSyncing]);

  useEffect(() => {
    remoteUpdateNoticeRef.current = remoteUpdateNotice;
  }, [remoteUpdateNotice]);

  const setAutoSyncEnabled = useCallback((enabled: boolean) => {
    setAutoSyncEnabledState(enabled);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(AUTO_SYNC_STORAGE_KEY, String(enabled));
      } catch {
        // Ignore storage errors
      }
    }
  }, []);

  const setAutoRefreshRemote = useCallback((enabled: boolean) => {
    setAutoRefreshRemoteState(enabled);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(AUTO_REFRESH_STORAGE_KEY, String(enabled));
      } catch {
        // Ignore storage errors
      }
    }
  }, []);

  const dismissRemoteUpdate = useCallback(() => {
    setRemoteUpdateNotice(null);
  }, []);

  const applyRemoteRefresh = useCallback(
    async (explicitClassIds?: string[]) => {
      const targetClassIds =
        explicitClassIds ?? remoteUpdateNoticeRef.current?.classIds ?? [];
      setIsRefreshingRemote(true);
      setRemoteUpdateNotice(null);

      appCache.invalidateTag("attendance");
      appCache.invalidateTag("grades");
      appCache.invalidateTag("classes");
      appCache.invalidateTag("roster");
      appCache.invalidateTag("admin");
      if (userId) {
        appCache.invalidateTag(`student-${userId}`);
      }
      for (const cid of targetClassIds) {
        appCache.invalidateTag(`class-${cid}`);
      }

      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("koalify:sync-complete"));
        window.setTimeout(() => setIsRefreshingRemote(false), 300);
      } else {
        setIsRefreshingRemote(false);
      }
    },
    [userId]
  );

  useEffect(() => {
    if (!supabase || !userId || !isOnline) {
      queueMicrotask(() => setRemoteUpdateNotice(null));
      return;
    }

    const unsubscribe = subscribeAccountLiveSync(supabase, userId, (event) => {
      const safeToAutoRefresh =
        autoRefreshRemoteRef.current &&
        outboxRef.current.length === 0 &&
        !isSyncingRef.current &&
        !isUserActivelyEditingDom();

      if (safeToAutoRefresh) {
        void applyRemoteRefresh(event.classIds);
        setJustAutoRefreshed(true);
        if (autoRefreshTimerRef.current !== null) {
          window.clearTimeout(autoRefreshTimerRef.current);
        }
        autoRefreshTimerRef.current = window.setTimeout(() => {
          setJustAutoRefreshed(false);
        }, 3000);
      } else {
        setRemoteUpdateNotice((prev) => mergeRemoteSyncEvents(prev, event));
      }
    });

    return () => {
      unsubscribe();
      if (autoRefreshTimerRef.current !== null) {
        window.clearTimeout(autoRefreshTimerRef.current);
        autoRefreshTimerRef.current = null;
      }
    };
  }, [supabase, userId, isOnline, applyRemoteRefresh]);

  const refreshOutbox = useCallback(async (): Promise<OfflineOutboxItem[]> => {
    if (!userId) {
      setOutboxItems([]);
      return [];
    }
    const items = await listOutboxForUser(userId);
    setOutboxItems(items);
    return items;
  }, [userId]);

  // Load user-scoped outbox whenever authenticated user changes
  useEffect(() => {
    queueMicrotask(() => {
      void refreshOutbox();
    });
  }, [refreshOutbox]);

  // Connectivity monitoring (Capacitor Network + browser online/offline)
  const applyConnectivity = useCallback((connected: boolean) => {
    if (!connected) {
      wasOfflineRef.current = true;
      setIsOnline(false);
      setJustReconnected(false);
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
    } else {
      setIsOnline(true);
      if (wasOfflineRef.current) {
        wasOfflineRef.current = false;
        setJustReconnected(true);
        if (reconnectTimerRef.current !== null) {
          window.clearTimeout(reconnectTimerRef.current);
        }
        reconnectTimerRef.current = window.setTimeout(() => {
          setJustReconnected(false);
        }, 3200);
      }
    }
  }, []);

  useEffect(() => {
    let removeNativeListener: (() => Promise<void>) | null = null;

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      queueMicrotask(() => applyConnectivity(false));
    }

    const onOnline = () => applyConnectivity(true);
    const onOffline = () => applyConnectivity(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    if (isNativePlatform()) {
      void (async () => {
        try {
          const { Network } = await import("@capacitor/network");
          const status = await Network.getStatus();
          applyConnectivity(status.connected);

          const handle = await Network.addListener(
            "networkStatusChange",
            (nextStatus) => {
              applyConnectivity(nextStatus.connected);
            }
          );
          removeNativeListener = () => handle.remove();
        } catch {
          // Browser online/offline listeners stay active
        }
      })();
    }

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      if (removeNativeListener) void removeNativeListener();
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
    };
  }, [applyConnectivity]);

  const checkConnectionNow = useCallback(async (): Promise<boolean> => {
    setIsCheckingNetwork(true);
    try {
      if (isNativePlatform()) {
        const { Network } = await import("@capacitor/network");
        const status = await Network.getStatus();
        applyConnectivity(status.connected);
        return status.connected;
      }
      const online = typeof navigator !== "undefined" ? navigator.onLine : true;
      applyConnectivity(online);
      return online;
    } finally {
      window.setTimeout(() => setIsCheckingNetwork(false), 350);
    }
  }, [applyConnectivity]);

  const syncNow = useCallback(async (): Promise<SyncRunSummary> => {
    if (!supabase || !userId || !isOnline) {
      const current = await refreshOutbox();
      return {
        syncedCount: 0,
        conflictCount: current.filter((i) => i.status === "conflict").length,
        errorCount: current.filter((i) => i.status === "error").length,
        remainingCount: current.length,
      };
    }

    setIsSyncing(true);
    try {
      const summary = await syncUserOutbox(supabase, userId);
      if (summary.syncedCount > 0) {
        setLastSyncedAt(Date.now());
      }
      await refreshOutbox();
      if (summary.conflictCount > 0) {
        setIsSyncModalOpen(true);
      }
      return summary;
    } finally {
      setIsSyncing(false);
    }
  }, [supabase, userId, isOnline, refreshOutbox]);

  // Auto-sync when online & enabled & pending/error items exist
  useEffect(() => {
    if (!isOnline || !autoSyncEnabled || !supabase || !userId) return;
    const hasSyncable = outboxItems.some(
      (i) => i.status === "pending" || i.status === "error"
    );
    if (!hasSyncable || isSyncing) return;

    if (autoSyncTimerRef.current !== null) {
      window.clearTimeout(autoSyncTimerRef.current);
    }
    autoSyncTimerRef.current = window.setTimeout(() => {
      void syncNow();
    }, 650);

    return () => {
      if (autoSyncTimerRef.current !== null) {
        window.clearTimeout(autoSyncTimerRef.current);
        autoSyncTimerRef.current = null;
      }
    };
  }, [isOnline, autoSyncEnabled, supabase, userId, outboxItems, isSyncing, syncNow]);

  const queueMutation = useCallback(
    async (input: EnqueueInput): Promise<OfflineOutboxItem | null> => {
      if (!userId) return null;
      const item = await enqueueOfflineMutation({
        userId,
        ...input,
      });
      await refreshOutbox();
      return item;
    },
    [userId, refreshOutbox]
  );

  const resolveConflict = useCallback(
    async (itemId: string, choice: "keep_local" | "keep_server") => {
      if (!supabase || !userId) return;
      setIsSyncing(true);
      try {
        const summary = await syncUserOutbox(supabase, userId, {
          itemIds: [itemId],
          resolutionOverrides: { [itemId]: choice },
        });
        if (summary.syncedCount > 0) {
          setLastSyncedAt(Date.now());
        }
        await refreshOutbox();
      } finally {
        setIsSyncing(false);
      }
    },
    [supabase, userId, refreshOutbox]
  );

  const resolveAllConflicts = useCallback(
    async (choice: "keep_local" | "keep_server") => {
      if (!supabase || !userId) return;
      const conflictIds = outboxItems
        .filter((i) => i.status === "conflict")
        .map((i) => i.id);
      if (conflictIds.length === 0) return;

      const overrides: Record<string, "keep_local" | "keep_server"> = {};
      for (const id of conflictIds) {
        overrides[id] = choice;
      }

      setIsSyncing(true);
      try {
        const summary = await syncUserOutbox(supabase, userId, {
          itemIds: conflictIds,
          resolutionOverrides: overrides,
        });
        if (summary.syncedCount > 0) {
          setLastSyncedAt(Date.now());
        }
        await refreshOutbox();
      } finally {
        setIsSyncing(false);
      }
    },
    [supabase, userId, outboxItems, refreshOutbox]
  );

  const discardOutboxItem = useCallback(
    async (itemId: string) => {
      if (userId) {
        await deleteOutboxItemWithDependents(userId, itemId);
      } else {
        await deleteOutboxItem(itemId);
      }
      await refreshOutbox();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("koalify:sync-complete"));
      }
    },
    [userId, refreshOutbox]
  );

  const showOnlineOnlyAlert = useCallback((actionLabel: string) => {
    setOnlineOnlyAction(actionLabel);
  }, []);

  const counts = useMemo(() => {
    let pendingCount = 0;
    let conflictCount = 0;
    let errorCount = 0;
    for (const item of outboxItems) {
      if (item.status === "conflict") conflictCount += 1;
      else if (item.status === "error") errorCount += 1;
      else pendingCount += 1;
    }
    return { pendingCount, conflictCount, errorCount };
  }, [outboxItems]);

  return (
    <OfflineContext.Provider
      value={{
        isOnline,
        justReconnected,
        isCheckingNetwork,
        isSyncing,
        autoSyncEnabled,
        setAutoSyncEnabled,
        autoRefreshRemote,
        setAutoRefreshRemote,
        remoteUpdateNotice,
        justAutoRefreshed,
        isRefreshingRemote,
        applyRemoteRefresh,
        dismissRemoteUpdate,
        lastSyncedAt,
        outboxItems,
        pendingCount: counts.pendingCount,
        conflictCount: counts.conflictCount,
        errorCount: counts.errorCount,
        isSyncModalOpen,
        openSyncModal: () => setIsSyncModalOpen(true),
        closeSyncModal: () => setIsSyncModalOpen(false),
        refreshOutbox,
        checkConnectionNow,
        queueMutation,
        syncNow,
        resolveConflict,
        resolveAllConflicts,
        discardOutboxItem,
        showOnlineOnlyAlert,
      }}
    >
      {children}

      <ActionErrorPopup
        isOpen={Boolean(onlineOnlyAction)}
        title="Internet Connection Required"
        message={`"${onlineOnlyAction ?? "This action"}" requires an active internet connection because it updates shared live database records or storage.`}
        hint="Connect to Wi-Fi or mobile data and try again. Offline mode supports viewing cached data and queueing attendance, creating assessments, grades, class notes, notifications, excuse slips, and policy edits."
        onClose={() => setOnlineOnlyAction(null)}
      />
    </OfflineContext.Provider>
  );
}

export function useOffline() {
  const ctx = useContext(OfflineContext);
  if (!ctx) {
    throw new Error("useOffline must be used within an OfflineProvider");
  }
  return ctx;
}
