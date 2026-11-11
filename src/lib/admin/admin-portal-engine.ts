import type { Role, UserProfile } from "../../types/index.ts";
import { parseDepartment, DEPARTMENTS } from "../auth/auth-engine.ts";

export interface ProvisionInstructorParams {
  firstName: string;
  middleName?: string;
  lastName: string;
  email: string;
  department: string;
}

export interface ProvisionInstructorResult {
  success: boolean;
  error?: string;
  user?: UserProfile;
  temporaryPassword?: string;
}

export interface SystemPolicyConfig {
  activeTerm: string;
  academicTerms?: string[];
  miniTerm?: string;
  lateToAbsentRatio: number;
  maxAbsenceThreshold: number;
  departments: string[];
}

export interface PolicyValidationResult {
  valid: boolean;
  error?: string;
}

export const DEFAULT_SYSTEM_POLICY: SystemPolicyConfig = {
  activeTerm: "1st Semester 2026-2027",
  academicTerms: [
    "1st Semester 2026-2027",
    "2nd Semester 2026-2027",
    "Summer Term 2026-2027",
  ],
  miniTerm: "Prelim, Midterm, Semi-Final, Final",
  lateToAbsentRatio: 3,
  maxAbsenceThreshold: 4,
  departments: [...DEPARTMENTS],
};

/**
 * Parses a mini-term/sub-cycle string (e.g. "Prelim, Midterm, Semi-Final, Final" or
 * "Prelim - Midterm - Finals") into clean individual cycle labels.
 */
