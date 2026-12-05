import type { AttendanceRecord, ClassSession, RosterStudent } from "../../types/index.ts";

export interface DropEligibilityInfo {
  eligible: boolean;
  reasons: string[];
  consecutiveAbsences: number;
  effectiveAbsences: number;
}

/**
 * Returns only active (non-dropped) students for Rapid Roll Call and Rapid Grading.
 */
export function filterActiveRosterForWorkflows(roster: RosterStudent[]): RosterStudent[] {
  return roster.filter((student) => !student.isDropped);
}

/**
 * Dropped students remain visible in the class list but their grades and attendance
 * cannot be modified.
 */
export function canModifyStudentAcademicData(student: RosterStudent): boolean {
  return !student.isDropped;
}

/**
 * Counts the trailing consecutive unexcused absences ("A") for a student across
 * non-exempt attendance records ordered chronologically.
 */
export function computeConsecutiveAbsences(
  records: AttendanceRecord[],
  studentId: string,
  exemptDates: Set<string> = new Set()
): number {
  const studentRecords = records
    .filter((r) => r.studentId === studentId && !exemptDates.has(r.date))
    .sort((a, b) => a.date.localeCompare(b.date));

  let streak = 0;
  for (let i = studentRecords.length - 1; i >= 0; i--) {
    if (studentRecords[i].status === "A") {
      streak++;
    } else {
      break;
    }
  }
  return streak;
}

export interface EvaluateDropEligibilityParams {
  roster: RosterStudent[];
  attendanceRecords: AttendanceRecord[];
  sessions?: ClassSession[];
  maxAbsenceThreshold?: number;
  lateToAbsentRatio?: number;
  consecutiveAbsenceLimit?: number;
}

/**
 * Evaluates which active (non-dropped) roster students are eligible for dropping:
 * flagged when they reach EITHER `consecutiveAbsenceLimit` (default 3) consecutive
 * absences OR the class's configured `maxAbsenceThreshold` (FDA threshold).
 */
export function evaluateDropEligibility(
  params: EvaluateDropEligibilityParams
): Record<string, DropEligibilityInfo> {
  const {
    roster,
    attendanceRecords,
    sessions = [],
    maxAbsenceThreshold = 4,
    lateToAbsentRatio = 3,
    consecutiveAbsenceLimit = 3,
  } = params;

  const exemptDates = new Set(
    sessions
      .filter(
        (s) =>
          s.exemptFromFDA ||
          s.type === "holiday" ||
          s.type === "suspended" ||
          s.type === "instructor_absence"
      )
      .map((s) => s.date)
  );

  const safeRatio = Math.max(1, lateToAbsentRatio);
  const result: Record<string, DropEligibilityInfo> = {};

  for (const student of roster) {
    if (student.isDropped) continue;

    const studentRecords = attendanceRecords.filter(
      (r) => r.studentId === student.id && !exemptDates.has(r.date)
    );

    let absent = 0;
    let late = 0;
    for (const r of studentRecords) {
      if (r.status === "A") absent++;
      else if (r.status === "L") late++;
    }

    const effectiveAbsences = Math.floor(late / safeRatio) + absent;
    const consecutiveAbsences = computeConsecutiveAbsences(
      attendanceRecords,
      student.id,
      exemptDates
    );

    const reasons: string[] = [];
    if (consecutiveAbsences >= consecutiveAbsenceLimit) {
      reasons.push(`${consecutiveAbsences} consecutive absences`);
    }
    if (effectiveAbsences >= maxAbsenceThreshold) {
      reasons.push(`Reached FDA threshold (${effectiveAbsences}/${maxAbsenceThreshold} effective absences)`);
    }

    if (reasons.length > 0) {
      result[student.id] = {
        eligible: true,
        reasons,
        consecutiveAbsences,
        effectiveAbsences,
      };
    }
  }

  return result;
}
