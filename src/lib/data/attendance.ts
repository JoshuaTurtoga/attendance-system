import type { SupabaseClient } from "@supabase/supabase-js";
import { appCache } from "@/lib/cache/data-cache";
import { notifyLocalDataCommitted } from "@/lib/offline/live-sync";
import type {
  AttendanceRecord,
  AttendanceStatus,
  ClassSession,
  ExcuseRequest,
  SessionType,
} from "@/types";
import { formatExcuseNotification, createNotification } from "@/lib/data/notifications";

export interface SessionRow {
  id: string;
  class_id: string;
  date: string;
  type: SessionType;
  title: string | null;
  notes: string | null;
  exempt_from_fda: boolean;
}

export interface AttendanceRow {
  id: string;
  class_id: string;
  student_id: string;
  date: string;
  status: AttendanceStatus;
  note: string | null;
  document_url: string | null;
  created_at: string;
}

export interface ExcuseRow {
  id: string;
  class_id: string;
  student_id: string;
  student_name: string;
  student_number: string;
  date: string;
  reason: string;
  document_url: string | null;
  status: "pending" | "approved" | "declined";
  rejection_reason: string | null;
  submitted_at: string;
  resolved_at: string | null;
}

export const SESSION_COLUMNS =
  "id,class_id,date,type,title,notes,exempt_from_fda";
export const ATTENDANCE_COLUMNS =
  "id,class_id,student_id,date,status,note,document_url,created_at";
export const EXCUSE_COLUMNS =
  "id,class_id,student_id,student_name,student_number,date,reason,document_url,status,rejection_reason,submitted_at,resolved_at";

export function mapSessionRow(row: SessionRow): ClassSession {
  return {
    id: row.id,
    classId: row.class_id,
    date: row.date,
    type: row.type,
    title: row.title ?? undefined,
    notes: row.notes ?? undefined,
    exemptFromFDA: row.exempt_from_fda,
  };
}

export function mapAttendanceRow(row: AttendanceRow): AttendanceRecord {
  return {
    id: row.id,
    classId: row.class_id,
    studentId: row.student_id,
    date: row.date,
    status: row.status,
    note: row.note ?? undefined,
    documentUrl: row.document_url ?? undefined,
    createdAt: row.created_at,
  };
}

export function mapExcuseRow(row: ExcuseRow): ExcuseRequest {
  return {
    id: row.id,
    classId: row.class_id,
    studentId: row.student_id,
    studentName: row.student_name,
    studentNumber: row.student_number,
    date: row.date,
    reason: row.reason,
    documentUrl: row.document_url ?? undefined,
    status: row.status,
    rejectionReason: row.rejection_reason ?? undefined,
    submittedAt: row.submitted_at,
    resolvedAt: row.resolved_at ?? undefined,
  };
}

export async function listSessions(
  client: SupabaseClient,
  classId: string
): Promise<ClassSession[]> {
  const { data, error } = await client
    .from("class_sessions")
    .select(SESSION_COLUMNS)
    .eq("class_id", classId)
    .order("date", { ascending: true });
  if (error) throw error;
  return (data as SessionRow[] | null ?? []).map(mapSessionRow);
}

/** Records (or updates) a dated session for the class. */
export async function upsertSession(
  client: SupabaseClient,
  classId: string,
  date: string,
  type: SessionType
): Promise<void> {
  const { error } = await client.from("class_sessions").upsert(
    { class_id: classId, date, type },
    { onConflict: "class_id,date" }
  );
  if (error) throw error;
  appCache.invalidateTag(`class-${classId}`);
  appCache.invalidateTag("attendance");
  notifyLocalDataCommitted("attendance", { classId });
}

export async function listAttendance(
  client: SupabaseClient,
  classId: string
): Promise<AttendanceRecord[]> {
  const { data, error } = await client
    .from("attendance_records")
    .select(ATTENDANCE_COLUMNS)
    .eq("class_id", classId)
    .order("date", { ascending: true });
  if (error) throw error;
  return (data as AttendanceRow[] | null ?? []).map(mapAttendanceRow);
}

/** Batch fetches attendance records across multiple classes in a single query. */
export async function listAttendanceForClasses(
  client: SupabaseClient,
  classIds: string[]
): Promise<AttendanceRecord[]> {
  if (classIds.length === 0) return [];
  const { data, error } = await client
    .from("attendance_records")
    .select(ATTENDANCE_COLUMNS)
    .in("class_id", classIds)
    .order("date", { ascending: true });
  if (error) throw error;
  return (data as AttendanceRow[] | null ?? []).map(mapAttendanceRow);
}

