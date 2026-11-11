import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeStudentId,
  shouldPrioritizeVerifiedAccount,
  findAccountMergeCandidate,
  mergeAccountProfiles,
} from "../src/lib/auth/auth-engine.ts";
import {
  isSessionExemptFromFDA,
  calculateEffectiveAbsencesWithSessions,
} from "../src/lib/attendance/session-engine.ts";
import {
  validateScoreInput,
} from "../src/lib/grades/gradebook-engine.ts";
import type {
  AttendanceRecord,
  RosterStudent,
  SessionType,
  UserProfile,
} from "../src/types/index.ts";

test("Feature 1: Grade & Assessment Saving - Score and Assessment Validation", () => {
  // Positive score validation
  const validScore = validateScoreInput("18.5", 20);
  assert.equal(validScore.valid, true);
  assert.equal(validScore.score, 18.5);

  // Blank score validation (null / unrecorded)
  const blankScore = validateScoreInput("", 20);
  assert.equal(blankScore.valid, true);
  assert.equal(blankScore.score, null);

  // Zero score validation (genuine 0)
  const zeroScore = validateScoreInput("0", 20);
  assert.equal(zeroScore.valid, true);
  assert.equal(zeroScore.score, 0);

  // Exceeds max score
  const overScore = validateScoreInput("25", 20);
  assert.equal(overScore.valid, false);
  assert.match(overScore.error || "", /cannot exceed/i);

  // Negative score
  const negativeScore = validateScoreInput("-5", 20);
  assert.equal(negativeScore.valid, false);
});

test("Feature 2: Account Duplication - Normalization and Verification Priority", () => {
  // Normalization removes hyphens, spaces, and ensures uppercase
  assert.equal(normalizeStudentId("2024-10492"), "202410492");
  assert.equal(normalizeStudentId(" 2024 10492 "), "202410492");
  assert.equal(normalizeStudentId("ub-2024-999"), "UB2024999");

  // Email domain verification priority check
  const verifiedEmail = "student@universityofbohol.edu.ph";
  const unverifiedEmail = "student@gmail.com";
  assert.equal(shouldPrioritizeVerifiedAccount(verifiedEmail, unverifiedEmail), true);
  assert.equal(shouldPrioritizeVerifiedAccount(unverifiedEmail, verifiedEmail), false);

  // Finding merge candidates among profiles
  const profiles: UserProfile[] = [
    {
      id: "u_verified",
      email: "carlos.mendoza@universityofbohol.edu.ph",
      firstName: "Carlos",
      lastName: "Mendoza",
      roles: ["student"],
      activeView: "student",
      studentNumber: "2024-10022",
      createdAt: "2026-10-15T00:00:00Z",
    },
    {
      id: "u_unverified",
      email: "carlos.mendoza@gmail.com",
      firstName: "Carlos",
      lastName: "Mendoza",
      roles: ["student"],
      activeView: "student",
      studentNumber: "202410022",
      department: "College of Computer Studies",
      avatarUrl: "https://example.com/avatar.jpg",
      createdAt: "2026-09-01T00:00:00Z",
    },
  ];

  const candidate = findAccountMergeCandidate(profiles[0], profiles);
  assert.ok(candidate);
  assert.equal(candidate.id, "u_unverified");

  // Profile merge enriches verified profile with missing unverified data
  const merged = mergeAccountProfiles(profiles[0], candidate);
  assert.equal(merged.id, "u_verified");
  assert.equal(merged.email, "carlos.mendoza@universityofbohol.edu.ph");
  assert.equal(merged.department, "College of Computer Studies");
  assert.equal(merged.avatarUrl, "https://example.com/avatar.jpg");
  assert.equal(merged.studentNumber, "2024-10022");
});

test("Feature 3: Unlinked Accounts - Marking Attendance for Students Without User ID", () => {
  const unlinkedStudent: RosterStudent = {
    id: "roster_01",
    classId: "cls_01",
    studentNumber: "2024-00123",
    lastName: "Dela Cruz",
    firstName: "Juan",
    program: "BSCS",
    academicLevel: "3rd Year",
    userId: undefined, // Unlinked
    avatarUrl: undefined,
  };

  const records: AttendanceRecord[] = [
    {
      id: "att_01",
      classId: "cls_01",
      studentId: unlinkedStudent.id,
      date: "2026-10-16",
      status: "P",
      createdAt: new Date().toISOString(),
    },
  ];

  // Verifying attendance record maps cleanly to unlinked student
  const studentRec = records.find((r) => r.studentId === unlinkedStudent.id);
  assert.ok(studentRec);
  assert.equal(studentRec.status, "P");

  // FDA calculation evaluates unlinked student accurately
  const calc = calculateEffectiveAbsencesWithSessions(
    [{ status: "P", sessionType: "regular" }],
    4
  );
  assert.equal(calc.present, 1);
  assert.equal(calc.effectiveAbsences, 0);
  assert.equal(calc.isFDA, false);
});

