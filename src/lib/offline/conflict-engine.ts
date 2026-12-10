import type {
  AttendanceRecord,
  AttendanceStatus,
  ClassNote,
  ExcuseRequest,
  GradeCategory,
  GradeItem,
  Notification,
  SessionType,
  StudentGrade,
} from "../../types/index.ts";
import type { SystemPolicyConfig } from "../admin/admin-portal-engine.ts";

export const OFFLINE_GRADE_ITEM_PREFIX = "offline_gi_";

export function isOfflineGradeItemId(id: string): boolean {
  return typeof id === "string" && id.startsWith(OFFLINE_GRADE_ITEM_PREFIX);
}

export function generateOfflineGradeItemId(): string {
  return `${OFFLINE_GRADE_ITEM_PREFIX}${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;
}

export type OfflineMutationKind =
  | "attendance_upsert"
  | "grade_item_create"
  | "grade_upsert"
  | "note_create"
  | "note_update"
  | "note_delete"
  | "notification_read"
  | "excuse_submit"
  | "policy_update";

export type OfflineMutationStatus = "pending" | "syncing" | "conflict" | "error";

export interface OfflineOutboxItem {
  id: string;
  userId: string;
  kind: OfflineMutationKind;
  entityKey: string;
  label: string;
  classId?: string;
  baseValue: unknown;
  localValue: unknown;
  payload: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
  status: OfflineMutationStatus;
  serverValue?: unknown;
  errorMessage?: string;
}

export type ConflictDecision = "apply_local" | "already_synced" | "conflict";

export interface AttendanceCellSnapshot {
  status: AttendanceStatus | null;
  note: string | null;
}

export interface GradeCellSnapshot {
  score: number | null;
  feedback: string | null;
}

export interface NoteValueSnapshot {
  title: string;
  content: string;
  isPinned: boolean;
}

export interface AttendanceMutationPayload {
  classId: string;
  studentId: string;
  date: string;
  status: AttendanceStatus;
  note?: string | null;
  documentUrl?: string | null;
  sessionType?: SessionType;
}

export interface GradeItemCreatePayload {
  tempId: string;
  classId: string;
  category: GradeCategory;
  title: string;
  maxScore: number;
  weightPercentage: number;
  date: string;
}

export interface GradeMutationPayload {
  classId: string;
  gradeItemId: string;
  studentId: string;
  score: number | null;
  feedback?: string | null;
}

export interface NoteCreatePayload {
  tempId: string;
  classId: string;
  authorId: string;
  title: string;
  content: string;
  isPinned: boolean;
}

export interface NoteUpdatePayload {
  noteId: string;
  classId: string;
  title?: string;
  content?: string;
  isPinned?: boolean;
}

export interface NoteDeletePayload {
  noteId: string;
  classId: string;
}

export interface NotificationReadPayload {
  notificationId: string;
}

export interface ExcuseSubmitPayload {
  tempId: string;
  classId: string;
  studentId: string;
  submittedBy: string;
  studentName: string;
  studentNumber: string;
  date: string;
  reason: string;
  documentUrl?: string;
}

export interface PolicyUpdatePayload {
  config: SystemPolicyConfig;
}

function cleanOptionalText(val: unknown): string | null {
  if (val === undefined || val === null) return null;
  const trimmed = String(val).trim();
  return trimmed.length === 0 ? null : trimmed;
}

function cleanOptionalNumber(val: unknown): number | null {
  if (val === undefined || val === null || val === "") return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

/**
 * Normalizes a cell or entity snapshot into a canonical comparable structure
 * so harmless formatting differences (undefined vs null vs "") never trigger false conflicts.
 */
export function normalizeValueForComparison(
  kind: OfflineMutationKind,
  value: unknown
): unknown {
  if (value === undefined || value === null) return null;

  switch (kind) {
    case "attendance_upsert": {
      const v = value as Partial<AttendanceCellSnapshot>;
      const status = v.status ?? null;
      const note = cleanOptionalText(v.note);
      if (status === null && note === null) return null;
      return { status, note };
    }
    case "grade_item_create": {
      const v = value as Partial<GradeItemCreatePayload>;
      return {
        category: v.category ?? "quiz",
        title: (v.title ?? "").trim(),
        maxScore: Number(v.maxScore ?? 20),
        weightPercentage: Number(v.weightPercentage ?? 25),
        date: v.date ?? "",
      };
    }
    case "grade_upsert": {
      const v = value as Partial<GradeCellSnapshot>;
      const score = cleanOptionalNumber(v.score);
      const feedback = cleanOptionalText(v.feedback);
      if (score === null && feedback === null) return null;
      return { score, feedback };
    }
    case "note_create":
    case "note_update":
    case "note_delete": {
      const v = value as Partial<NoteValueSnapshot>;
      return {
        title: (v.title ?? "").trim(),
        content: (v.content ?? "").trim(),
        isPinned: Boolean(v.isPinned),
      };
    }
    case "notification_read": {
      const v = value as { isRead?: boolean } | boolean;
      if (typeof v === "boolean") return { isRead: v };
      return { isRead: Boolean(v.isRead) };
    }
    case "policy_update": {
      const v = value as Partial<SystemPolicyConfig>;
      return {
        activeTerm: (v.activeTerm ?? "").trim(),
        academicTerms: Array.isArray(v.academicTerms)
          ? v.academicTerms.map((t) => String(t).trim()).filter(Boolean)
          : [],
        miniTerm: cleanOptionalText(v.miniTerm),
        lateToAbsentRatio: Number(v.lateToAbsentRatio ?? 3),
        maxAbsenceThreshold: Number(v.maxAbsenceThreshold ?? 4),
        departments: Array.isArray(v.departments)
          ? v.departments.map((d) => String(d).trim()).filter(Boolean)
          : [],
      };
    }
    case "excuse_submit":
    default:
      return value;
  }
}

export function isValueEqual(
  kind: OfflineMutationKind,
  a: unknown,
  b: unknown
): boolean {
  const normA = normalizeValueForComparison(kind, a);
  const normB = normalizeValueForComparison(kind, b);
  return JSON.stringify(normA) === JSON.stringify(normB);
}

/**
 * Performs a per-cell/per-entity three-way comparison between:
 * - baseValue: what the server held when this device went offline / before first edit
 * - localValue: the user's offline edit
 * - serverValue: what the server holds right now during sync
 */
export function classifyThreeWaySync(
  kind: OfflineMutationKind,
  baseValue: unknown,
  localValue: unknown,
  serverValue: unknown
): ConflictDecision {
  if (isValueEqual(kind, serverValue, localValue)) {
    return "already_synced";
  }
  if (isValueEqual(kind, serverValue, baseValue)) {
    return "apply_local";
  }
  return "conflict";
}

function generateMutationId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `mut_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Coalesces a new offline mutation with an existing outbox item for the same
 * (userId, kind, entityKey). Critically preserves `existing.baseValue` so
 * subsequent offline edits never overwrite the true pre-offline baseline.
 *
 * Returns null when a local `note_create` is cancelled by a local `note_delete`.
 */
export function coalesceOutboxMutation(
  existing: OfflineOutboxItem | null,
  incoming: Omit<
    OfflineOutboxItem,
    "id" | "createdAt" | "updatedAt" | "status"
  >,
  now: number = Date.now()
): OfflineOutboxItem | null {
  if (existing) {
    if (
      existing.kind === "note_create" &&
      incoming.kind === "note_delete"
    ) {
      return null;
    }

    const nextKind =
      existing.kind === "note_create" && incoming.kind === "note_update"
        ? "note_create"
        : incoming.kind;

    const mergedPayload =
      existing.kind === "note_create" && incoming.kind === "note_update"
        ? {
            ...existing.payload,
            title:
              incoming.payload.title !== undefined
                ? incoming.payload.title
                : existing.payload.title,
            content:
              incoming.payload.content !== undefined
                ? incoming.payload.content
                : existing.payload.content,
            isPinned:
              incoming.payload.isPinned !== undefined
                ? incoming.payload.isPinned
                : existing.payload.isPinned,
          }
        : incoming.payload;

    return {
      ...existing,
      kind: nextKind,
      label: incoming.label || existing.label,
      classId: incoming.classId ?? existing.classId,
      // CRITICAL: always retain original pre-offline baseline!
      baseValue: existing.baseValue,
      localValue: incoming.localValue,
      payload: mergedPayload,
      updatedAt: now,
      status: "pending",
      serverValue: undefined,
      errorMessage: undefined,
    };
  }

  return {
    id: generateMutationId(),
    userId: incoming.userId,
    kind: incoming.kind,
    entityKey: incoming.entityKey,
    label: incoming.label,
    classId: incoming.classId,
    baseValue: incoming.baseValue,
    localValue: incoming.localValue,
    payload: incoming.payload,
    createdAt: now,
    updatedAt: now,
    status: "pending",
  };
}

const ATTENDANCE_LABELS: Record<AttendanceStatus, string> = {
  P: "Present (P)",
  L: "Late (L)",
  E: "Excused (E)",
  A: "Absent (A)",
};

const GRADE_CATEGORY_LABELS: Record<GradeCategory, string> = {
  quiz: "Quiz",
  performance_task: "Performance Task",
  exam: "Exam",
};

/**
 * Formats an offline base/local/server value into a concise human-readable
 * label for the Sync Center & Conflict Resolver dialog.
 */
export function formatOfflineValueSummary(
  kind: OfflineMutationKind,
  value: unknown
): string {
  const norm = normalizeValueForComparison(kind, value);

  switch (kind) {
    case "attendance_upsert": {
      if (!norm) return "Unmarked";
      const v = norm as AttendanceCellSnapshot;
      const statusStr = v.status
        ? ATTENDANCE_LABELS[v.status] || v.status
        : "Unmarked";
      return v.note ? `${statusStr} · "${v.note}"` : statusStr;
    }
    case "grade_item_create": {
      if (!norm) return "New Assessment";
      const v = norm as {
        category: GradeCategory;
        title: string;
        maxScore: number;
        weightPercentage: number;
        date: string;
      };
      const catLabel = GRADE_CATEGORY_LABELS[v.category] || v.category;
      return `${catLabel} · "${v.title}" (${v.maxScore} pts, ${v.weightPercentage}% · ${v.date})`;
    }
    case "grade_upsert": {
      if (!norm) return "Ungraded (--)";
      const v = norm as GradeCellSnapshot;
      const scoreStr = v.score !== null ? String(v.score) : "Ungraded (--)";
      return v.feedback ? `${scoreStr} · "${v.feedback}"` : scoreStr;
    }
    case "note_create":
    case "note_update":
    case "note_delete": {
      if (!norm) return "Deleted / Not found";
      const v = norm as NoteValueSnapshot;
      const pinTag = v.isPinned ? " [Pinned]" : "";
      const preview =
        v.content.length > 60 ? `${v.content.slice(0, 57)}...` : v.content;
      return `"${v.title}"${pinTag}${preview ? ` — ${preview}` : ""}`;
    }
    case "notification_read": {
      const v = norm as { isRead?: boolean } | null;
      return v?.isRead ? "Read" : "Unread";
    }
    case "excuse_submit": {
      const v = value as Partial<ExcuseSubmitPayload> | null;
      if (!v) return "Draft excuse";
      return `${v.date ?? ""} · ${v.reason ?? "Excuse request"}`.trim();
    }
    case "policy_update": {
      if (!norm) return "Default policy";
      const v = norm as SystemPolicyConfig;
      return `${v.activeTerm} · ${v.lateToAbsentRatio} late = 1 absent · FDA ≥ ${v.maxAbsenceThreshold} · ${v.departments.length} dept(s)`;
    }
    default:
      return JSON.stringify(norm);
  }
}

/**
 * Merges pending/conflicted local attendance edits onto a cached attendance list
 * so instructors continue seeing their offline roll-call/table edits across reloads.
 */
export function applyOutboxToAttendance(
  records: AttendanceRecord[],
  outboxItems: OfflineOutboxItem[],
  classId: string
): AttendanceRecord[] {
  const relevant = outboxItems.filter(
    (item) =>
      item.kind === "attendance_upsert" &&
      (item.classId === classId ||
        (item.payload as Partial<AttendanceMutationPayload>).classId === classId)
  );
  if (relevant.length === 0) return records;

  const map = new Map<string, AttendanceRecord>();
  for (const r of records) {
    map.set(`${r.classId}::${r.studentId}::${r.date}`, r);
  }

  for (const item of relevant) {
    const p = item.payload as unknown as AttendanceMutationPayload;
    const key = `${p.classId}::${p.studentId}::${p.date}`;
    const existing = map.get(key);
    map.set(key, {
      id: existing?.id || `offline_att_${p.studentId}_${p.date}`,
      classId: p.classId,
      studentId: p.studentId,
      date: p.date,
      status: p.status,
      note: p.note ?? undefined,
      documentUrl: p.documentUrl ?? existing?.documentUrl,
      createdAt: existing?.createdAt || new Date(item.createdAt).toISOString(),
    });
  }

  return Array.from(map.values());
}

/**
 * Merges pending/conflicted local grade edits onto a cached grade list.
 */
export function applyOutboxToGrades(
  grades: StudentGrade[],
  outboxItems: OfflineOutboxItem[],
  classId: string
): StudentGrade[] {
  const relevant = outboxItems.filter(
    (item) =>
      item.kind === "grade_upsert" &&
      (item.classId === classId ||
        (item.payload as Partial<GradeMutationPayload>).classId === classId)
  );
  if (relevant.length === 0) return grades;

  const map = new Map<string, StudentGrade>();
  for (const g of grades) {
    map.set(`${g.gradeItemId}::${g.studentId}`, g);
  }

  for (const item of relevant) {
    const p = item.payload as unknown as GradeMutationPayload;
    const key = `${p.gradeItemId}::${p.studentId}`;
    const existing = map.get(key);
    map.set(key, {
      id: existing?.id || `offline_grade_${p.gradeItemId}_${p.studentId}`,
      gradeItemId: p.gradeItemId,
      studentId: p.studentId,
      score: p.score,
      feedback: p.feedback ?? undefined,
    });
  }

  return Array.from(map.values());
}

/**
 * Sorts queued mutations in dependency order so parent `grade_item_create`
 * items always execute before any dependent `grade_upsert` scores.
 */
export function sortOutboxForSync(
  items: OfflineOutboxItem[]
): OfflineOutboxItem[] {
  const priority = (kind: OfflineMutationKind): number =>
    kind === "grade_item_create" ? 0 : 1;

  return [...items].sort((a, b) => {
    const pDiff = priority(a.kind) - priority(b.kind);
    if (pDiff !== 0) return pDiff;
    return a.createdAt - b.createdAt;
  });
}

/**
 * Rewrites every queued `grade_upsert` mutation referencing `tempId` to use
 * the server-assigned UUID `realId`.
 */
export function remapGradeItemTempIdInOutbox(
  items: OfflineOutboxItem[],
  tempId: string,
  realId: string
): OfflineOutboxItem[] {
  return items.map((item) => {
    if (item.kind !== "grade_upsert") return item;
    const p = item.payload as Partial<GradeMutationPayload>;
    if (p.gradeItemId !== tempId) return item;

    const studentId = p.studentId ?? "";
    return {
      ...item,
      entityKey: `grade::${realId}::${studentId}`,
      payload: {
        ...item.payload,
        gradeItemId: realId,
      },
      status: item.status === "error" ? "pending" : item.status,
      errorMessage: undefined,
    };
  });
}

/**
 * Merges pending local assessment creations (`grade_item_create`) onto cached grade items.
 */
export function applyOutboxToGradeItems(
  items: GradeItem[],
  outboxItems: OfflineOutboxItem[],
  classId: string
): GradeItem[] {
  const relevant = outboxItems.filter(
    (item) =>
      item.kind === "grade_item_create" &&
      (item.classId === classId ||
        (item.payload as Partial<GradeItemCreatePayload>).classId === classId)
  );
  if (relevant.length === 0) return items;

  const next = [...items];
  for (const item of relevant) {
    const p = item.payload as unknown as GradeItemCreatePayload;
    if (!next.some((g) => g.id === p.tempId)) {
      next.push({
        id: p.tempId,
        classId: p.classId,
        category: p.category,
        title: p.title,
        maxScore: Number(p.maxScore),
        weightPercentage: Number(p.weightPercentage),
        date: p.date,
      });
    }
  }

  next.sort((a, b) => a.date.localeCompare(b.date));
  return next;
}

/**
 * Merges pending local note creations, updates, and deletions onto cached class notes.
 */
export function applyOutboxToNotes(
  notes: ClassNote[],
  outboxItems: OfflineOutboxItem[],
  classId: string
): ClassNote[] {
  const relevant = outboxItems.filter(
    (item) =>
      (item.kind === "note_create" ||
        item.kind === "note_update" ||
        item.kind === "note_delete") &&
      item.classId === classId
  );
  if (relevant.length === 0) return notes;

  let next = [...notes];
  for (const item of relevant) {
    if (item.kind === "note_create") {
      const p = item.payload as unknown as NoteCreatePayload;
      if (!next.some((n) => n.id === p.tempId)) {
        next.unshift({
          id: p.tempId,
          classId: p.classId,
          authorId: p.authorId,
          title: p.title,
          content: p.content,
          isPinned: p.isPinned,
          createdAt: new Date(item.createdAt).toISOString(),
          updatedAt: new Date(item.updatedAt).toISOString(),
        });
      }
    } else if (item.kind === "note_update") {
      const p = item.payload as unknown as NoteUpdatePayload;
      next = next.map((n) =>
        n.id === p.noteId
          ? {
              ...n,
              title: p.title !== undefined ? p.title : n.title,
              content: p.content !== undefined ? p.content : n.content,
              isPinned: p.isPinned !== undefined ? p.isPinned : n.isPinned,
              updatedAt: new Date(item.updatedAt).toISOString(),
            }
          : n
      );
    } else if (item.kind === "note_delete") {
      const p = item.payload as unknown as NoteDeletePayload;
      next = next.filter((n) => n.id !== p.noteId);
    }
  }

  next.sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    return b.createdAt.localeCompare(a.createdAt);
  });
  return next;
}

