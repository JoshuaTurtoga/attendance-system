import type { SupabaseClient } from "@supabase/supabase-js";
import { appCache } from "@/lib/cache/data-cache";
import { notifyLocalDataCommitted } from "@/lib/offline/live-sync";
import type { JoinRequest, RosterStudent } from "@/types";
import { parseStudentName } from "@/lib/roster/roster-engine";
import {
  formatJoinNotification,
  formatDropNotification,
  formatDropWarningNotification,
  createNotification,
} from "@/lib/data/notifications";

export interface RosterRow {
  id: string;
  class_id: string;
  student_number: string;
  last_name: string;
  first_name: string;
  middle_initial: string | null;
  program: string;
  academic_level: string;
  user_id: string | null;
  avatar_url: string | null;
  is_dropped?: boolean | null;
  drop_reason?: string | null;
  dropped_at?: string | null;
}

export interface JoinRequestRow {
  id: string;
  class_id: string;
  requester_id: string | null;
  student_number: string;
  student_name: string;
  program: string;
  academic_level: string;
  photo_id_url: string | null;
  status: "pending" | "approved" | "declined";
  rejection_reason: string | null;
  submitted_at: string;
}

export const ROSTER_COLUMNS =
  "id,class_id,student_number,last_name,first_name,middle_initial,program,academic_level,user_id,avatar_url,is_dropped,drop_reason,dropped_at";

export const JOIN_REQUEST_COLUMNS =
  "id,class_id,requester_id,student_number,student_name,program,academic_level,photo_id_url,status,rejection_reason,submitted_at";

export function mapRosterRow(row: RosterRow): RosterStudent {
  return {
    id: row.id,
    classId: row.class_id,
    studentNumber: row.student_number,
    lastName: row.last_name,
    firstName: row.first_name,
    middleInitial: row.middle_initial ?? undefined,
    program: row.program,
    academicLevel: row.academic_level,
    userId: row.user_id ?? undefined,
    avatarUrl: row.avatar_url ?? undefined,
    isDropped: Boolean(row.is_dropped),
    dropReason: row.drop_reason ?? undefined,
    droppedAt: row.dropped_at ?? undefined,
  };
}

export function mapJoinRequestRow(row: JoinRequestRow): JoinRequest {
  return {
    id: row.id,
    classId: row.class_id,
    requesterId: row.requester_id ?? undefined,
    studentNumber: row.student_number,
    studentName: row.student_name,
    program: row.program,
    academicLevel: row.academic_level,
    photoIdUrl: row.photo_id_url ?? "",
    status: row.status,
    rejectionReason: row.rejection_reason ?? undefined,
    submittedAt: row.submitted_at,
  };
}

export async function listRoster(
  client: SupabaseClient,
  classId: string
): Promise<RosterStudent[]> {
  const { data, error } = await client
    .from("roster_students")
    .select(ROSTER_COLUMNS)
    .eq("class_id", classId)
    .order("last_name", { ascending: true });
  if (error) throw error;
  return (data as RosterRow[] | null ?? []).map(mapRosterRow);
}

export interface RosterImportRow {
  studentNumber: string;
  lastName: string;
  firstName: string;
  middleInitial?: string;
  program: string;
  academicLevel: string;
}

/** Adds pasted/imported students to a class roster, ignoring duplicates. */
export async function importRosterStudents(
  client: SupabaseClient,
  classId: string,
  students: RosterImportRow[]
): Promise<void> {
  if (students.length === 0) return;
  const { error } = await client.from("roster_students").upsert(
    students.map((s) => ({
      class_id: classId,
      student_number: s.studentNumber,
      last_name: s.lastName,
      first_name: s.firstName,
      middle_initial: s.middleInitial ?? null,
      program: s.program,
      academic_level: s.academicLevel,
    })),
    { onConflict: "class_id,student_number" }
  );
  if (error) throw error;
  appCache.invalidateTag(`class-${classId}`);
  appCache.invalidateTag("roster");
  appCache.invalidateTag("admin");
  notifyLocalDataCommitted("roster", { classId });
}

export async function listJoinRequests(
  client: SupabaseClient,
  classId: string
): Promise<JoinRequest[]> {
  const { data, error } = await client
    .from("join_requests")
    .select(JOIN_REQUEST_COLUMNS)
    .eq("class_id", classId)
    .order("submitted_at", { ascending: false });
  if (error) throw error;
  return (data as JoinRequestRow[] | null ?? []).map(mapJoinRequestRow);
}

