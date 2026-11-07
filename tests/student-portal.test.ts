import test from "node:test";
import assert from "node:assert/strict";
import type {
  AttendanceRecord,
  GradeItem,
  StudentGrade,
  AcademicClass,
} from "../src/types/index.ts";
import {
  computeStudentPersonalSummary,
  validateExcuseSubmission,
  mergeStudentTimetable,
  formatJoinRequestSummary,
  formatExcuseRequestSummary,
  type ExternalSubject,
} from "../src/lib/student/student-portal-engine.ts";
import type { JoinRequest, ExcuseRequest } from "../src/types/index.ts";

const mockGradeItems: GradeItem[] = [
  { id: "g1", classId: "cls_01", category: "quiz", title: "Quiz 1", maxScore: 20, weightPercentage: 25, date: "2026-10-09" },
  { id: "g2", classId: "cls_01", category: "quiz", title: "Quiz 2", maxScore: 30, weightPercentage: 25, date: "2026-10-14" },
  { id: "g3", classId: "cls_01", category: "performance_task", title: "PT 1", maxScore: 50, weightPercentage: 45, date: "2026-10-12" },
  { id: "g4", classId: "cls_01", category: "exam", title: "Midterms", maxScore: 100, weightPercentage: 30, date: "2026-10-16" },
];

const mockStudentGrades: StudentGrade[] = [
  { id: "sg1", gradeItemId: "g1", studentId: "stud_01", score: 19 }, // 95%
  { id: "sg2", gradeItemId: "g2", studentId: "stud_01", score: 27 }, // 90%
  { id: "sg3", gradeItemId: "g3", studentId: "stud_01", score: 48 }, // 96%
  { id: "sg4", gradeItemId: "g4", studentId: "stud_01", score: 92 }, // 92%
];

const mockAttendance: AttendanceRecord[] = [
  { id: "a1", classId: "cls_01", studentId: "stud_01", date: "2026-10-09", status: "P", createdAt: "2026-10-09" },
  { id: "a2", classId: "cls_01", studentId: "stud_01", date: "2026-10-14", status: "L", note: "Traffic", createdAt: "2026-10-14" },
  { id: "a3", classId: "cls_01", studentId: "stud_01", date: "2026-10-16", status: "P", createdAt: "2026-10-16" },
];

test("Student Portal: computeStudentPersonalSummary computes accurate personal metrics and marks", () => {
  const summary = computeStudentPersonalSummary({
    studentId: "stud_01",
    classId: "cls_01",
    attendanceRecords: mockAttendance,
    gradeItems: mockGradeItems,
    studentGrades: mockStudentGrades,
  });

  // Attendance metrics
  assert.equal(summary.attendance.present, 2);
  assert.equal(summary.attendance.late, 1);
  assert.equal(summary.attendance.absent, 0);
  assert.equal(summary.attendance.effectiveAbsences, 0); // Math.floor(1/3) + 0 = 0
  assert.equal(summary.attendance.fdaStanding, "SAFE");

  // Grade standing metrics
  assert.equal(summary.grades.isPassing, true);
  assert.ok(summary.grades.finalGrade !== null);
  assert.ok(summary.grades.finalGrade > 90);
  assert.equal(summary.grades.letterGrade, "1.50"); // 93% in PH scale is 1.50
});

test("Student Portal: validateExcuseSubmission validates reasons and prevents excuses for present sessions", () => {
  // Test 1: Trying to excuse a Present session should be rejected
  const presentCheck = validateExcuseSubmission({
    studentId: "stud_01",
    studentName: "Sofia Aquino",
    studentNumber: "2024-10821",
    classId: "cls_01",
    date: "2026-10-09",
    reason: "Doctor appointment",
    attendanceStatus: "P",
  });
  assert.equal(presentCheck.valid, false);
  assert.ok(presentCheck.error?.includes("Cannot file excuse for a session marked Present"));

  // Test 2: Valid excuse submission for an absent date
  const validCheck = validateExcuseSubmission({
    studentId: "stud_01",
    studentName: "Sofia Aquino",
    studentNumber: "2024-10821",
    classId: "cls_01",
    date: "2026-10-14",
    reason: "Represented university in collegiate debate tournament",
    documentUrl: "https://example.com/cert.pdf",
    attendanceStatus: "A",
  });
  assert.equal(validCheck.valid, true);
  assert.ok(validCheck.request !== undefined);
  assert.equal(validCheck.request?.status, "pending");
  assert.equal(validCheck.request?.studentNumber, "2024-10821");

  // Test 3: Reject dates prior to current date
  const pastCheck = validateExcuseSubmission({
    studentId: "stud_01",
    studentName: "Sofia Aquino",
    studentNumber: "2024-10821",
    classId: "cls_01",
    date: "2026-11-05",
    currentDate: "2026-11-07",
    reason: "Was ill with flu",
    documentUrl: "https://example.com/med.jpg",
  });
  assert.equal(pastCheck.valid, false);
  assert.ok(pastCheck.error?.includes("Cannot file an excuse slip for dates prior to the current date"));

  // Test 4: Reject missing document when requireDocument is true
  const noDocCheck = validateExcuseSubmission({
    studentId: "stud_01",
    studentName: "Sofia Aquino",
    studentNumber: "2024-10821",
    classId: "cls_01",
    date: "2026-11-07",
    currentDate: "2026-11-07",
    reason: "Hospital admission",
    requireDocument: true,
  });
  assert.equal(noDocCheck.valid, false);
  assert.ok(noDocCheck.error?.includes("medical certificate or excuse document image is required"));
});

