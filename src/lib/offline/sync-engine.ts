"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { appCache } from "@/lib/cache/data-cache";
import { saveAttendance, submitExcuse, upsertSession } from "@/lib/data/attendance";
import { createGradeItem, saveGrades } from "@/lib/data/grades";
import { createClassNote, deleteClassNote, updateClassNote } from "@/lib/data/notes";
import { markNotificationRead } from "@/lib/data/notifications";
import { fetchSystemPolicy, saveSystemPolicy } from "@/lib/data/admin";
import {
  classifyThreeWaySync,
  isOfflineGradeItemId,
  sortOutboxForSync,
  type AttendanceCellSnapshot,
  type AttendanceMutationPayload,
  type ExcuseSubmitPayload,
  type GradeCellSnapshot,
  type GradeItemCreatePayload,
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
  remapOutboxGradeItemId,
  updateOutboxItem,
} from "./offline-db";
import {
  publishExplicitSyncBroadcast,
  suppressLocalSyncBroadcast,
  type RemoteSyncScope,
} from "./live-sync";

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

async function findExistingServerGradeItem(
  supabase: SupabaseClient,
  p: GradeItemCreatePayload
): Promise<string | null> {
  const { data, error } = await supabase
    .from("grade_items")
    .select("id,title,category,date,max_score")
    .eq("class_id", p.classId)
    .eq("category", p.category)
    .eq("date", p.date)
    .eq("max_score", Number(p.maxScore));

  if (error || !data) return null;
  const normalizedTitle = p.title.trim().toLowerCase();
  const match = (data as Array<{ id: string; title: string }>).find(
    (row) => row.title.trim().toLowerCase() === normalizedTitle
  );
  return match?.id ?? null;
}