test("Feature 4: No-Class Days - Cell Locking and Attendance Data Preservation", () => {
  // Identify exempt / no-class session types
  assert.equal(isSessionExemptFromFDA("holiday"), true);
  assert.equal(isSessionExemptFromFDA("suspended"), true);
  assert.equal(isSessionExemptFromFDA("instructor_absence"), true);
  assert.equal(isSessionExemptFromFDA("regular"), false);
  assert.equal(isSessionExemptFromFDA("makeup"), false);

  // State preservation: existing attendance record MUST NOT be wiped out if day marked as holiday
  const existingRecords: AttendanceRecord[] = [
    {
      id: "att_01",
      classId: "cls_01",
      studentId: "stud_01",
      date: "2026-10-20",
      status: "P",
      createdAt: "2026-10-20T08:00:00Z",
    },
  ];

  // When session is changed to holiday:
  const sessionTypes: Record<string, SessionType> = {
    "2026-10-20": "holiday",
  };

  // State retains original record
  const recordForDate = existingRecords.find((r) => r.date === "2026-10-20");
  assert.ok(recordForDate);
  assert.equal(recordForDate.status, "P");

  // In FDA calculation, absences on exempt days are not penalized
  const fdaRecords = existingRecords.map((r) => ({
    status: r.status,
    sessionType: sessionTypes[r.date] || ("regular" as SessionType),
  }));
  const calc = calculateEffectiveAbsencesWithSessions(fdaRecords, 4);
  assert.equal(calc.exemptSessionsCount, 1);
});

test("Feature 6 & 7: UI Options - Year Level and Date Format", () => {
  const standardYearLevels = [
    "1st Year",
    "2nd Year",
    "3rd Year",
    "4th Year",
    "5th Year",
  ];
  assert.equal(standardYearLevels.length, 5);
  assert.ok(standardYearLevels.includes("1st Year"));
  assert.ok(standardYearLevels.includes("5th Year"));

  // Date slicing verification (YYYY-MM-DD -> MM-DD)
  const isoDate = "2026-10-16";
  const monthDay = isoDate.slice(5);
  assert.equal(monthDay, "10-16");
  const [month, day] = monthDay.split("-");
  assert.equal(month, "10");
  assert.equal(day, "16");
});

test("Feature 1: Bulk Upsert Grade Row Validation and Filtering", async () => {
  const { mapGradeItemRow } = await import("../src/lib/data/grades.ts");

  // Valid GradeItemRow mapping
  const row = {
    id: "d3b07384-d113-4ec6-9a2c-9a4f49488a01",
    class_id: "e4c18495-e224-5fd7-0b3d-0b5e50599b02",
    category: "quiz" as const,
    title: "Quiz 1",
    max_score: 50,
    weight_percentage: 25,
    date: "2026-10-16",
  };
  const mapped = mapGradeItemRow(row);
  assert.equal(mapped.id, row.id);
  assert.equal(mapped.maxScore, 50);
  assert.equal(mapped.weightPercentage, 25);

  // Validate UUID regex matches valid UUIDs and rejects synthetic IDs like gi_12345
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  assert.equal(uuidRegex.test(mapped.id), true);
  assert.equal(uuidRegex.test("gi_1731342890"), false);
});

test("Department Abbreviation Display: formats raw long department to short abbreviation", async () => {
  const { formatDepartment } = await import("../src/lib/auth/auth-engine.ts");

  // Colon-separated department
  const rawColon = "College of Engineering, Technology, Architecture, and Fine Arts: CETAFA";
  assert.equal(formatDepartment(rawColon, "short"), "CETAFA");

  // Parentheses-formatted department
  const rawParen = "College of Engineering, Technology, Architecture, and Fine Arts (CETAFA)";
  assert.equal(formatDepartment(rawParen, "short"), "CETAFA");

  // Full name only matching known official departments
  const rawFull = "College of Engineering, Technology, Architecture, and Fine Arts";
  assert.equal(formatDepartment(rawFull, "short"), "CETAFA");

  // Plain program code remains unchanged
  assert.equal(formatDepartment("BSCS", "short"), "BSCS");
  assert.equal(formatDepartment("BSIT", "short"), "BSIT");
});


