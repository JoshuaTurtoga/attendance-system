import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyThreeWaySync,
  coalesceOutboxMutation,
  formatOfflineValueSummary,
  applyOutboxToAttendance,
  applyOutboxToGradeItems,
  applyOutboxToGrades,
  applyOutboxToNotes,
  applyOutboxToPolicy,
  isOfflineGradeItemId,
  generateOfflineGradeItemId,
  sortOutboxForSync,
  remapGradeItemTempIdInOutbox,
  type OfflineOutboxItem,
} from "../src/lib/offline/conflict-engine.ts";
import {
  formatRemoteSyncBannerText,
  mergeRemoteSyncEvents,
  type RemoteSyncEvent,
} from "../src/lib/offline/live-sync.ts";
import {
  ensureFreshSupabaseSession,
  verifyActiveSessionOnEmptyRead,
} from "../src/lib/supabase/session-guard.ts";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_SYSTEM_POLICY } from "../src/lib/admin/admin-portal-engine.ts";

test("Offline Sync: classifyThreeWaySync handles apply_local, already_synced, and conflict for attendance", () => {
  // Server unchanged from baseValue -> apply_local
  assert.equal(
    classifyThreeWaySync(
      "attendance_upsert",
      { status: "P", note: null },
      { status: "L", note: "Traffic" },
      { status: "P", note: "" }
    ),
    "apply_local"
  );

  // Server already matches localValue -> already_synced
  assert.equal(
    classifyThreeWaySync(
      "attendance_upsert",
      null,
      { status: "A", note: null },
      { status: "A", note: "" }
    ),
    "already_synced"
  );

  // Server diverged from both baseValue and localValue -> conflict
  assert.equal(
    classifyThreeWaySync(
      "attendance_upsert",
      { status: "P", note: null },
      { status: "L", note: "Traffic" },
      { status: "E", note: "Medical" }
    ),
    "conflict"
  );
});

test("Offline Sync: classifyThreeWaySync handles grades, notes, and policies", () => {
  // Grade: base=18, local=20, server=18 -> apply_local
  assert.equal(
    classifyThreeWaySync(
      "grade_upsert",
      { score: 18, feedback: null },
      { score: 20, feedback: "Good" },
      { score: 18, feedback: "" }
    ),
    "apply_local"
  );

  // Grade: base=18, local=20, server=22 -> conflict
  assert.equal(
    classifyThreeWaySync(
      "grade_upsert",
      { score: 18, feedback: null },
      { score: 20, feedback: null },
      { score: 22, feedback: null }
    ),
    "conflict"
  );

  // Policy: server changed threshold while offline -> conflict
  assert.equal(
    classifyThreeWaySync(
      "policy_update",
      DEFAULT_SYSTEM_POLICY,
      { ...DEFAULT_SYSTEM_POLICY, maxAbsenceThreshold: 5 },
      { ...DEFAULT_SYSTEM_POLICY, maxAbsenceThreshold: 6 }
    ),
    "conflict"
  );
});

test("Offline Sync: coalesceOutboxMutation preserves original baseValue across repeated offline edits", () => {
  const first = coalesceOutboxMutation(
    null,
    {
      userId: "user-1",
      kind: "grade_upsert",
      entityKey: "grade::item-1::stu-1",
      label: "Quiz 1 · Doe, Jane",
      classId: "cls-1",
      baseValue: { score: 10, feedback: null },
      localValue: { score: 15, feedback: null },
      payload: {
        classId: "cls-1",
        gradeItemId: "item-1",
        studentId: "stu-1",
        score: 15,
        feedback: null,
      },
    },
    1000
  );
  assert.ok(first);
  assert.deepEqual(first.baseValue, { score: 10, feedback: null });

  // Second offline edit on the same cell passes stale local state as incoming baseValue,
  // but coalescing MUST keep the original pre-offline baseValue (score: 10)
  const second = coalesceOutboxMutation(
    first,
    {
      userId: "user-1",
      kind: "grade_upsert",
      entityKey: "grade::item-1::stu-1",
      label: "Quiz 1 · Doe, Jane",
      classId: "cls-1",
      baseValue: { score: 15, feedback: null },
      localValue: { score: 19, feedback: "Updated" },
      payload: {
        classId: "cls-1",
        gradeItemId: "item-1",
        studentId: "stu-1",
        score: 19,
        feedback: "Updated",
      },
    },
    2000
  );
  assert.ok(second);
  assert.equal(second.id, first.id);
  assert.deepEqual(second.baseValue, { score: 10, feedback: null });
  assert.deepEqual(second.localValue, { score: 19, feedback: "Updated" });
  assert.equal(second.updatedAt, 2000);
});

