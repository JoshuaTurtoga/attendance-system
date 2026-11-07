import test from "node:test";
import assert from "node:assert/strict";
import type { AcademicClass, RosterStudent, UserProfile } from "../src/types/index.ts";
import {
  canDeleteClass,
  summarizeClassEnrolment,
  validateClassDeletionConfirmation,
} from "../src/lib/classes/class-lifecycle-engine.ts";

const sampleClass: AcademicClass = {
  id: "cls-101",
  courseCode: "STAS",
  courseTitle: "Science, Technology and Society",
  section: "E106-R",
  classType: "Lecture",
  units: 3,
  term: "1st Semester 2026-2027",
  instructorId: "inst-1",
  joinCode: "ABC123",
  schedule: [
    {
      dayOfWeek: "Monday",
      startTime: "09:00",
      endTime: "10:30",
      room: "Room 402",
    },
  ],
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
};

const assignedInstructor: UserProfile = {
  id: "inst-1",
  email: "instructor@university.edu",
  firstName: "Arthur",
  lastName: "Pendelton",
  roles: ["instructor"],
  activeView: "instructor",
  createdAt: "2026-01-01T00:00:00Z",
};

test("Class Lifecycle: canDeleteClass allows assigned active instructor", () => {
  const check = canDeleteClass(sampleClass, assignedInstructor);
  assert.equal(check.allowed, true);
  assert.equal(check.reason, undefined);
});

test("Class Lifecycle: canDeleteClass blocks suspended faculty", () => {
  const suspendedUser: UserProfile = {
    ...assignedInstructor,
    isSuspended: true,
  };
  const check = canDeleteClass(sampleClass, suspendedUser);
  assert.equal(check.allowed, false);
  assert.ok(check.reason?.includes("suspended"));
});

test("Class Lifecycle: canDeleteClass blocks non-assigned instructor or non-instructor roles", () => {
  const otherInstructor: UserProfile = {
    ...assignedInstructor,
    id: "inst-2",
  };
  const checkOther = canDeleteClass(sampleClass, otherInstructor);
  assert.equal(checkOther.allowed, false);
  assert.ok(checkOther.reason?.includes("assigned instructor"));

  const studentUser: UserProfile = {
    id: "stud-1",
    email: "student@university.edu",
    firstName: "Sofia",
    lastName: "Aquino",
    roles: ["student"],
    activeView: "student",
    createdAt: "2026-01-01T00:00:00Z",
  };
  const checkStudent = canDeleteClass(sampleClass, studentUser);
  assert.equal(checkStudent.allowed, false);
  assert.ok(checkStudent.reason?.includes("instructors"));
});

test("Class Lifecycle: summarizeClassEnrolment computes enrolled and joined counts", () => {
  const emptySummary = summarizeClassEnrolment([]);
  assert.equal(emptySummary.enrolledCount, 0);
  assert.equal(emptySummary.verifiedJoinedCount, 0);
  assert.equal(emptySummary.hasStudents, false);

  const students: RosterStudent[] = [
    {
      id: "r1",
      classId: "cls-101",
      studentNumber: "2024-001",
      lastName: "Santos",
      firstName: "Juan",
      program: "BSCS",
      academicLevel: "1st Year",
      userId: "usr-juan", // verified joined
    },
    {
      id: "r2",
      classId: "cls-101",
      studentNumber: "2024-002",
      lastName: "Reyes",
      firstName: "Maria",
      program: "BSCS",
      academicLevel: "1st Year",
      userId: undefined, // on roster, not yet joined
    },
    {
      id: "r3",
      classId: "cls-101",
      studentNumber: "2024-003",
      lastName: "Dela Cruz",
      firstName: "Pedro",
      program: "BSIT",
      academicLevel: "2nd Year",
      userId: "usr-pedro", // verified joined
    },
  ];

  const summary = summarizeClassEnrolment(students);
  assert.equal(summary.enrolledCount, 3);
  assert.equal(summary.verifiedJoinedCount, 2);
  assert.equal(summary.hasStudents, true);
});

test("Class Lifecycle: validateClassDeletionConfirmation requires course code confirmation when students exist", () => {
  // With students: correct code matches case-insensitively
  const validWithStudents = validateClassDeletionConfirmation({
    expectedCourseCode: "STAS",
    confirmationText: "stas",
    hasStudents: true,
  });
  assert.equal(validWithStudents.valid, true);

  // With students: incorrect code rejected
  const invalidWithStudents = validateClassDeletionConfirmation({
    expectedCourseCode: "STAS",
    confirmationText: "CS101",
    hasStudents: true,
  });
  assert.equal(invalidWithStudents.valid, false);
  assert.ok(invalidWithStudents.error?.includes("STAS"));

  // With students: empty code rejected
  const emptyWithStudents = validateClassDeletionConfirmation({
    expectedCourseCode: "STAS",
    confirmationText: "  ",
    hasStudents: true,
  });
  assert.equal(emptyWithStudents.valid, false);

  // Without students: empty confirmation text is valid (single-click confirmation)
  const emptyClassValid = validateClassDeletionConfirmation({
    expectedCourseCode: "STAS",
    confirmationText: "",
    hasStudents: false,
  });
  assert.equal(emptyClassValid.valid, true);
});
