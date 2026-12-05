import test from "node:test";
import assert from "node:assert/strict";
import type { AttendanceRecord, ClassSession, RosterStudent } from "../src/types/index.ts";
import {
  filterActiveRosterForWorkflows,
  canModifyStudentAcademicData,
  computeConsecutiveAbsences,
  evaluateDropEligibility,
} from "../src/lib/roster/drop-engine.ts";
import {
  formatDropNotification,
  formatDropWarningNotification,
} from "../src/lib/data/notifications.ts";

const baseRoster: RosterStudent[] = [
  {
    id: "s1",
    classId: "cls_1",
    studentNumber: "2024-0001",
    lastName: "Aquino",
    firstName: "Sofia",
    program: "BSCS",
    academicLevel: "2nd Year",
    userId: "u1",
    isDropped: false,
  },
  {
    id: "s2",
    classId: "cls_1",
    studentNumber: "2024-0002",
    lastName: "Bautista",
    firstName: "Clara",
    program: "BSCS",
    academicLevel: "2nd Year",
    userId: "u2",
    isDropped: true,
    dropReason: "Excessive unexcused absences",
    droppedAt: "2026-10-20T00:00:00Z",
  },
  {
    id: "s3",
    classId: "cls_1",
    studentNumber: "2024-0003",
    lastName: "Chen",
    firstName: "Marcus",
    program: "BSIT",
    academicLevel: "3rd Year",
    isDropped: false,
  },
];

test("Drop Engine: filterActiveRosterForWorkflows excludes dropped students", () => {
  const active = filterActiveRosterForWorkflows(baseRoster);
  assert.equal(active.length, 2);
  assert.deepEqual(
    active.map((s) => s.id),
    ["s1", "s3"]
  );
  assert.equal(canModifyStudentAcademicData(baseRoster[0]), true);
  assert.equal(canModifyStudentAcademicData(baseRoster[1]), false);
});

test("Drop Engine: computeConsecutiveAbsences counts trailing absences and ignores exempt sessions", () => {
  const sessions: ClassSession[] = [
    { id: "ses1", classId: "cls_1", date: "2026-10-01", type: "regular" },
    { id: "ses2", classId: "cls_1", date: "2026-10-03", type: "regular" },
    { id: "ses3", classId: "cls_1", date: "2026-10-05", type: "holiday", exemptFromFDA: true },
    { id: "ses4", classId: "cls_1", date: "2026-10-07", type: "regular" },
    { id: "ses5", classId: "cls_1", date: "2026-10-09", type: "regular" },
  ];

  const records: AttendanceRecord[] = [
    { id: "a1", classId: "cls_1", studentId: "s1", date: "2026-10-01", status: "P", createdAt: "" },
    { id: "a2", classId: "cls_1", studentId: "s1", date: "2026-10-03", status: "A", createdAt: "" },
    { id: "a3", classId: "cls_1", studentId: "s1", date: "2026-10-05", status: "A", createdAt: "" },
    { id: "a4", classId: "cls_1", studentId: "s1", date: "2026-10-07", status: "A", createdAt: "" },
    { id: "a5", classId: "cls_1", studentId: "s1", date: "2026-10-09", status: "A", createdAt: "" },
  ];

  const exemptDates = new Set(sessions.filter((s) => s.exemptFromFDA || s.type === "holiday").map((s) => s.date));
  // 10-03 (A), 10-07 (A), 10-09 (A) -> 3 consecutive non-exempt absences
  assert.equal(computeConsecutiveAbsences(records, "s1", exemptDates), 3);
});

test("Drop Engine: evaluateDropEligibility flags 3 consecutive absences OR FDA threshold", () => {
  const records: AttendanceRecord[] = [
    // s1: 3 consecutive absences -> eligible
    { id: "r1", classId: "cls_1", studentId: "s1", date: "2026-10-01", status: "A", createdAt: "" },
    { id: "r2", classId: "cls_1", studentId: "s1", date: "2026-10-03", status: "A", createdAt: "" },
    { id: "r3", classId: "cls_1", studentId: "s1", date: "2026-10-05", status: "A", createdAt: "" },
    // s3: non-consecutive, but 3 A + 3 L (= 4 effective absences >= maxAbsenceThreshold 4) -> eligible via FDA
    { id: "r4", classId: "cls_1", studentId: "s3", date: "2026-10-01", status: "A", createdAt: "" },
    { id: "r5", classId: "cls_1", studentId: "s3", date: "2026-10-03", status: "P", createdAt: "" },
    { id: "r6", classId: "cls_1", studentId: "s3", date: "2026-10-05", status: "A", createdAt: "" },
    { id: "r7", classId: "cls_1", studentId: "s3", date: "2026-10-07", status: "L", createdAt: "" },
    { id: "r8", classId: "cls_1", studentId: "s3", date: "2026-10-09", status: "L", createdAt: "" },
    { id: "r9", classId: "cls_1", studentId: "s3", date: "2026-10-11", status: "L", createdAt: "" },
    { id: "r10", classId: "cls_1", studentId: "s3", date: "2026-10-13", status: "A", createdAt: "" },
  ];

  const result = evaluateDropEligibility({
    roster: baseRoster,
    attendanceRecords: records,
    maxAbsenceThreshold: 4,
    lateToAbsentRatio: 3,
    consecutiveAbsenceLimit: 3,
  });

  // s1 eligible via 3 consecutive absences
  assert.equal(result["s1"]?.eligible, true);
  assert.ok(result["s1"]?.reasons.some((r) => r.includes("consecutive absences")));

  // s2 already dropped -> not flagged as eligible to drop
  assert.equal(result["s2"], undefined);

  // s3 eligible via FDA threshold
  assert.equal(result["s3"]?.eligible, true);
  assert.ok(result["s3"]?.reasons.some((r) => r.includes("FDA")));
});

test("Notifications: formatDropNotification and formatDropWarningNotification format messages", () => {
  const dropNotif = formatDropNotification("CS 101", "Intro to CS", "4 consecutive absences");
  assert.equal(dropNotif.kind, "student_dropped");
  assert.ok(dropNotif.title.includes("CS 101"));
  assert.ok(dropNotif.body.includes("4 consecutive absences"));

  const warnNotif = formatDropWarningNotification("CS 101", "Intro to CS", "3 consecutive absences");
  assert.equal(warnNotif.kind, "drop_warning");
  assert.ok(warnNotif.title.includes("CS 101"));
  assert.ok(warnNotif.body.includes("3 consecutive absences"));
});