type ProcessItemOutcome =
  | { status: "synced"; remapped?: { tempId: string; realId: string } }
  | { status: "conflict" };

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
): Promise<ProcessItemOutcome> {
  if (override === "keep_server") {
    await deleteOutboxItem(item.id);
    return { status: "synced" };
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
        return { status: "synced" };
      }
      if (decision === "conflict") {
        await updateOutboxItem({
          ...item,
          status: "conflict",
          serverValue,
          errorMessage: undefined,
          updatedAt: Date.now(),
        });
        return { status: "conflict" };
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
      return { status: "synced" };
    }

    case "grade_item_create": {
      const p = item.payload as unknown as GradeItemCreatePayload;
      const existingId = await findExistingServerGradeItem(supabase, p);
      let realId = existingId;
      if (!realId) {
        const created = await createGradeItem(supabase, p.classId, {
          category: p.category,
          title: p.title,
          maxScore: Number(p.maxScore),
          weightPercentage: Number(p.weightPercentage),
          date: p.date,
        });
        realId = created.id;
      }

      // Persist child tempId -> realId remaps in IndexedDB before deleting the parent item
      await remapOutboxGradeItemId(item.userId, p.tempId, realId);
      await deleteOutboxItem(item.id);
      return {
        status: "synced",
        remapped: { tempId: p.tempId, realId },
      };
    }

    case "grade_upsert": {
      const p = item.payload as unknown as GradeMutationPayload;
      if (isOfflineGradeItemId(p.gradeItemId)) {
        throw new Error(
          "Waiting for parent assessment to sync before saving this score."
        );
      }
      const serverValue = await fetchLiveGradeSnapshot(
        supabase,
        p.gradeItemId,
        p.studentId
      );
      const decision = resolveDecision(item, serverValue, override);
      if (decision === "already_synced") {
        await deleteOutboxItem(item.id);
        return { status: "synced" };
      }
      if (decision === "conflict") {
        await updateOutboxItem({
          ...item,
          status: "conflict",
          serverValue,
          errorMessage: undefined,
          updatedAt: Date.now(),
        });
        return { status: "conflict" };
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
      return { status: "synced" };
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
      return { status: "synced" };
    }

    case "note_update": {
      const p = item.payload as unknown as NoteUpdatePayload;
      const serverValue = await fetchLiveNoteSnapshot(supabase, p.noteId);
      if (!serverValue) {
        if (override === "keep_local") {
          await deleteOutboxItem(item.id);
          return { status: "synced" };
        }
        await updateOutboxItem({
          ...item,
          status: "conflict",
          serverValue: null,
          errorMessage: "This note was deleted on the server.",
          updatedAt: Date.now(),
        });
        return { status: "conflict" };
      }

      const decision = resolveDecision(item, serverValue, override);
      if (decision === "already_synced") {
        await deleteOutboxItem(item.id);
        return { status: "synced" };
      }
      if (decision === "conflict") {
        await updateOutboxItem({
          ...item,
          status: "conflict",
          serverValue,
          errorMessage: undefined,
          updatedAt: Date.now(),
        });
        return { status: "conflict" };
      }

      await updateClassNote(supabase, p.noteId, p.classId, {
        title: p.title,
        content: p.content,
        isPinned: p.isPinned,
      });
      await deleteOutboxItem(item.id);
      return { status: "synced" };
    }

    case "note_delete": {
      const p = item.payload as unknown as NoteDeletePayload;
      const serverValue = await fetchLiveNoteSnapshot(supabase, p.noteId);
      if (!serverValue) {
        await deleteOutboxItem(item.id);
        return { status: "synced" };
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
        return { status: "conflict" };
      }

      await deleteClassNote(supabase, p.noteId, p.classId);
      await deleteOutboxItem(item.id);
      return { status: "synced" };
    }

    case "notification_read": {
      const p = item.payload as unknown as NotificationReadPayload;
      await markNotificationRead(supabase, p.notificationId);
      await deleteOutboxItem(item.id);
      return { status: "synced" };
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
      return { status: "synced" };
    }

    case "policy_update": {
      const p = item.payload as unknown as PolicyUpdatePayload;
      const serverValue = await fetchSystemPolicy(supabase);
      const decision = resolveDecision(item, serverValue, override);
      if (decision === "already_synced") {
        await deleteOutboxItem(item.id);
        return { status: "synced" };
      }
      if (decision === "conflict") {
        await updateOutboxItem({
          ...item,
          status: "conflict",
          serverValue,
          errorMessage: undefined,
          updatedAt: Date.now(),
        });
        return { status: "conflict" };
      }

      await saveSystemPolicy(supabase, p.config);
      await deleteOutboxItem(item.id);
      return { status: "synced" };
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
    const rawItems = await listOutboxForUser(userId);
    const items = sortOutboxForSync(rawItems);
    const overrides = options?.resolutionOverrides ?? {};
    const targetIds = options?.itemIds ? new Set(options.itemIds) : null;

    let syncedCount = 0;
    const touchedClasses = new Set<string>();
    const touchedScopes = new Set<RemoteSyncScope>();
    const remappedGradeItems = new Map<string, string>();
    const unresolvedTempGradeItemIds = new Set(
      items
        .filter((i) => i.kind === "grade_item_create")
        .map((i) => (i.payload as unknown as GradeItemCreatePayload).tempId)
    );

    await suppressLocalSyncBroadcast(async () => {
      for (const rawItem of items) {
        let item = rawItem;
        if (targetIds && !targetIds.has(item.id)) {
          continue;
        }

        if (item.kind === "grade_upsert") {
          const p = item.payload as Partial<GradeMutationPayload>;
          if (p.gradeItemId && remappedGradeItems.has(p.gradeItemId)) {
            const realId = remappedGradeItems.get(p.gradeItemId)!;
            const studentId = p.studentId ?? "";
            item = {
              ...item,
              entityKey: `grade::${realId}::${studentId}`,
              payload: {
                ...item.payload,
                gradeItemId: realId,
              },
            };
          } else if (
            p.gradeItemId &&
            isOfflineGradeItemId(p.gradeItemId) &&
            unresolvedTempGradeItemIds.has(p.gradeItemId)
          ) {
            continue;
          }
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
          if (outcome.status === "synced") {
            syncedCount += 1;
            if (item.classId) touchedClasses.add(item.classId);
            if (item.kind === "attendance_upsert") {
              touchedScopes.add("attendance");
            } else if (
              item.kind === "grade_item_create" ||
              item.kind === "grade_upsert"
            ) {
              touchedScopes.add("grades");
            } else if (
              item.kind === "note_create" ||
              item.kind === "note_update" ||
              item.kind === "note_delete"
            ) {
              touchedScopes.add("notes");
            } else if (item.kind === "excuse_submit") {
              touchedScopes.add("excuses");
            } else if (item.kind === "policy_update") {
              touchedScopes.add("policy");
            } else if (item.kind === "notification_read") {
              touchedScopes.add("notifications");
            }
            if (outcome.remapped) {
              remappedGradeItems.set(
                outcome.remapped.tempId,
                outcome.remapped.realId
              );
              unresolvedTempGradeItemIds.delete(outcome.remapped.tempId);
            }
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
    });

    if (syncedCount > 0) {
      appCache.invalidateTag("attendance");
      appCache.invalidateTag("grades");
      appCache.invalidateTag("admin");
      appCache.invalidateTag(`student-${userId}`);
      for (const cid of touchedClasses) {
        appCache.invalidateTag(`class-${cid}`);
      }
      publishExplicitSyncBroadcast({
        scopes: Array.from(touchedScopes),
        classIds: Array.from(touchedClasses),
        origin: "offline_sync",
      });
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