/**
 * Merges pending offline excuse drafts onto cached student excuse requests.
 */
export function applyOutboxToExcuses(
  excuses: ExcuseRequest[],
  outboxItems: OfflineOutboxItem[]
): ExcuseRequest[] {
  const relevant = outboxItems.filter((item) => item.kind === "excuse_submit");
  if (relevant.length === 0) return excuses;

  const next = [...excuses];
  for (const item of relevant) {
    const p = item.payload as unknown as ExcuseSubmitPayload;
    if (!next.some((e) => e.id === p.tempId)) {
      next.unshift({
        id: p.tempId,
        classId: p.classId,
        studentId: p.studentId,
        studentName: p.studentName,
        studentNumber: p.studentNumber,
        date: p.date,
        reason: p.reason,
        documentUrl: p.documentUrl,
        status: "pending",
        submittedAt: new Date(item.createdAt).toISOString(),
      });
    }
  }
  return next;
}

/**
 * Merges pending offline notification read-marks onto cached notifications.
 */
export function applyOutboxToNotifications(
  notifications: Notification[],
  outboxItems: OfflineOutboxItem[]
): Notification[] {
  const readIds = new Set(
    outboxItems
      .filter((item) => item.kind === "notification_read")
      .map(
        (item) => (item.payload as unknown as NotificationReadPayload).notificationId
      )
  );
  if (readIds.size === 0) return notifications;
  return notifications.map((n) =>
    readIds.has(n.id) ? { ...n, isRead: true } : n
  );
}

/**
 * Merges pending offline system policy edits onto cached admin policy config.
 */
export function applyOutboxToPolicy(
  policy: SystemPolicyConfig,
  outboxItems: OfflineOutboxItem[]
): SystemPolicyConfig {
  const pendingPolicy = outboxItems.find(
    (item) => item.kind === "policy_update"
  );
  if (!pendingPolicy) return policy;
  const p = pendingPolicy.payload as unknown as PolicyUpdatePayload;
  return p?.config ?? policy;
}