export interface AttendanceUpsertRow {
  studentId: string;
  date: string;
  status: AttendanceStatus;
  note?: string | null;
  documentUrl?: string | null;
}

/** Saves a roll-call / attendance snapshot for the class. */
export async function saveAttendance(
  client: SupabaseClient,
  classId: string,
  rows: AttendanceUpsertRow[]
): Promise<void> {
  if (rows.length === 0) return;
  const { error } = await client.from("attendance_records").upsert(
    rows.map((r) => ({
      class_id: classId,
      student_id: r.studentId,
      date: r.date,
      status: r.status,
      note: r.note ?? null,
      ...(r.documentUrl !== undefined ? { document_url: r.documentUrl } : {}),
    })),
    { onConflict: "class_id,student_id,date" }
  );
  if (error) {
    throw new Error(error.message || "Failed to save attendance.");
  }
  appCache.invalidateTag(`class-${classId}`);
  appCache.invalidateTag("attendance");
  notifyLocalDataCommitted("attendance", { classId });
}

export async function listExcuses(
  client: SupabaseClient,
  classId: string
): Promise<ExcuseRequest[]> {
  const { data, error } = await client
    .from("excuse_requests")
    .select(EXCUSE_COLUMNS)
    .eq("class_id", classId)
    .order("submitted_at", { ascending: false });
  if (error) throw error;
  return (data as ExcuseRow[] | null ?? []).map(mapExcuseRow);
}

/** Batch fetches excuse requests across multiple classes in a single query. */
export async function listExcusesForClasses(
  client: SupabaseClient,
  classIds: string[]
): Promise<ExcuseRequest[]> {
  if (classIds.length === 0) return [];
  const { data, error } = await client
    .from("excuse_requests")
    .select(EXCUSE_COLUMNS)
    .in("class_id", classIds)
    .order("submitted_at", { ascending: false });
  if (error) throw error;
  return (data as ExcuseRow[] | null ?? []).map(mapExcuseRow);
}

export interface SubmitExcuseInput {
  classId: string;
  studentId: string;
  submittedBy: string;
  studentName: string;
  studentNumber: string;
  date: string;
  reason: string;
  documentUrl?: string;
}

export async function submitExcuse(
  client: SupabaseClient,
  input: SubmitExcuseInput
): Promise<void> {
  const { error } = await client.from("excuse_requests").insert({
    class_id: input.classId,
    student_id: input.studentId,
    submitted_by: input.submittedBy,
    student_name: input.studentName,
    student_number: input.studentNumber,
    date: input.date,
    reason: input.reason,
    document_url: input.documentUrl ?? null,
  });
  if (error) throw error;
  appCache.invalidateTag(`class-${input.classId}`);
  appCache.invalidateTag("attendance");
  notifyLocalDataCommitted("excuses", { classId: input.classId });
}

/**
 * Approves an excuse slip: marks the request approved and records the date as
 * Excused (E) on the attendance sheet.
 */
export async function approveExcuse(
  client: SupabaseClient,
  request: ExcuseRequest
): Promise<void> {
  const { error: requestError } = await client
    .from("excuse_requests")
    .update({
      status: "approved",
      rejection_reason: null,
      resolved_at: new Date().toISOString(),
    })
    .eq("id", request.id);
  if (requestError) throw requestError;

  const { error: attendanceError } = await client
    .from("attendance_records")
    .upsert(
      {
        class_id: request.classId,
        student_id: request.studentId,
        date: request.date,
        status: "E",
        note: "Approved excuse slip",
      },
      { onConflict: "class_id,student_id,date" }
    );
  if (attendanceError) throw attendanceError;

  // App-level notification fallback
  try {
    const { data: rosterRow } = await client
      .from("roster_students")
      .select("user_id")
      .eq("id", request.studentId)
      .maybeSingle();

    const { data: classRow } = await client
      .from("classes")
      .select("course_code")
      .eq("id", request.classId)
      .maybeSingle();

    if (rosterRow?.user_id) {
      const courseCode = (classRow as { course_code: string } | null)?.course_code;
      const notif = formatExcuseNotification("approved", request.date, courseCode);
      await createNotification(client, {
        recipientId: rosterRow.user_id,
        classId: request.classId,
        kind: notif.kind,
        title: notif.title,
        body: notif.body,
      });
    }
  } catch {
    // Non-blocking fallback
  }

  appCache.invalidateTag(`class-${request.classId}`);
  appCache.invalidateTag("attendance");
  notifyLocalDataCommitted("excuses", { classId: request.classId });
  notifyLocalDataCommitted("attendance", { classId: request.classId });
}