test("Student Portal: mergeStudentTimetable combines enrolled classes with external manual subjects", () => {
  const enrolledClass: AcademicClass = {
    id: "cls_01",
    courseCode: "STAS",
    courseTitle: "Science, Technology and Society",
    section: "E106-R",
    classType: "Lecture",
    units: 3,
    term: "1st Semester 2026-2027",
    instructorId: "inst_01",
    joinCode: "STAS01",
    createdAt: "2026-10-01",
    updatedAt: "2026-10-01",
    schedule: [
      {
        dayOfWeek: "Monday",
        startTime: "09:00",
        endTime: "10:30",
        room: "Room 402",
      },
    ],
  };

  const externalSubject: ExternalSubject = {
    id: "ext_01",
    title: "PE 3 - Physical Fitness",
    dayOfWeek: "Monday",
    startTime: "13:00",
    endTime: "15:00",
    room: "Gymnasium",
    color: "#059669",
  };

  const timetable = mergeStudentTimetable([enrolledClass], [externalSubject]);

  assert.equal(timetable.length, 2);
  const mondayClasses = timetable.filter((t) => t.dayOfWeek === "Monday");
  assert.equal(mondayClasses.length, 2);
  assert.equal(mondayClasses[0].title, "Science, Technology and Society");
  assert.equal(mondayClasses[1].title, "PE 3 - Physical Fitness");
  assert.equal(mondayClasses[1].isExternal, true);
});

test("Student Portal: formatJoinRequestSummary formats human-friendly titles and status text", () => {
  const mockClass: AcademicClass = {
    id: "cls_101",
    instructorId: "inst_1",
    courseCode: "STAS 111",
    courseTitle: "Science, Technology, and Society",
    section: "BSIT 2-A",
    term: "1st Semester 2026-2027",
    units: 3,
    classType: "Lecture",
    joinCode: "STAS01",
    createdAt: "2026-10-01",
    updatedAt: "2026-10-01",
    schedule: [],
  };

  const reqApproved: JoinRequest = {
    id: "b0195984-f02e-4167-8733-405aec637198",
    classId: "cls_101",
    studentNumber: "2024-00123",
    studentName: "Juan Dela Cruz",
    program: "BSIT",
    academicLevel: "2nd Year",
    photoIdUrl: "https://example.com/id.png",
    status: "approved",
    submittedAt: "2026-10-05T08:00:00Z",
  };

  const summary = formatJoinRequestSummary(reqApproved, mockClass);
  assert.equal(summary.title, "STAS 111 • Science, Technology, and Society");
  assert.equal(summary.subtitle, "Section BSIT 2-A • Lecture (3 Units)");
  assert.equal(summary.statusLabel, "Approved — Enrolled in Class Roster");
  assert.equal(summary.statusVariant, "approved");

  // Fallback when class is unknown / deleted
  const fallbackSummary = formatJoinRequestSummary(reqApproved, undefined);
  assert.equal(fallbackSummary.title, "Class Enrollment Application");
  assert.equal(fallbackSummary.subtitle, "BSIT • 2nd Year");
  assert.equal(fallbackSummary.statusLabel, "Approved — Enrolled in Class Roster");
});

test("Student Portal: formatExcuseRequestSummary formats human-friendly titles and status text", () => {
  const mockClass: AcademicClass = {
    id: "cls_101",
    instructorId: "inst_1",
    courseCode: "MATH 101",
    courseTitle: "Calculus I",
    section: "ENGR 1-A",
    term: "1st Semester 2026-2027",
    units: 4,
    classType: "Lecture",
    joinCode: "MATH01",
    createdAt: "2026-10-01",
    updatedAt: "2026-10-01",
    schedule: [],
  };

  const excuseDeclined: ExcuseRequest = {
    id: "exc_99",
    classId: "cls_101",
    studentId: "stud_1",
    studentName: "Maria Santos",
    studentNumber: "2024-00456",
    date: "2026-10-14",
    reason: "Flu with fever",
    status: "declined",
    rejectionReason: "Medical slip missing doctor signature",
    submittedAt: "2026-10-15T09:00:00Z",
  };

  const summary = formatExcuseRequestSummary(excuseDeclined, mockClass);
  assert.equal(summary.title, "MATH 101 • Calculus I");
  assert.equal(summary.sessionDateLabel, "Absence on 2026-10-14");
  assert.equal(summary.statusLabel, "Excuse Declined — Unexcused Absence");
  assert.equal(summary.statusVariant, "declined");
});
