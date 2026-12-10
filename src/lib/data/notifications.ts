import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import type { Notification } from "@/types";

export interface NotificationRow {
  id: string;
  recipient_id: string;
  class_id: string | null;
  kind: string;
  title: string;
  body: string | null;
  is_read: boolean;
  created_at: string;
}

export const NOTIFICATION_COLUMNS =
  "id,recipient_id,class_id,kind,title,body,is_read,created_at";

export function mapNotificationRow(row: NotificationRow): Notification {
  return {
    id: row.id,
    recipientId: row.recipient_id,
    classId: row.class_id ?? undefined,
    kind: row.kind,
    title: row.title,
    body: row.body ?? undefined,
    isRead: row.is_read,
    createdAt: row.created_at,
  };
}

export async function listNotifications(
  client: SupabaseClient,
  userId: string
): Promise<Notification[]> {
  const { data, error } = await client
    .from("notifications")
    .select(NOTIFICATION_COLUMNS)
    .eq("recipient_id", userId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data as NotificationRow[] | null ?? []).map(mapNotificationRow);
}

export async function markNotificationRead(
  client: SupabaseClient,
  id: string
): Promise<void> {
  const { error } = await client
    .from("notifications")
    .update({ is_read: true })
    .eq("id", id);
  if (error) throw error;
}

export interface CreateNotificationInput {
  recipientId: string;
  classId?: string | null;
  kind: string;
  title: string;
  body?: string | null;
}

export async function createNotification(
  client: SupabaseClient,
  input: CreateNotificationInput
): Promise<Notification | null> {
  const { data, error } = await client
    .from("notifications")
    .insert({
      recipient_id: input.recipientId,
      class_id: input.classId ?? null,
      kind: input.kind,
      title: input.title,
      body: input.body ?? null,
    })
    .select(NOTIFICATION_COLUMNS)
    .single();

  if (error) {
    // Non-blocking fallback: warning log rather than bubbling to caller
    console.warn("Failed to create in-app notification:", error.message);
    return null;
  }
  return mapNotificationRow(data as NotificationRow);
}

export function formatAttendanceNotification(
  statusCode: string,
  classCode?: string,
  dateStr?: string
): { title: string; body: string } {
  const nameMap: Record<string, string> = {
    P: "Present",
    L: "Late",
    A: "Absent",
    E: "Excused",
  };
  const statusName = nameMap[statusCode] || statusCode;
  const courseSuffix = classCode ? ` in ${classCode}` : "";
  const title = `Attendance: ${statusName}${courseSuffix}`;
  const dateFormatted = dateStr
    ? new Date(dateStr + "T00:00:00").toLocaleDateString("en-US", {
        month: "short",
        day: "2-digit",
        year: "numeric",
      })
    : dateStr || "today";
  const body = `You were marked ${statusName}${classCode ? ` for ${classCode}` : ""} on ${dateFormatted}.`;
  return { title, body };
}

export function formatGradeNotification(
  score: number,
  maxScore: number,
  itemTitle: string,
  classCode?: string,
  feedback?: string | null
): { title: string; body: string } {
  const pct = maxScore > 0 ? ((score / maxScore) * 100).toFixed(1) : null;
  const scoreText = pct !== null ? `${score}/${maxScore} (${pct}%)` : `${score}`;
  const title = `Grade: ${classCode || "Class Item"}`;
  let body = `Score recorded: ${scoreText} for "${itemTitle}".`;
  if (feedback && feedback.trim()) {
    body += ` Feedback: "${feedback.trim()}"`;
  }
  return { title, body };
}

export function formatJoinNotification(
  status: "approved" | "declined",
  classCode: string,
  className?: string,
  reason?: string | null
): { title: string; body: string; kind: string } {
  if (status === "approved") {
    return {
      kind: "join_approved",
      title: `Join Request Approved: ${classCode}`,
      body: `Your request to join ${classCode}${className ? ` (${className})` : ""} has been approved.`,
    };
  }
  const reasonText = reason && reason.trim() ? ` Reason: ${reason.trim()}` : "";
  return {
    kind: "join_declined",
    title: `Join Request Declined: ${classCode}`,
    body: `Your request to join ${classCode} was declined.${reasonText}`,
  };
}

