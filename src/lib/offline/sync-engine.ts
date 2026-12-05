"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { appCache } from "@/lib/cache/data-cache";
import { saveAttendance, submitExcuse, upsertSession } from "@/lib/data/attendance";
import { saveGrades } from "@/lib/data/grades";
import { createClassNote, deleteClassNote, updateClassNote } from "@/lib/data/notes";
import { markNotificationRead } from "@/lib/data/notifications";
import { fetchSystemPolicy, saveSystemPolicy } from "@/lib/data/admin";
import {
  classifyThreeWaySync,
  type AttendanceCellSnapshot,
  type AttendanceMutationPayload,
  type ExcuseSubmitPayload,
  type GradeCellSnapshot,
  type GradeMutationPayload,
  type NoteCreatePayload,
  type NoteDeletePayload,
  type NoteUpdatePayload,
  type NoteValueSnapshot,
  type NotificationReadPayload,
  type OfflineOutboxItem,
  type PolicyUpdatePayload,
} from "./conflict-engine";
import {
  deleteOutboxItem,
  isLikelyNetworkError,
  listOutboxForUser,
  updateOutboxItem,
} from "./offline-db";

export interface SyncRunSummary {
  syncedCount: number;
  conflictCount: number;
  errorCount: number;
  remainingCount: number;
}

const syncInFlightByUser = new Map<string, Promise<SyncRunSummary>>();

async function fetchLiveAttendanceSnapshot(
  supabase: SupabaseClient,
  classId: string,
  studentId: string,
  date: string
): Promise<AttendanceCellSnapshot | null> {
  const { data, error } = await supabase
    .from("attendance_records")
    .select("status,note")
    .eq("class_id", classId)
    .eq("student_id", studentId)
    .eq("date", date)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;
  const row = data as { status: AttendanceCellSnapshot["status"]; note: string | null };
  return {
    status: row.status ?? null,
    note: row.note ?? null,
  };
}