test("Offline Sync: coalesceOutboxMutation merges note_create+update and cancels note_create+delete", () => {
  const created = coalesceOutboxMutation(
    null,
    {
      userId: "user-1",
      kind: "note_create",
      entityKey: "note::temp-1",
      label: "New Note",
      classId: "cls-1",
      baseValue: null,
      localValue: { title: "Draft", content: "Body 1", isPinned: false },
      payload: {
        tempId: "temp-1",
        classId: "cls-1",
        authorId: "user-1",
        title: "Draft",
        content: "Body 1",
        isPinned: false,
      },
    },
    1000
  );
  assert.ok(created);

  const updated = coalesceOutboxMutation(
    created,
    {
      userId: "user-1",
      kind: "note_update",
      entityKey: "note::temp-1",
      label: "Update Note",
      classId: "cls-1",
      baseValue: { title: "Draft", content: "Body 1", isPinned: false },
      localValue: { title: "Final", content: "Body 2", isPinned: true },
      payload: {
        noteId: "temp-1",
        classId: "cls-1",
        title: "Final",
        content: "Body 2",
        isPinned: true,
      },
    },
    2000
  );
  assert.ok(updated);
  assert.equal(updated.kind, "note_create");
  assert.equal(updated.payload.title, "Final");
  assert.equal(updated.payload.isPinned, true);

  const cancelled = coalesceOutboxMutation(
    updated,
    {
      userId: "user-1",
      kind: "note_delete",
      entityKey: "note::temp-1",
      label: "Delete Note",
      classId: "cls-1",
      baseValue: { title: "Final", content: "Body 2", isPinned: true },
      localValue: null,
      payload: { noteId: "temp-1", classId: "cls-1" },
    },
    3000
  );
  assert.equal(cancelled, null);
});

test("Offline Sync: overlay helpers merge pending attendance, grades, notes, and policy", () => {
  const outbox: OfflineOutboxItem[] = [
    {
      id: "m1",
      userId: "u1",
      kind: "attendance_upsert",
      entityKey: "att::c1::s1::2026-12-06",
      label: "Att",
      classId: "c1",
      baseValue: null,
      localValue: { status: "P", note: "On time" },
      payload: {
        classId: "c1",
        studentId: "s1",
        date: "2026-12-06",
        status: "P",
        note: "On time",
      },
      createdAt: 1,
      updatedAt: 1,
      status: "pending",
    },
    {
      id: "m2",
      userId: "u1",
      kind: "grade_upsert",
      entityKey: "grade::g1::s1",
      label: "Grade",
      classId: "c1",
      baseValue: null,
      localValue: { score: 24, feedback: "Nice" },
      payload: {
        classId: "c1",
        gradeItemId: "g1",
        studentId: "s1",
        score: 24,
        feedback: "Nice",
      },
      createdAt: 2,
      updatedAt: 2,
      status: "pending",
    },
    {
      id: "m3",
      userId: "u1",
      kind: "note_create",
      entityKey: "note::temp-note",
      label: "Note",
      classId: "c1",
      baseValue: null,
      localValue: { title: "Offline Note", content: "Hello", isPinned: true },
      payload: {
        tempId: "temp-note",
        classId: "c1",
        authorId: "u1",
        title: "Offline Note",
        content: "Hello",
        isPinned: true,
      },
      createdAt: 3,
      updatedAt: 3,
      status: "pending",
    },
    {
      id: "m4",
      userId: "u1",
      kind: "policy_update",
      entityKey: "system_policy::1",
      label: "Policy",
      baseValue: DEFAULT_SYSTEM_POLICY,
      localValue: { ...DEFAULT_SYSTEM_POLICY, maxAbsenceThreshold: 6 },
      payload: {
        config: { ...DEFAULT_SYSTEM_POLICY, maxAbsenceThreshold: 6 },
      },
      createdAt: 4,
      updatedAt: 4,
      status: "pending",
    },
  ];

  const att = applyOutboxToAttendance([], outbox, "c1");
  assert.equal(att.length, 1);
  assert.equal(att[0].status, "P");
  assert.equal(att[0].note, "On time");

  const grades = applyOutboxToGrades([], outbox, "c1");
  assert.equal(grades.length, 1);
  assert.equal(grades[0].score, 24);

  const notes = applyOutboxToNotes([], outbox, "c1");
  assert.equal(notes.length, 1);
  assert.equal(notes[0].title, "Offline Note");
  assert.equal(notes[0].isPinned, true);

  const policy = applyOutboxToPolicy(DEFAULT_SYSTEM_POLICY, outbox);
  assert.equal(policy.maxAbsenceThreshold, 6);
});