export function formatExcuseNotification(
  status: "approved" | "declined",
  dateStr: string,
  classCode?: string,
  reason?: string | null
): { title: string; body: string; kind: string } {
  const dateFormatted = dateStr
    ? new Date(dateStr + "T00:00:00").toLocaleDateString("en-US", {
        month: "short",
        day: "2-digit",
        year: "numeric",
      })
    : dateStr;
  const classSuffix = classCode ? ` in ${classCode}` : "";

  if (status === "approved") {
    return {
      kind: "excuse_approved",
      title: `Excuse Slip Approved: ${classCode || "Class"}`,
      body: `Your excuse slip for ${dateFormatted}${classSuffix} has been approved.`,
    };
  }
  const reasonText = reason && reason.trim() ? ` Reason: ${reason.trim()}` : "";
  return {
    kind: "excuse_declined",
    title: `Excuse Slip Declined: ${classCode || "Class"}`,
    body: `Your excuse slip for ${dateFormatted}${classSuffix} was declined.${reasonText}`,
  };
}

export function formatClassRemovedNotification(
  classCode: string,
  className: string
): { title: string; body: string; kind: string } {
  return {
    kind: "class_removed",
    title: `Class Removed: ${classCode}`,
    body: `The class "${classCode} - ${className}" was removed by the instructor.`,
  };
}

export function formatDropNotification(
  classCode: string,
  className: string,
  reason: string
): { title: string; body: string; kind: string } {
  const cleanReason = reason.trim();
  return {
    kind: "student_dropped",
    title: `Dropped from ${classCode}`,
    body: `You have been marked as dropped from ${classCode} (${className}). Reason: ${cleanReason}`,
  };
}

export function formatDropWarningNotification(
  classCode: string,
  className: string,
  reason: string
): { title: string; body: string; kind: string } {
  const cleanReason = reason.trim();
  return {
    kind: "drop_warning",
    title: `Attendance Drop Warning: ${classCode}`,
    body: `You are at risk of being dropped from ${classCode} (${className}). ${cleanReason}`,
  };
}

interface NotificationChannelEntry {
  channel: RealtimeChannel;
  listeners: Set<(notification: Notification) => void>;
}

const notificationChannelMultiplexer = new WeakMap<
  SupabaseClient,
  Map<string, NotificationChannelEntry>
>();
let notificationChannelSeq = 0;

/**
 * Streams newly inserted notifications for a user over Supabase Realtime.
 * Multiplexes concurrent callers per (client, userId) onto a single channel so
 * calling this simultaneously from MobileRuntime and StudentHub never registers
 * duplicate `postgres_changes` callbacks on an already-subscribed channel.
 * Returns an unsubscribe function.
 */
export function subscribeToNotifications(
  client: SupabaseClient,
  userId: string,
  onInsert: (notification: Notification) => void
): () => void {
  if (!client || !userId) {
    return () => {};
  }

  let byUser = notificationChannelMultiplexer.get(client);
  if (!byUser) {
    byUser = new Map<string, NotificationChannelEntry>();
    notificationChannelMultiplexer.set(client, byUser);
  }

  let entry = byUser.get(userId);
  if (!entry) {
    const listeners = new Set<(notification: Notification) => void>();
    const channelTopic = `notifications:${userId}:${++notificationChannelSeq}`;
    let channel: RealtimeChannel | null = null;
    try {
      channel = client
        .channel(channelTopic)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "notifications",
            filter: `recipient_id=eq.${userId}`,
          },
          (payload) => {
            const notification = mapNotificationRow(payload.new as NotificationRow);
            for (const listener of [...listeners]) {
              try {
                listener(notification);
              } catch (err) {
                console.warn("Notification listener error:", err);
              }
            }
          }
        )
        .subscribe();
    } catch (err) {
      console.warn("Failed to subscribe to realtime notifications:", err);
      return () => {};
    }

    entry = { channel, listeners };
    byUser.set(userId, entry);
  }

  entry.listeners.add(onInsert);

  let unsubscribed = false;
  return () => {
    if (unsubscribed) return;
    unsubscribed = true;

    const currentMap = notificationChannelMultiplexer.get(client);
    const currentEntry = currentMap?.get(userId);
    if (!currentEntry) return;

    currentEntry.listeners.delete(onInsert);
    if (currentEntry.listeners.size === 0) {
      currentMap?.delete(userId);
      try {
        void client.removeChannel(currentEntry.channel);
      } catch {
        // Non-fatal during teardown
      }
    }
  };
}