export async function declineExcuse(
  client: SupabaseClient,
  requestId: string,
  reason: string
): Promise<void> {
  // App-level fallback notification before or alongside status update
  try {
    const { data: excRow } = await client
      .from("excuse_requests")
      .select("date, class_id, student_id")
      .eq("id", requestId)
      .maybeSingle();

    if (excRow) {
      const { data: rosterRow } = await client
        .from("roster_students")
        .select("user_id")
        .eq("id", excRow.student_id)
        .maybeSingle();

      const { data: classRow } = await client
        .from("classes")
        .select("course_code")
        .eq("id", excRow.class_id)
        .maybeSingle();

      const userId = (rosterRow as { user_id: string } | null)?.user_id;
      const courseCode = (classRow as { course_code: string } | null)?.course_code;
      if (userId && excRow.date) {
        const notif = formatExcuseNotification("declined", excRow.date, courseCode, reason);
        await createNotification(client, {
          recipientId: userId,
          classId: excRow.class_id,
          kind: notif.kind,
          title: notif.title,
          body: notif.body,
        });
      }
    }
  } catch {
    // Non-blocking fallback
  }

  const { error } = await client
    .from("excuse_requests")
    .update({
      status: "declined",
      rejection_reason: reason,
      resolved_at: new Date().toISOString(),
    })
    .eq("id", requestId);
  if (error) throw error;
  appCache.invalidateTag("attendance");
  notifyLocalDataCommitted("excuses");
}

export function extractStoragePath(
  urlOrPath: string,
  bucketName: string = "excuse-documents"
): string | null {
  if (!urlOrPath) return null;
  if (urlOrPath.startsWith("data:")) return null;
  const marker = `/${bucketName}/`;
  const idx = urlOrPath.indexOf(marker);
  if (idx !== -1) {
    const rawPath = urlOrPath.substring(idx + marker.length);
    return rawPath.split("?")[0];
  }
  if (!urlOrPath.startsWith("http://") && !urlOrPath.startsWith("https://")) {
    return urlOrPath;
  }
  return null;
}

export async function deleteStorageFile(
  client: SupabaseClient,
  bucketName: string,
  urlOrPath: string
): Promise<void> {
  const path = extractStoragePath(urlOrPath, bucketName);
  if (!path) return;
  try {
    await client.storage.from(bucketName).remove([path]);
  } catch (err) {
    console.warn("Storage deletion warning:", err);
  }
}

export interface UpdateExcuseInput {
  requestId: string;
  classId: string;
  date: string;
  reason: string;
  documentUrl?: string;
  oldDocumentUrl?: string;
}

export async function updateExcuse(
  client: SupabaseClient,
  input: UpdateExcuseInput
): Promise<void> {
  const { error } = await client
    .from("excuse_requests")
    .update({
      date: input.date,
      reason: input.reason,
      document_url: input.documentUrl ?? null,
    })
    .eq("id", input.requestId)
    .eq("status", "pending");

  if (error) throw error;

  if (
    input.oldDocumentUrl &&
    input.oldDocumentUrl !== input.documentUrl
  ) {
    await deleteStorageFile(client, "excuse-documents", input.oldDocumentUrl);
  }

  appCache.invalidateTag(`class-${input.classId}`);
  appCache.invalidateTag("attendance");
  notifyLocalDataCommitted("excuses", { classId: input.classId });
}

export async function cancelExcuse(
  client: SupabaseClient,
  requestId: string,
  classId: string,
  documentUrl?: string
): Promise<void> {
  const { error } = await client
    .from("excuse_requests")
    .delete()
    .eq("id", requestId)
    .eq("status", "pending");

  if (error) throw error;

  if (documentUrl) {
    await deleteStorageFile(client, "excuse-documents", documentUrl);
  }

  appCache.invalidateTag(`class-${classId}`);
  appCache.invalidateTag("attendance");
  notifyLocalDataCommitted("excuses", { classId });
}

export async function deleteSession(
  client: SupabaseClient,
  classId: string,
  date: string
): Promise<void> {
  const { error } = await client
    .from("class_sessions")
    .delete()
    .eq("class_id", classId)
    .eq("date", date);
  if (error) throw error;
  appCache.invalidateTag(`class-${classId}`);
  appCache.invalidateTag("attendance");
  notifyLocalDataCommitted("attendance", { classId });
}