async function fetchLiveGradeSnapshot(
  supabase: SupabaseClient,
  gradeItemId: string,
  studentId: string
): Promise<GradeCellSnapshot | null> {
  const { data, error } = await supabase
    .from("student_grades")
    .select("score,feedback")
    .eq("grade_item_id", gradeItemId)
    .eq("student_id", studentId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;
  const row = data as { score: number | null; feedback: string | null };
  return {
    score: row.score === null || row.score === undefined ? null : Number(row.score),
    feedback: row.feedback ?? null,
  };
}

async function fetchLiveNoteSnapshot(
  supabase: SupabaseClient,
  noteId: string
): Promise<NoteValueSnapshot | null> {
  const { data, error } = await supabase
    .from("class_notes")
    .select("title,content,is_pinned")
    .eq("id", noteId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;
  const row = data as { title: string; content: string; is_pinned: boolean };
  return {
    title: row.title,
    content: row.content,
    isPinned: Boolean(row.is_pinned),
  };
}

function resolveDecision(
  item: OfflineOutboxItem,
  serverValue: unknown,
  override?: "keep_local" | "keep_server"
): "apply_local" | "already_synced" | "conflict" {
  if (override === "keep_local") return "apply_local";
  if (override === "keep_server") return "already_synced";
  return classifyThreeWaySync(
    item.kind,
    item.baseValue,
    item.localValue,
    serverValue
  );
}

async function processSingleOutboxItem(
  supabase: SupabaseClient,
  item: OfflineOutboxItem,
  override?: "keep_local" | "keep_server"
): Promise<"synced" | "conflict"> {
  if (override === "keep_server") {
    await deleteOutboxItem(item.id);
    return "synced";
  }

  switch (item.kind) {
    case "attendance_upsert": {
      const p = item.payload as unknown as AttendanceMutationPayload;
      const serverValue = await fetchLiveAttendanceSnapshot(
        supabase,
        p.classId,
        p.studentId,
        p.date
      );
      const decision = resolveDecision(item, serverValue, override);
      if (decision === "already_synced") {
        await deleteOutboxItem(item.id);
        return "synced";
      }
      if (decision === "conflict") {
        await updateOutboxItem({
          ...item,
          status: "conflict",
          serverValue,
          errorMessage: undefined,
          updatedAt: Date.now(),
        });
        return "conflict";
      }

      if (p.sessionType) {
        await upsertSession(supabase, p.classId, p.date, p.sessionType);
      }
      await saveAttendance(supabase, p.classId, [
        {
          studentId: p.studentId,
          date: p.date,
          status: p.status,
          note: p.note ?? null,
          ...(p.documentUrl !== undefined ? { documentUrl: p.documentUrl } : {}),
        },
      ]);
      await deleteOutboxItem(item.id);
      return "synced";
    }

    case "grade_upsert": {
      const p = item.payload as unknown as GradeMutationPayload;
      const serverValue = await fetchLiveGradeSnapshot(
        supabase,
        p.gradeItemId,
        p.studentId
      );
      const decision = resolveDecision(item, serverValue, override);
      if (decision === "already_synced") {
        await deleteOutboxItem(item.id);
        return "synced";
      }
      if (decision === "conflict") {
        await updateOutboxItem({
          ...item,
          status: "conflict",
          serverValue,
          errorMessage: undefined,
          updatedAt: Date.now(),
        });
        return "conflict";
      }

      await saveGrades(
        supabase,
        [
          {
            gradeItemId: p.gradeItemId,
            studentId: p.studentId,
            score: p.score,
            feedback: p.feedback ?? null,
          },
        ],
        p.classId
      );
      await deleteOutboxItem(item.id);
      return "synced";
    }

    case "note_create": {
      const p = item.payload as unknown as NoteCreatePayload;
      await createClassNote(supabase, {
        classId: p.classId,
        authorId: p.authorId,
        title: p.title,
        content: p.content,
        isPinned: p.isPinned,
      });
      await deleteOutboxItem(item.id);
      return "synced";
    }

    case "note_update": {
      const p = item.payload as unknown as NoteUpdatePayload;
      const serverValue = await fetchLiveNoteSnapshot(supabase, p.noteId);
      if (!serverValue) {
        if (override === "keep_local") {
          await deleteOutboxItem(item.id);
          return "synced";
        }
        await updateOutboxItem({
          ...item,
          status: "conflict",
          serverValue: null,
          errorMessage: "This note was deleted on the server.",
          updatedAt: Date.now(),
        });
        return "conflict";
      }

      const decision = resolveDecision(item, serverValue, override);
      if (decision === "already_synced") {
        await deleteOutboxItem(item.id);
        return "synced";
      }
      if (decision === "conflict") {
        await updateOutboxItem({
          ...item,
          status: "conflict",
          serverValue,
          errorMessage: undefined,
          updatedAt: Date.now(),
        });
        return "conflict";
      }

      await updateClassNote(supabase, p.noteId, p.classId, {
        title: p.title,
        content: p.content,
        isPinned: p.isPinned,
      });
      await deleteOutboxItem(item.id);
      return "synced";
    }

    case "note_delete": {
      const p = item.payload as unknown as NoteDeletePayload;
      const serverValue = await fetchLiveNoteSnapshot(supabase, p.noteId);
      if (!serverValue) {
        await deleteOutboxItem(item.id);
        return "synced";
      }
      const decision = resolveDecision(item, serverValue, override);
      if (decision === "conflict") {
        await updateOutboxItem({
          ...item,
          status: "conflict",
          serverValue,
          errorMessage: undefined,
          updatedAt: Date.now(),
        });
        return "conflict";
      }

      await deleteClassNote(supabase, p.noteId, p.classId);
      await deleteOutboxItem(item.id);
      return "synced";
    }

    case "notification_read": {
      const p = item.payload as unknown as NotificationReadPayload;
      await markNotificationRead(supabase, p.notificationId);
      await deleteOutboxItem(item.id);
      return "synced";
    }

    case "excuse_submit": {
      const p = item.payload as unknown as ExcuseSubmitPayload;
      await submitExcuse(supabase, {
        classId: p.classId,
        studentId: p.studentId,
        submittedBy: p.submittedBy,
        studentName: p.studentName,
        studentNumber: p.studentNumber,
        date: p.date,
        reason: p.reason,
        documentUrl: p.documentUrl,
      });
      await deleteOutboxItem(item.id);
      return "synced";
    }

    case "policy_update": {
      const p = item.payload as unknown as PolicyUpdatePayload;
      const serverValue = await fetchSystemPolicy(supabase);
      const decision = resolveDecision(item, serverValue, override);
      if (decision === "already_synced") {
        await deleteOutboxItem(item.id);
        return "synced";
      }
      if (decision === "conflict") {
        await updateOutboxItem({
          ...item,
          status: "conflict",
          serverValue,
          errorMessage: undefined,
          updatedAt: Date.now(),
        });
        return "conflict";
      }

      await saveSystemPolicy(supabase, p.config);
      await deleteOutboxItem(item.id);
      return "synced";
    }
  }
}

/**
 * Synchronizes queued offline mutations for `userId` using a per-user mutex.
 * Supports explicit resolution overrides (`keep_local` / `keep_server`) for conflicts.
 */
export async function syncUserOutbox(
  supabase: SupabaseClient,
  userId: string,
  options?: {
    resolutionOverrides?: Record<string, "keep_local" | "keep_server">;
    itemIds?: string[];
  }
): Promise<SyncRunSummary> {
  if (!userId) {
    return { syncedCount: 0, conflictCount: 0, errorCount: 0, remainingCount: 0 };
  }

  const existingPromise = syncInFlightByUser.get(userId);
  if (existingPromise) {
    return existingPromise;
  }

  const runPromise = (async (): Promise<SyncRunSummary> => {
    const items = await listOutboxForUser(userId);
    const overrides = options?.resolutionOverrides ?? {};
    const targetIds = options?.itemIds ? new Set(options.itemIds) : null;

    let syncedCount = 0;
    const touchedClasses = new Set<string>();

    for (const item of items) {
      if (targetIds && !targetIds.has(item.id)) {
        continue;
      }

      const override = overrides[item.id];
      if (item.status === "conflict" && !override) {
        continue;
      }

      await updateOutboxItem({
        ...item,
        status: "syncing",
        updatedAt: Date.now(),
      });

      try {
        const outcome = await processSingleOutboxItem(supabase, item, override);
        if (outcome === "synced") {
          syncedCount += 1;
          if (item.classId) touchedClasses.add(item.classId);
        }
      } catch (err) {
        if (isLikelyNetworkError(err)) {
          await updateOutboxItem({
            ...item,
            status: "pending",
            updatedAt: Date.now(),
          });
          break;
        }
        await updateOutboxItem({
          ...item,
          status: "error",
          errorMessage:
            err instanceof Error ? err.message : "Failed to sync item.",
          updatedAt: Date.now(),
        });
      }
    }

    if (syncedCount > 0) {
      appCache.invalidateTag("attendance");
      appCache.invalidateTag("grades");
      appCache.invalidateTag("admin");
      appCache.invalidateTag(`student-${userId}`);
      for (const cid of touchedClasses) {
        appCache.invalidateTag(`class-${cid}`);
      }
    }

    const remaining = await listOutboxForUser(userId);
    const finalSummary: SyncRunSummary = {
      syncedCount,
      conflictCount: remaining.filter((i) => i.status === "conflict").length,
      errorCount: remaining.filter((i) => i.status === "error").length,
      remainingCount: remaining.length,
    };

    if (syncedCount > 0 && typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("koalify:sync-complete", { detail: finalSummary })
      );
    }

    return finalSummary;
  })();

  syncInFlightByUser.set(userId, runPromise);
  try {
    return await runPromise;
  } finally {
    syncInFlightByUser.delete(userId);
  }
}
