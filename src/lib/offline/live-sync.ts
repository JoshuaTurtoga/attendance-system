import type { SupabaseClient } from "@supabase/supabase-js";

export type RemoteSyncScope =
  | "attendance"
  | "grades"
  | "notes"
  | "classes"
  | "roster"
  | "excuses"
  | "policy"
  | "notifications";

export interface RemoteSyncEvent {
  eventId: string;
  senderId: string;
  userId: string;
  scopes: RemoteSyncScope[];
  classIds?: string[];
  origin: "live" | "offline_sync";
  summary?: string;
  timestamp: number;
}

const BROADCAST_CHANNEL_NAME = "koalify_account_sync";
const DEBOUNCE_MS = 350;
const MAX_SEEN_IDS = 64;

let cachedInstanceId: string | null = null;

function generateId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `inst_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Unique identifier for this browser tab / mobile WebView instance so an
 * instance never notifies itself about its own writes.
 */
export function getClientInstanceId(): string {
  if (!cachedInstanceId) {
    cachedInstanceId = generateId();
  }
  return cachedInstanceId;
}

/**
 * Coalesces multiple incoming remote update notices into a single banner event
 * without duplicating scopes or class IDs.
 */
export function mergeRemoteSyncEvents(
  prev: RemoteSyncEvent | null,
  next: RemoteSyncEvent
): RemoteSyncEvent {
  if (!prev) return next;

  const scopes = Array.from(new Set([...prev.scopes, ...next.scopes]));
  const classIds = Array.from(
    new Set([...(prev.classIds ?? []), ...(next.classIds ?? [])])
  );

  return {
    eventId: next.eventId,
    senderId: next.senderId,
    userId: next.userId,
    scopes,
    classIds: classIds.length > 0 ? classIds : undefined,
    origin:
      prev.origin === "offline_sync" || next.origin === "offline_sync"
        ? "offline_sync"
        : "live",
    summary: next.summary || prev.summary,
    timestamp: Math.max(prev.timestamp, next.timestamp),
  };
}

const SCOPE_LABELS: Record<RemoteSyncScope, string> = {
  attendance: "Attendance",
  grades: "Grades",
  notes: "Class notes",
  classes: "Classes",
  roster: "Roster",
  excuses: "Excuse slips",
  policy: "System policy",
  notifications: "Notifications",
};

const SCOPE_LOWER_LABELS: Record<RemoteSyncScope, string> = {
  attendance: "attendance",
  grades: "grades",
  notes: "class notes",
  classes: "classes",
  roster: "roster",
  excuses: "excuse slips",
  policy: "system policy",
  notifications: "notifications",
};

/**
 * Returns restrained, factual copy describing what changed on another device.
 */
export function formatRemoteSyncBannerText(event: RemoteSyncEvent): string {
  if (event.origin === "offline_sync") {
    if (event.scopes.length === 1) {
      const label = SCOPE_LOWER_LABELS[event.scopes[0]];
      if (label) {
        return `Synced ${label} updates from another device`;
      }
    }
    return "Offline changes synced from another device";
  }

  if (event.scopes.length === 1) {
    const label = SCOPE_LABELS[event.scopes[0]];
    if (label) {
      return `${label} updated on another device`;
    }
  }

  if (event.scopes.length === 2) {
    const first = SCOPE_LABELS[event.scopes[0]];
    const second = SCOPE_LOWER_LABELS[event.scopes[1]];
    if (first && second) {
      return `${first} and ${second} updated on another device`;
    }
  }

  return "New changes uploaded from another device";
}

/**
 * Returns true when the user is mid-edit (dialog open or focused inside a form field)
 * so auto-refresh defers safely to a non-disruptive banner.
 */
export function isUserActivelyEditingDom(): boolean {
  if (typeof document === "undefined") return false;
  if (document.querySelector('[role="dialog"], [role="alertdialog"]')) {
    return true;
  }
  const active = document.activeElement as HTMLElement | null;
  if (!active) return false;
  const tag = active.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  return Boolean(active.isContentEditable);
}

type PublisherFn = (input: {
  scopes: RemoteSyncScope[];
  classIds?: string[];
  origin: "live" | "offline_sync";
  summary?: string;
}) => void;

let activePublisher: PublisherFn | null = null;
let suppressionDepth = 0;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
const pendingScopes = new Set<RemoteSyncScope>();
const pendingClassIds = new Set<string>();

function flushDebouncedLiveUpdate() {
  debounceTimer = null;
  if (pendingScopes.size === 0 || !activePublisher) {
    pendingScopes.clear();
    pendingClassIds.clear();
    return;
  }

  const scopes = Array.from(pendingScopes);
  const classIds = Array.from(pendingClassIds);
  pendingScopes.clear();
  pendingClassIds.clear();

  activePublisher({
    scopes,
    classIds: classIds.length > 0 ? classIds : undefined,
    origin: "live",
  });
}

/**
 * Runs `fn` with per-mutation live broadcasts suppressed (used during batch offline sync
 * so one consolidated `offline_sync` broadcast is sent at the end instead of per-cell chatter).
 */
export async function suppressLocalSyncBroadcast<T>(
  fn: () => Promise<T>
): Promise<T> {
  suppressionDepth += 1;
  try {
    return await fn();
  } finally {
    suppressionDepth = Math.max(0, suppressionDepth - 1);
  }
}

/**
 * Schedules a debounced cross-device broadcast after a successful live server write.
 */
export function notifyLocalDataCommitted(
  scope: RemoteSyncScope,
  details?: { classId?: string }
): void {
  if (typeof window === "undefined" || suppressionDepth > 0 || !activePublisher) {
    return;
  }

  pendingScopes.add(scope);
  if (details?.classId) {
    pendingClassIds.add(details.classId);
  }

  if (debounceTimer !== null) {
    clearTimeout(debounceTimer);
  }
  debounceTimer = setTimeout(flushDebouncedLiveUpdate, DEBOUNCE_MS);
}

/**
 * Immediately emits a consolidated cross-device broadcast (e.g. after offline outbox sync).
 */
export function publishExplicitSyncBroadcast(input: {
  scopes: RemoteSyncScope[];
  classIds?: string[];
  origin: "live" | "offline_sync";
  summary?: string;
}): void {
  if (typeof window === "undefined" || !activePublisher || input.scopes.length === 0) {
    return;
  }
  activePublisher(input);
}

/**
 * Subscribes to same-account update notifications across devices (Supabase Realtime Broadcast)
 * and across tabs in the same browser (`BroadcastChannel`).
 */
export function subscribeAccountLiveSync(
  supabase: SupabaseClient,
  userId: string,
  onRemoteUpdate: (event: RemoteSyncEvent) => void
): () => void {
  const senderId = getClientInstanceId();
  const seenIds = new Set<string>();
  const seenQueue: string[] = [];

  const handleIncoming = (raw: unknown) => {
    if (!raw || typeof raw !== "object") return;
    const evt = raw as Partial<RemoteSyncEvent>;
    if (
      !evt.eventId ||
      !evt.senderId ||
      evt.userId !== userId ||
      evt.senderId === senderId ||
      !Array.isArray(evt.scopes) ||
      evt.scopes.length === 0
    ) {
      return;
    }

    if (seenIds.has(evt.eventId)) return;
    seenIds.add(evt.eventId);
    seenQueue.push(evt.eventId);
    if (seenQueue.length > MAX_SEEN_IDS) {
      const oldest = seenQueue.shift();
      if (oldest) seenIds.delete(oldest);
    }

    onRemoteUpdate({
      eventId: evt.eventId,
      senderId: evt.senderId,
      userId: evt.userId,
      scopes: evt.scopes,
      classIds: Array.isArray(evt.classIds) ? evt.classIds : undefined,
      origin: evt.origin === "offline_sync" ? "offline_sync" : "live",
      summary: evt.summary,
      timestamp: typeof evt.timestamp === "number" ? evt.timestamp : Date.now(),
    });
  };

  let bc: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== "undefined") {
    try {
      bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      bc.onmessage = (msg) => handleIncoming(msg.data);
    } catch {
      bc = null;
    }
  }

  let channelSubscribed = false;
  const channel = supabase
    .channel(`account-sync:${userId}`, {
      config: { broadcast: { self: false, ack: false } },
    })
    .on("broadcast", { event: "data_updated" }, (message) => {
      handleIncoming(message?.payload);
    })
    .subscribe((status) => {
      channelSubscribed = status === "SUBSCRIBED";
    });

  const publisher: PublisherFn = (input) => {
    const event: RemoteSyncEvent = {
      eventId: generateId(),
      senderId,
      userId,
      scopes: input.scopes,
      classIds: input.classIds,
      origin: input.origin,
      summary: input.summary,
      timestamp: Date.now(),
    };

    if (channelSubscribed) {
      void channel.send({
        type: "broadcast",
        event: "data_updated",
        payload: event,
      });
    }

    if (bc) {
      try {
        bc.postMessage(event);
      } catch {
        // Ignore closed channel
      }
    }
  };

  activePublisher = publisher;

  return () => {
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    pendingScopes.clear();
    pendingClassIds.clear();
    if (activePublisher === publisher) {
      activePublisher = null;
    }
    if (bc) {
      try {
        bc.close();
      } catch {
        // Ignore
      }
    }
    void supabase.removeChannel(channel);
  };
}