/** Join applications submitted by the signed-in student, newest first. */
export async function listMyJoinRequests(
  client: SupabaseClient,
  userId: string
): Promise<JoinRequest[]> {
  const { data, error } = await client
    .from("join_requests")
    .select(JOIN_REQUEST_COLUMNS)
    .eq("requester_id", userId)
    .order("submitted_at", { ascending: false });
  if (error) throw error;
  return (data as JoinRequestRow[] | null ?? []).map(mapJoinRequestRow);
}

/** The roster rows linked to the signed-in student, across every class. */
export async function listMyRosterEntries(
  client: SupabaseClient,
  userId: string
): Promise<RosterStudent[]> {
  const { data, error } = await client
    .from("roster_students")
    .select(ROSTER_COLUMNS)
    .eq("user_id", userId);
  if (error) throw error;
  return (data as RosterRow[] | null ?? []).map(mapRosterRow);
}

/** Returns the enrolled headcount for every class the caller can see. */
export async function listRosterCounts(
  client: SupabaseClient
): Promise<Record<string, number>> {
  const { data, error } = await client
    .from("roster_students")
    .select("class_id");
  if (error) throw error;

  const counts: Record<string, number> = {};
  for (const row of (data as { class_id: string }[] | null) ?? []) {
    counts[row.class_id] = (counts[row.class_id] ?? 0) + 1;
  }
  return counts;
}

export interface SubmitJoinRequestInput {
  classId: string;
  requesterId: string;
  studentNumber: string;
  studentName: string;
  program: string;
  academicLevel: string;
  photoIdUrl?: string;
}

export async function submitJoinRequest(
  client: SupabaseClient,
  input: SubmitJoinRequestInput
): Promise<void> {
  const { error } = await client.from("join_requests").insert({
    class_id: input.classId,
    requester_id: input.requesterId,
    student_number: input.studentNumber,
    student_name: input.studentName,
    program: input.program,
    academic_level: input.academicLevel,
    photo_id_url: input.photoIdUrl ?? null,
  });
  if (error) throw error;
  appCache.invalidateTag(`class-${input.classId}`);
  appCache.invalidateTag("roster");
}

/**
 * Approves a join request and links the student to their roster row
 * (creating the row when the applicant was not pre-listed).
 */
export async function approveJoinRequest(
  client: SupabaseClient,
  request: JoinRequest
): Promise<void> {
  const { error: requestError } = await client
    .from("join_requests")
    .update({ status: "approved", rejection_reason: null })
    .eq("id", request.id);
  if (requestError) throw requestError;

  // App-level notice fallback
  if (request.requesterId) {
    try {
      const { data: classRow } = await client
        .from("classes")
        .select("course_code, course_title")
        .eq("id", request.classId)
        .maybeSingle();

      if (classRow) {
        const notif = formatJoinNotification("approved", classRow.course_code, classRow.course_title);
        await createNotification(client, {
          recipientId: request.requesterId,
          classId: request.classId,
          kind: notif.kind,
          title: notif.title,
          body: notif.body,
        });
      }
    } catch {
      // Non-blocking fallback
    }
  }

  const { data: existing, error: lookupError } = await client
    .from("roster_students")
    .select("id")
    .eq("class_id", request.classId)
    .eq("student_number", request.studentNumber)
    .maybeSingle();
  if (lookupError) throw lookupError;

  if (existing) {
    const { error } = await client
      .from("roster_students")
      .update({
        user_id: request.requesterId ?? null,
        avatar_url: request.photoIdUrl || null,
      })
      .eq("id", (existing as { id: string }).id);
    if (error) throw error;
    appCache.invalidateTag(`class-${request.classId}`);
    appCache.invalidateTag("roster");
    appCache.invalidateTag("admin");
    notifyLocalDataCommitted("roster", { classId: request.classId });
    return;
  }

  const parsed = parseStudentName(request.studentName);
  const { error: insertError } = await client.from("roster_students").insert({
    class_id: request.classId,
    student_number: request.studentNumber,
    last_name: parsed.lastName,
    first_name: parsed.firstName,
    middle_initial: parsed.middleInitial ?? null,
    program: request.program,
    academic_level: request.academicLevel,
    user_id: request.requesterId ?? null,
    avatar_url: request.photoIdUrl || null,
  });
  if (insertError) throw insertError;
  appCache.invalidateTag(`class-${request.classId}`);
  appCache.invalidateTag("roster");
  appCache.invalidateTag("admin");
  notifyLocalDataCommitted("roster", { classId: request.classId });
}