test("Offline Sync: formatOfflineValueSummary produces human-readable descriptions", () => {
  assert.equal(
    formatOfflineValueSummary("attendance_upsert", null),
    "Unmarked"
  );
  assert.equal(
    formatOfflineValueSummary("attendance_upsert", {
      status: "L",
      note: "Rain",
    }),
    'Late (L) · "Rain"'
  );
  assert.equal(
    formatOfflineValueSummary("grade_upsert", { score: null, feedback: null }),
    "Ungraded (--)"
  );
  assert.equal(
    formatOfflineValueSummary("grade_upsert", { score: 20, feedback: null }),
    "20"
  );
  assert.equal(
    formatOfflineValueSummary("grade_item_create", {
      category: "quiz",
      title: "Quiz 3",
      maxScore: 20,
      weightPercentage: 25,
      date: "2026-12-06",
    }),
    'Quiz · "Quiz 3" (20 pts, 25% · 2026-12-06)'
  );
});

test("Offline Sync: sortOutboxForSync puts grade_item_create before grade_upsert and remaps temp IDs", () => {
  const tempId = generateOfflineGradeItemId();
  assert.equal(isOfflineGradeItemId(tempId), true);
  assert.equal(
    isOfflineGradeItemId("11111111-1111-1111-1111-111111111111"),
    false
  );

  const scoreFirst: OfflineOutboxItem = {
    id: "child-score",
    userId: "u1",
    kind: "grade_upsert",
    entityKey: `grade::${tempId}::stu-1`,
    label: "Quiz 3 · Student 1",
    classId: "c1",
    baseValue: null,
    localValue: { score: 18, feedback: null },
    payload: {
      classId: "c1",
      gradeItemId: tempId,
      studentId: "stu-1",
      score: 18,
      feedback: null,
    },
    createdAt: 10,
    updatedAt: 10,
    status: "pending",
  };

  const parentCreate: OfflineOutboxItem = {
    id: "parent-item",
    userId: "u1",
    kind: "grade_item_create",
    entityKey: `grade_item::${tempId}`,
    label: "New Assessment: Quiz 3",
    classId: "c1",
    baseValue: null,
    localValue: {
      category: "quiz",
      title: "Quiz 3",
      maxScore: 20,
      weightPercentage: 25,
      date: "2026-12-06",
    },
    payload: {
      tempId,
      classId: "c1",
      category: "quiz",
      title: "Quiz 3",
      maxScore: 20,
      weightPercentage: 25,
      date: "2026-12-06",
    },
    createdAt: 20,
    updatedAt: 20,
    status: "pending",
  };

  // Even if child createdAt is earlier, parent grade_item_create MUST sort first
  const ordered = sortOutboxForSync([scoreFirst, parentCreate]);
  assert.equal(ordered[0].kind, "grade_item_create");
  assert.equal(ordered[1].kind, "grade_upsert");

  // Remapping rewrites entityKey + payload.gradeItemId cleanly
  const realUuid = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
  const remapped = remapGradeItemTempIdInOutbox(ordered, tempId, realUuid);
  assert.equal(remapped[1].entityKey, `grade::${realUuid}::stu-1`);
  assert.equal(remapped[1].payload.gradeItemId, realUuid);

  // applyOutboxToGradeItems overlays temp assessment sorted by date
  const merged = applyOutboxToGradeItems(
    [
      {
        id: "existing-1",
        classId: "c1",
        category: "quiz",
        title: "Quiz 1",
        maxScore: 10,
        weightPercentage: 25,
        date: "2026-12-01",
      },
    ],
    [parentCreate],
    "c1"
  );
  assert.equal(merged.length, 2);
  assert.equal(merged[1].id, tempId);
  assert.equal(merged[1].title, "Quiz 3");
});