export function parseMiniTermCycles(miniTerm?: string | null): string[] {
  if (!miniTerm || !miniTerm.trim()) return [];
  return miniTerm
    .split(/\s*[,/•|]\s*|\s+[-–—]\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Generates an institutional-compliant secure temporary password for provisioned faculty accounts.
 */
export function generateTemporaryPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const num = Math.floor(1000 + Math.random() * 9000);
  const letterPart = Array.from({ length: 4 }, () =>
    chars.charAt(Math.floor(Math.random() * chars.length))
  ).join("");
  return `Temp-${letterPart}${num}!`;
}

/**
 * Provisions a new instructor account with assigned academic department
 * and auto-generated temporary password (DOCUMENTATION.md § 4.A).
 * Enforces rule: Instructors cannot self-register; accounts must be provisioned by Admins.
 */
export function provisionInstructorAccount(
  params: ProvisionInstructorParams,
  existingUsers: UserProfile[]
): ProvisionInstructorResult {
  const { firstName, middleName, lastName, email, department } = params;

  if (!firstName.trim() || !lastName.trim() || !email.trim() || !department.trim()) {
    return {
      success: false,
      error: "First Name, Last Name, Official Email, and Department are required.",
    };
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail.includes("@") || !normalizedEmail.includes(".")) {
    return {
      success: false,
      error: "Please provide a valid university email address.",
    };
  }

  const duplicate = existingUsers.some(
    (u) => u.email.toLowerCase() === normalizedEmail
  );
  if (duplicate) {
    return {
      success: false,
      error: `An account with email "${normalizedEmail}" already exists in the institution.`,
    };
  }

  const temporaryPassword = generateTemporaryPassword();
  const newUser: UserProfile = {
    id: `usr_${Date.now()}`,
    email: normalizedEmail,
    firstName: firstName.trim(),
    middleName: middleName?.trim(),
    lastName: lastName.trim(),
    roles: ["instructor"],
    activeView: "instructor",
    department: department.trim(),
    createdAt: new Date().toISOString(),
    isSuspended: false,
    mustResetPassword: true,
  };

  return {
    success: true,
    user: newUser,
    temporaryPassword,
  };
}

/**
 * Filters institutional user directory by text search and role.
 */
export function filterUsers(
  users: UserProfile[],
  searchQuery: string,
  roleFilter: string
): UserProfile[] {
  const cleanQuery = searchQuery.trim().toLowerCase();

  return users.filter((u) => {
    // Role filter
    if (roleFilter !== "all" && !u.roles.includes(roleFilter as Role)) {
      return false;
    }

    // Text search query
    if (!cleanQuery) return true;

    const fullName = `${u.firstName} ${u.middleName || ""} ${u.lastName}`.toLowerCase();
    const email = u.email.toLowerCase();
    const studentNum = u.studentNumber?.toLowerCase() || "";
    const dept = u.department?.toLowerCase() || "";

    return (
      fullName.includes(cleanQuery) ||
      email.includes(cleanQuery) ||
      studentNum.includes(cleanQuery) ||
      dept.includes(cleanQuery)
    );
  });
}

/**
 * Evaluates whether a target user account can be suspended or reactivated.
 * Rules:
 * - Admin accounts cannot be suspended.
 * - Administrators cannot suspend their own account.
 */
export function canSuspendUser(
  targetUser: UserProfile,
  currentUserId?: string
): { allowed: boolean; reason?: string } {
  if (currentUserId && targetUser.id === currentUserId) {
    return {
      allowed: false,
      reason: "Administrators cannot suspend their own account.",
    };
  }
  if (targetUser.roles.includes("admin")) {
    return {
      allowed: false,
      reason: "Administrator accounts are protected and cannot be suspended.",
    };
  }
  return { allowed: true };
}

/**
 * Toggles an account suspension status between ACTIVE and SUSPENDED.
 * Throws an error if the target account is an administrator or self.
 */
export function toggleUserSuspension(
  user: UserProfile,
  currentUserId?: string
): UserProfile {
  const check = canSuspendUser(user, currentUserId);
  if (!check.allowed) {
    throw new Error(check.reason);
  }
  return {
    ...user,
    isSuspended: !user.isSuspended,
  };
}

/**
 * Validates global institutional attendance and term configurations.
 */
export function validateSystemPolicyConfig(
  config: SystemPolicyConfig
): PolicyValidationResult {
  if (!config.activeTerm.trim()) {
    return { valid: false, error: "Active academic term title is required." };
  }

  if (config.lateToAbsentRatio < 1 || config.lateToAbsentRatio > 5) {
    return {
      valid: false,
      error: "Late-to-absent ratio must be between 1 and 5 (standard: 3 Lates = 1 Absent).",
    };
  }

  if (config.maxAbsenceThreshold < 2 || config.maxAbsenceThreshold > 10) {
    return {
      valid: false,
      error: "Maximum absence threshold (FDA limit) must be between 2 and 10 sessions.",
    };
  }

  if (!config.departments || config.departments.length === 0) {
    return { valid: false, error: "At least one active university department is required." };
  }

  if (config.academicTerms && config.academicTerms.length > 0) {
    const hasActive = config.academicTerms.some(
      (t) => t.trim().toLowerCase() === config.activeTerm.trim().toLowerCase()
    );
    if (!hasActive) {
      return {
        valid: false,
        error: "The active term must be included within the configured academic terms.",
      };
    }
  }

  return { valid: true };
}

/**
 * Enforces Strict Academic Privacy rule:
 * While Admins have systemic oversight over users and classes,
 * Admins are strictly blocked at both the UI and API levels from creating, editing,
 * or manipulating grades, attendance records, or individual student academic data.
 */
export function assertAcademicMutationPermitted(
  actor: UserProfile,
  assignedInstructorId: string
): void {
  if (actor.isSuspended) {
    throw new Error(
      "Restricted Account: Your account is administratively suspended. You cannot edit academic records, grades, or attendance."
    );
  }

  if (actor.activeView === "admin") {
    throw new Error(
      "Strict Academic Privacy Violation: System Administrators are barred from creating or modifying student academic records, grades, or attendance."
    );
  }

  if (actor.id !== assignedInstructorId && !actor.roles.includes("instructor")) {
    throw new Error(
      "Academic Record Lock: Only the designated course faculty can modify attendance and grade records."
    );
  }
}

/**
 * Formats a department name and code pair into the canonical "Name: CODE" string.
 * Automatically derives an uppercase abbreviation if no code is provided.
 */
export function formatDepartmentEntry(name: string, code?: string): string {
  const trimmedName = name.trim();
  let trimmedCode = (code || "").trim().toUpperCase();
  if (!trimmedCode) {
    const words = trimmedName.split(/\s+/).filter(Boolean);
    trimmedCode =
      words.length > 1
        ? words.map((w) => w[0].toUpperCase()).join("")
        : trimmedName.slice(0, 4).toUpperCase();
  }
  return `${trimmedName}: ${trimmedCode}`;
}

export interface DepartmentMutationResult {
  success: boolean;
  departments: string[];
  formatted?: string;
  error?: string;
}

/**
 * Adds a new department to the institutional catalog.
 * Validates against duplicate names and codes across existing departments.
 */
export function addDepartment(
  departments: string[],
  name: string,
  code?: string
): DepartmentMutationResult {
  const trimmedName = name.trim();
  if (!trimmedName) {
    return {
      success: false,
      departments,
      error: "Department name is required.",
    };
  }

  const formatted = formatDepartmentEntry(trimmedName, code);
  const parsedNew = parseDepartment(formatted);

  const duplicate = departments.some((d) => {
    const existing = parseDepartment(d);
    return (
      existing.name.toLowerCase() === parsedNew.name.toLowerCase() ||
      existing.code.toLowerCase() === parsedNew.code.toLowerCase()
    );
  });

  if (duplicate) {
    return {
      success: false,
      departments,
      error: `Department "${parsedNew.name}" (${parsedNew.code}) already exists in the institution.`,
    };
  }

  return {
    success: true,
    departments: [...departments, formatted],
    formatted,
  };
}

/**
 * Updates an existing department's name and/or code.
 * Ensures the department exists, validates new values, and prevents colliding
 * with other departments in the institution.
 */
export function updateDepartment(
  departments: string[],
  oldDept: string,
  newName: string,
  newCode?: string
): DepartmentMutationResult {
  const trimmedOld = oldDept.trim();
  const oldIndex = departments.findIndex(
    (d) => d.trim().toLowerCase() === trimmedOld.toLowerCase()
  );

  if (oldIndex === -1) {
    return {
      success: false,
      departments,
      error: `Department "${oldDept}" not found.`,
    };
  }

  const trimmedNewName = newName.trim();
  if (!trimmedNewName) {
    return {
      success: false,
      departments,
      error: "Department name is required.",
    };
  }

  const formatted = formatDepartmentEntry(trimmedNewName, newCode);
  const parsedNew = parseDepartment(formatted);

  // Check collision with other departments (excluding self)
  const collision = departments.some((d, idx) => {
    if (idx === oldIndex) return false;
    const existing = parseDepartment(d);
    return (
      existing.name.toLowerCase() === parsedNew.name.toLowerCase() ||
      existing.code.toLowerCase() === parsedNew.code.toLowerCase()
    );
  });

  if (collision) {
    return {
      success: false,
      departments,
      error: `Department "${parsedNew.name}" (${parsedNew.code}) already exists in the institution.`,
    };
  }

  const updated = [...departments];
  updated[oldIndex] = formatted;

  return {
    success: true,
    departments: updated,
    formatted,
  };
}

/**
 * Deletes an existing department from the catalog.
 * Guarantees that the institution maintains at least one department.
 */
export function deleteDepartment(
  departments: string[],
  deptToDelete: string
): DepartmentMutationResult {
  const trimmed = deptToDelete.trim();
  const index = departments.findIndex(
    (d) => d.trim().toLowerCase() === trimmed.toLowerCase()
  );

  if (index === -1) {
    return {
      success: false,
      departments,
      error: `Department "${deptToDelete}" not found.`,
    };
  }

  if (departments.length <= 1) {
    return {
      success: false,
      departments,
      error: "The institution must maintain at least one department.",
    };
  }

  return {
    success: true,
    departments: departments.filter((_, idx) => idx !== index),
  };
}

/**
 * Evaluates whether a user belongs to a specific department by comparing
 * exact string match, parsed name, or parsed code.
 */
export function isUserInDepartment(user: UserProfile, targetDept: string): boolean {
  if (!user.department) return false;
  const target = parseDepartment(targetDept);
  const userDept = parseDepartment(user.department);

  return (
    user.department.trim().toLowerCase() === targetDept.trim().toLowerCase() ||
    (Boolean(target.name) && userDept.name.toLowerCase() === target.name.toLowerCase()) ||
    (Boolean(target.code) && userDept.code.toLowerCase() === target.code.toLowerCase())
  );
}

/**
 * Counts how many users in the provided directory are assigned to the target department.
 */
export function countUsersInDepartment(users: UserProfile[], dept: string): number {
  return users.filter((u) => isUserInDepartment(u, dept)).length;
}

/**
 * Returns all users in the provided directory assigned to the target department.
 */
export function getUsersInDepartment(users: UserProfile[], dept: string): UserProfile[] {
  return users.filter((u) => isUserInDepartment(u, dept));
}
/**
 * Adds a new academic term to the institutional terms list.
 */
export function addAcademicTerm(
  terms: string[],
  newTerm: string
): { success: boolean; error?: string; terms: string[] } {
  const clean = newTerm.trim();
  if (!clean) {
    return { success: false, error: "Academic term title cannot be empty.", terms };
  }

  const exists = terms.some((t) => t.trim().toLowerCase() === clean.toLowerCase());
  if (exists) {
    return {
      success: false,
      error: `An academic term named "${clean}" already exists.`,
      terms,
    };
  }

  return {
    success: true,
    terms: [...terms, clean],
  };
}

/**
 * Removes an academic term from the institutional terms list.
 * Enforces rule: Cannot remove the active term or leave the list empty.
 */
export function removeAcademicTerm(
  terms: string[],
  termToRemove: string,
  activeTerm: string
): { success: boolean; error?: string; terms: string[] } {
  const cleanToRemove = termToRemove.trim().toLowerCase();
  const cleanActive = activeTerm.trim().toLowerCase();

  if (cleanToRemove === cleanActive) {
    return {
      success: false,
      error: "Cannot delete the currently active term. Set another term as active first.",
      terms,
    };
  }

  if (terms.length <= 1) {
    return {
      success: false,
      error: "The institution must maintain at least one academic term.",
      terms,
    };
  }

  const filtered = terms.filter((t) => t.trim().toLowerCase() !== cleanToRemove);
  if (filtered.length === terms.length) {
    return { success: false, error: "Academic term not found.", terms };
  }

  return { success: true, terms: filtered };
}

/**
 * Sets a target term as the active term.
 */
export function setActiveAcademicTerm(
  terms: string[],
  targetTerm: string
): { success: boolean; error?: string; activeTerm: string } {
  const clean = targetTerm.trim();
  const found = terms.find((t) => t.trim().toLowerCase() === clean.toLowerCase());
  if (!found) {
    return {
      success: false,
      error: `Term "${targetTerm}" is not in the list of academic terms.`,
      activeTerm: "",
    };
  }

  return { success: true, activeTerm: found };
}