export async function declineJoinRequest(
  client: SupabaseClient,
  requestId: string,
  reason: string
): Promise<void> {
  // App-level fallback notification before or alongside status update
  try {
    const { data: reqRow } = await client
      .from("join_requests")
      .select("requester_id, class_id")
      .eq("id", requestId)
      .maybeSingle();

    if (reqRow?.requester_id) {
      let courseCode = "Class";
      if (reqRow.class_id) {
        const { data: classRow } = await client
          .from("classes")
          .select("course_code")
          .eq("id", reqRow.class_id)
          .maybeSingle();
        courseCode = (classRow as { course_code: string } | null)?.course_code || "Class";
      }
      const notif = formatJoinNotification("declined", courseCode, undefined, reason);
      await createNotification(client, {
        recipientId: reqRow.requester_id,
        classId: reqRow.class_id,
        kind: notif.kind,
        title: notif.title,
        body: notif.body,
      });
    }
  } catch {
    // Non-blocking fallback
  }

  const { error } = await client
    .from("join_requests")
    .update({ status: "declined", rejection_reason: reason })
    .eq("id", requestId);
  if (error) throw error;
  appCache.invalidateTag("roster");
  notifyLocalDataCommitted("roster");
}

export async function deleteRosterStudent(
  client: SupabaseClient,
  studentId: string
): Promise<void> {
  const { error } = await client.from("roster_students").delete().eq("id", studentId);
  if (error) throw error;
  appCache.invalidateTag("roster");
  appCache.invalidateTag("admin");
  notifyLocalDataCommitted("roster");
}

/**
 * Links a Koalify user account to an existing roster student row (and optionally
 * updates the roster row's photo/avatar URL).
 */
export async function linkAccountToRosterStudent(
  client: SupabaseClient,
  params: {
    rosterStudentId: string;
    classId: string;
    userId: string;
    avatarUrl?: string;
  }
): Promise<void> {
  const payload: Record<string, string | null> = { user_id: params.userId };
  if (params.avatarUrl) {
    payload.avatar_url = params.avatarUrl;
  }
  const { error } = await client
    .from("roster_students")
    .update(payload)
    .eq("id", params.rosterStudentId);
  if (error) throw error;
  appCache.invalidateTag(`class-${params.classId}`);
  appCache.invalidateTag("roster");
  notifyLocalDataCommitted("roster", { classId: params.classId });
}

/** Unlinks a Koalify user account from a roster student row. */
export async function unlinkAccountFromRosterStudent(
  client: SupabaseClient,
  rosterStudentId: string,
  classId: string
): Promise<void> {
  const { error } = await client
    .from("roster_students")
    .update({ user_id: null })
    .eq("id", rosterStudentId);
  if (error) throw error;
  appCache.invalidateTag(`class-${classId}`);
  appCache.invalidateTag("roster");
  notifyLocalDataCommitted("roster", { classId });
}

/**
 * Marks a roster student as dropped with a required reason, and notifies their
 * linked Koalify account (if linked).
 */
export async function dropRosterStudent(
  client: SupabaseClient,
  params: {
    studentId: string;
    classId: string;
    reason: string;
    courseCode: string;
    courseTitle: string;
    userId?: string;
  }
): Promise<void> {
  const cleanReason = params.reason.trim();
  const { error } = await client
    .from("roster_students")
    .update({
      is_dropped: true,
      drop_reason: cleanReason,
      dropped_at: new Date().toISOString(),
    })
    .eq("id", params.studentId);
  if (error) throw error;

  if (params.userId) {
    const notif = formatDropNotification(
      params.courseCode,
      params.courseTitle,
      cleanReason
    );
    await createNotification(client, {
      recipientId: params.userId,
      classId: params.classId,
      kind: notif.kind,
      title: notif.title,
      body: notif.body,
    });
  }

  appCache.invalidateTag(`class-${params.classId}`);
  appCache.invalidateTag("roster");
  notifyLocalDataCommitted("roster", { classId: params.classId });
}

/** Restores a previously dropped roster student back to active status. */
export async function restoreDroppedStudent(
  client: SupabaseClient,
  studentId: string,
  classId: string
): Promise<void> {
  const { error } = await client
    .from("roster_students")
    .update({
      is_dropped: false,
      drop_reason: null,
      dropped_at: null,
    })
    .eq("id", studentId);
  if (error) throw error;
  appCache.invalidateTag(`class-${classId}`);
  appCache.invalidateTag("roster");
  notifyLocalDataCommitted("roster", { classId });
}

/** Sends a drop-eligibility warning notification to a linked student's Koalify account. */
export async function sendDropWarningNotification(
  client: SupabaseClient,
  params: {
    classId: string;
    userId: string;
    courseCode: string;
    courseTitle: string;
    reason: string;
  }
): Promise<void> {
  const notif = formatDropWarningNotification(
    params.courseCode,
    params.courseTitle,
    params.reason
  );
  await createNotification(client, {
    recipientId: params.userId,
    classId: params.classId,
    kind: notif.kind,
    title: notif.title,
    body: notif.body,
  });
}
