import type { AcademicClass, RosterStudent, UserProfile } from "../../types/index.ts";

export interface ClassDeletionPermission {
  allowed: boolean;
  reason?: string;
}

/**
 * Checks whether a user account has permission to delete a target academic class.
 * Enforces:
 * 1. Must be an instructor.
 * 2. Suspended accounts are blocked.
 * 3. Must be the assigned instructor of the course.
 */
export function canDeleteClass(
  academicClass: AcademicClass,
  instructorUser: UserProfile
): ClassDeletionPermission {
  if (instructorUser.isSuspended) {
    return {
      allowed: false,
      reason:
        "Restricted Account: Your faculty account is suspended and cannot delete classes or academic records.",
    };
  }

  if (!instructorUser.roles.includes("instructor")) {
    return {
      allowed: false,
      reason: "Permission Denied: Only instructors can manage or delete classes.",
    };
  }

  if (academicClass.instructorId !== instructorUser.id) {
    return {
      allowed: false,
      reason:
        "Access Denied: Only the designated, assigned instructor can delete this class.",
    };
  }

  return { allowed: true };
}

export interface ClassEnrolmentSummary {
  enrolledCount: number;
  verifiedJoinedCount: number;
  hasStudents: boolean;
}

/**
 * Summarizes the enrolment and joined status of students in a class.
 */
export function summarizeClassEnrolment(
  students: RosterStudent[]
): ClassEnrolmentSummary {
  const enrolledCount = students.length;
  const verifiedJoinedCount = students.filter((s) => Boolean(s.userId)).length;

  return {
    enrolledCount,
    verifiedJoinedCount,
    hasStudents: enrolledCount > 0,
  };
}

export interface ValidationConfirmationResult {
  valid: boolean;
  error?: string;
}

/**
 * Validates the confirmation text entered before deleting a class.
 * If the class has enrolled or joined students, the user must type the expected course code.
 * If the class has no students, direct confirmation is accepted.
 */
export function validateClassDeletionConfirmation(input: {
  expectedCourseCode: string;
  confirmationText: string;
  hasStudents: boolean;
}): ValidationConfirmationResult {
  const { expectedCourseCode, confirmationText, hasStudents } = input;

  if (!hasStudents) {
    return { valid: true };
  }

  const normalizedExpected = expectedCourseCode.trim().toUpperCase();
  const normalizedInput = confirmationText.trim().toUpperCase();

  if (!normalizedInput) {
    return {
      valid: false,
      error: `Please enter the course code "${normalizedExpected}" to confirm deletion.`,
    };
  }

  if (normalizedInput !== normalizedExpected) {
    return {
      valid: false,
      error: `Confirmation text does not match "${normalizedExpected}".`,
    };
  }

  return { valid: true };
}