test("Offline Live Sync: formatRemoteSyncBannerText and mergeRemoteSyncEvents", () => {
  const e1: RemoteSyncEvent = {
    eventId: "ev-1",
    senderId: "phone-1",
    userId: "u-1",
    scopes: ["grades"],
    classIds: ["c-1"],
    origin: "live",
    timestamp: 1000,
  };
  assert.equal(
    formatRemoteSyncBannerText(e1),
    "Grades updated on another device"
  );

  const e2: RemoteSyncEvent = {
    eventId: "ev-2",
    senderId: "phone-1",
    userId: "u-1",
    scopes: ["attendance"],
    classIds: ["c-2"],
    origin: "live",
    timestamp: 2000,
  };
  const merged = mergeRemoteSyncEvents(e1, e2);
  assert.deepEqual(merged.scopes, ["grades", "attendance"]);
  assert.deepEqual(merged.classIds, ["c-1", "c-2"]);
  assert.equal(
    formatRemoteSyncBannerText(merged),
    "Grades and attendance updated on another device"
  );

  const e3: RemoteSyncEvent = {
    eventId: "ev-3",
    senderId: "phone-1",
    userId: "u-1",
    scopes: ["notes"],
    origin: "offline_sync",
    timestamp: 3000,
  };
  assert.equal(
    formatRemoteSyncBannerText(e3),
    "Synced class notes updates from another device"
  );

  const mergedOffline = mergeRemoteSyncEvents(merged, e3);
  assert.deepEqual(mergedOffline.scopes, ["grades", "attendance", "notes"]);
  assert.equal(mergedOffline.origin, "offline_sync");
  assert.equal(
    formatRemoteSyncBannerText(mergedOffline),
    "Offline changes synced from another device"
  );
});

test("Session Guard: ensureFreshSupabaseSession skips refresh when valid and refreshes when expired", async () => {
  let refreshCalls = 0;
  const futureEpochSec = Math.floor((Date.now() + 300_000) / 1000);
  const validClient = {
    auth: {
      getSession: async () => ({
        data: { session: { access_token: "tok-valid", expires_at: futureEpochSec } },
      }),
      refreshSession: async () => {
        refreshCalls += 1;
        return { data: { session: { access_token: "tok-new" } } };
      },
    },
  } as unknown as SupabaseClient;

  assert.equal(await ensureFreshSupabaseSession(validClient), true);
  assert.equal(refreshCalls, 0);

  const pastEpochSec = Math.floor((Date.now() - 10_000) / 1000);
  const expiredClient = {
    auth: {
      getSession: async () => ({
        data: { session: { access_token: "tok-old", expires_at: pastEpochSec } },
      }),
      refreshSession: async () => {
        refreshCalls += 1;
        return {
          data: {
            session: {
              access_token: "tok-refreshed",
              expires_at: futureEpochSec,
            },
          },
        };
      },
    },
  } as unknown as SupabaseClient;

  assert.equal(await ensureFreshSupabaseSession(expiredClient), true);
  assert.equal(refreshCalls, 1);

  const deadClient = {
    auth: {
      getSession: async () => ({ data: { session: null } }),
      refreshSession: async () => ({ data: { session: null } }),
    },
  } as unknown as SupabaseClient;
  assert.equal(await ensureFreshSupabaseSession(deadClient), false);
});

test("Session Guard: verifyActiveSessionOnEmptyRead distinguishes confirmed_empty, retry, and invalid", async () => {
  const confirmedClient = {
    auth: {
      getUser: async () => ({ data: { user: { id: "u1" } }, error: null }),
    },
  } as unknown as SupabaseClient;
  assert.equal(await verifyActiveSessionOnEmptyRead(confirmedClient), "confirmed_empty");

  const retryClient = {
    auth: {
      getUser: async () => ({ data: { user: null }, error: new Error("JWT expired") }),
      getSession: async () => ({ data: { session: null } }),
      refreshSession: async () => ({
        data: { session: { access_token: "fresh-token" } },
      }),
    },
  } as unknown as SupabaseClient;
  assert.equal(await verifyActiveSessionOnEmptyRead(retryClient), "retry");

  const invalidClient = {
    auth: {
      getUser: async () => ({ data: { user: null }, error: new Error("No session") }),
      getSession: async () => ({ data: { session: null } }),
      refreshSession: async () => ({ data: { session: null } }),
    },
  } as unknown as SupabaseClient;
  assert.equal(await verifyActiveSessionOnEmptyRead(invalidClient), "invalid");
});
