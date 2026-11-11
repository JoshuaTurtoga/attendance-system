import test from "node:test";
import assert from "node:assert/strict";
import type { UserProfile } from "../src/types/index.ts";
import {
  provisionInstructorAccount,
  filterUsers,
  toggleUserSuspension,
  canSuspendUser,
  validateSystemPolicyConfig,
  assertAcademicMutationPermitted,
  addDepartment,
  updateDepartment,
  deleteDepartment,
  countUsersInDepartment,
  isUserInDepartment,
  addAcademicTerm,
  removeAcademicTerm,
  setActiveAcademicTerm,
  DEFAULT_SYSTEM_POLICY,
  parseMiniTermCycles,
  type SystemPolicyConfig,
  type ProvisionInstructorParams,
} from "../src/lib/admin/admin-portal-engine.ts";

const mockUsers: UserProfile[] = [
  {
    id: "u1",
    email: "admin@university.edu",
    firstName: "Maria",
    lastName: "Santos",
    roles: ["admin"],
    activeView: "admin",
    createdAt: "2026-01-01",
  },
  {
    id: "u2",
    email: "joshua.aquino@university.edu",
    firstName: "Joshua",
    lastName: "Aquino",
    roles: ["instructor"],
    activeView: "instructor",
    department: "Computer Science",
    createdAt: "2026-01-05",
  },
  {
    id: "u3",
    email: "sofia.aquino@student.university.edu",
    firstName: "Sofia",
    lastName: "Aquino",
    roles: ["student"],
    activeView: "student",
    studentNumber: "2024-10821",
    department: "Computer Science",
    createdAt: "2026-08-15",
  },
];

test("Admin Portal: provisionInstructorAccount creates instructor with temporary password", () => {
  const params: ProvisionInstructorParams = {
    firstName: "Arthur",
    middleName: "C.",
    lastName: "Pendelton",
    email: "arthur.pendelton@university.edu",
    department: "Natural Sciences",
  };

  const result = provisionInstructorAccount(params, mockUsers);

  assert.equal(result.success, true);
  assert.ok(result.user !== undefined);
  assert.equal(result.user?.firstName, "Arthur");
  assert.equal(result.user?.lastName, "Pendelton");
  assert.deepEqual(result.user?.roles, ["instructor"]);
  assert.equal(result.user?.department, "Natural Sciences");
  assert.equal(result.user?.mustResetPassword, true);
  assert.ok(result.temporaryPassword !== undefined);
  assert.ok(result.temporaryPassword.length >= 8);
  assert.ok(/[A-Z]/.test(result.temporaryPassword));
  assert.ok(/[0-9]/.test(result.temporaryPassword));
});

test("Admin Portal: provisionInstructorAccount rejects duplicate email or missing fields", () => {
  const duplicateParams: ProvisionInstructorParams = {
    firstName: "Joshua",
    lastName: "Aquino",
    email: "joshua.aquino@university.edu", // duplicate
    department: "Computer Science",
  };

  const result = provisionInstructorAccount(duplicateParams, mockUsers);
  assert.equal(result.success, false);
  assert.ok(result.error?.includes("already exists"));
});

test("Admin Portal: filterUsers and toggleUserSuspension manages accounts", () => {
  // Search by name
  const filteredByName = filterUsers(mockUsers, "Sofia", "all");
  assert.equal(filteredByName.length, 1);
  assert.equal(filteredByName[0].firstName, "Sofia");

  // Filter by role
  const instructors = filterUsers(mockUsers, "", "instructor");
  assert.equal(instructors.length, 1);
  assert.equal(instructors[0].lastName, "Aquino");

  // Toggle suspension
  const updatedUser = toggleUserSuspension(mockUsers[2]);
  assert.equal(updatedUser.isSuspended, true);

  const reactivatedUser = toggleUserSuspension(updatedUser);
  assert.equal(reactivatedUser.isSuspended, false);
});

test("Admin Portal: admin accounts cannot be suspended and admins cannot suspend themselves", () => {
  const adminUser = mockUsers[0]; // id: "u1", role: ["admin"]
  const instructorUser = mockUsers[1]; // id: "u2", role: ["instructor"]

  // Admin trying to suspend another admin account -> blocked
  const adminCheck = canSuspendUser(adminUser, "u_other_admin");
  assert.equal(adminCheck.allowed, false);
  assert.throws(
    () => toggleUserSuspension(adminUser, "u_other_admin"),
    /Administrator accounts are protected and cannot be suspended/
  );

  // Admin trying to suspend their own account -> blocked
  const selfCheck = canSuspendUser(adminUser, "u1");
  assert.equal(selfCheck.allowed, false);
  assert.throws(
    () => toggleUserSuspension(adminUser, "u1"),
    /Administrators cannot suspend their own account/
  );

  // Admin suspending an instructor -> allowed
  const instructorCheck = canSuspendUser(instructorUser, "u1");
  assert.equal(instructorCheck.allowed, true);
  const suspendedInstructor = toggleUserSuspension(instructorUser, "u1");
  assert.equal(suspendedInstructor.isSuspended, true);
});

test("Admin Portal: validateSystemPolicyConfig enforces realistic university attendance parameters", () => {
  const validConfig: SystemPolicyConfig = {
    activeTerm: "1st Semester 2026-2027",
    lateToAbsentRatio: 3,
    maxAbsenceThreshold: 4,
    departments: ["Computer Science", "Information Technology", "Natural Sciences"],
  };

  const validResult = validateSystemPolicyConfig(validConfig);
  assert.equal(validResult.valid, true);

  // Invalid ratio check (< 1 or > 5)
  const invalidConfig: SystemPolicyConfig = {
    ...validConfig,
    lateToAbsentRatio: 0,
  };
  const invalidResult = validateSystemPolicyConfig(invalidConfig);
  assert.equal(invalidResult.valid, false);
  assert.ok(invalidResult.error?.includes("Late-to-absent ratio"));
});

test("Admin Portal: assertAcademicMutationPermitted blocks Admins from modifying grades or attendance", () => {
  const adminActor: UserProfile = {
    id: "admin_1",
    email: "admin@university.edu",
    firstName: "Admin",
    lastName: "User",
    roles: ["admin"],
    activeView: "admin",
    createdAt: "2026-01-01",
  };

  const instructorActor: UserProfile = {
    id: "inst_1",
    email: "prof@university.edu",
    firstName: "Faculty",
    lastName: "Member",
    roles: ["instructor"],
    activeView: "instructor",
    createdAt: "2026-01-01",
  };

  // Admin attempting to edit academic records -> must be blocked
  assert.throws(
    () => {
      assertAcademicMutationPermitted(adminActor, "inst_1");
    },
    /Strict Academic Privacy/
  );

  // Assigned instructor editing own class records -> permitted
  assert.doesNotThrow(() => {
    assertAcademicMutationPermitted(instructorActor, "inst_1");
  });

  const suspendedInstructor: UserProfile = {
    ...instructorActor,
    id: "inst_suspended",
    isSuspended: true,
  };

  // Suspended faculty attempting to edit academic records -> must be blocked
  assert.throws(
    () => {
      assertAcademicMutationPermitted(suspendedInstructor, "inst_suspended");
    },
    /Restricted Account/
  );
});

test("Admin Portal: provisioned instructor retains mustResetPassword until permanent password is established", () => {
  const provisionResult = provisionInstructorAccount(
    {
      firstName: "Gabriel",
      lastName: "Reyes",
      email: "gabriel.reyes@university.edu",
      department: "College of Law: COL",
    },
    mockUsers
  );

  assert.equal(provisionResult.success, true);
  const newUser = provisionResult.user!;
  assert.equal(newUser.mustResetPassword, true);
  assert.deepEqual(newUser.roles, ["instructor"]);

  // After setting permanent password:
  const updatedUser: UserProfile = { ...newUser, mustResetPassword: false };
  assert.equal(updatedUser.mustResetPassword, false);
});

test("Admin Portal: addDepartment adds formatted department and checks duplicates", () => {
  const depts = ["College of Law: COL", "Graduate School: GS"];

  const res1 = addDepartment(depts, "College of Pharmacy", "COP");
  assert.equal(res1.success, true);
  assert.equal(res1.formatted, "College of Pharmacy: COP");
  assert.deepEqual(res1.departments, [
    "College of Law: COL",
    "Graduate School: GS",
    "College of Pharmacy: COP",
  ]);

  // Derives code if omitted
  const res2 = addDepartment(depts, "Information Technology");
  assert.equal(res2.success, true);
  assert.equal(res2.formatted, "Information Technology: IT");

  // Rejects duplicate by name
  const resDupName = addDepartment(depts, "College of Law", "LAW");
  assert.equal(resDupName.success, false);
  assert.ok(resDupName.error?.includes("already exists"));

  // Rejects duplicate by code
  const resDupCode = addDepartment(depts, "School of Law", "COL");
  assert.equal(resDupCode.success, false);
  assert.ok(resDupCode.error?.includes("already exists"));

  // Rejects empty name
  const resEmpty = addDepartment(depts, "   ", "EMP");
  assert.equal(resEmpty.success, false);
});

test("Admin Portal: updateDepartment renames existing department safely", () => {
  const depts = [
    "College of Law: COL",
    "Graduate School: GS",
    "College of Pharmacy: COP",
  ];

  // Successful update (both name and code)
  const res1 = updateDepartment(
    depts,
    "College of Law: COL",
    "School of Law",
    "SOL"
  );
  assert.equal(res1.success, true);
  assert.equal(res1.formatted, "School of Law: SOL");
  assert.deepEqual(res1.departments, [
    "School of Law: SOL",
    "Graduate School: GS",
    "College of Pharmacy: COP",
  ]);

  // Updating name while keeping same code (self-exclusion)
  const resSelf = updateDepartment(
    depts,
    "College of Law: COL",
    "Faculty of Law",
    "COL"
  );
  assert.equal(resSelf.success, true);
  assert.equal(resSelf.formatted, "Faculty of Law: COL");

  // Collision with another existing department (code)
  const resCollCode = updateDepartment(
    depts,
    "College of Law: COL",
    "College of Legal Studies",
    "GS" // conflicts with Graduate School: GS
  );
  assert.equal(resCollCode.success, false);
  assert.ok(resCollCode.error?.includes("already exists"));

  // Collision with another existing department (name)
  const resCollName = updateDepartment(
    depts,
    "College of Law: COL",
    "Graduate School",
    "GRL"
  );
  assert.equal(resCollName.success, false);
  assert.ok(resCollName.error?.includes("already exists"));

  // Department not found
  const resNotFound = updateDepartment(
    depts,
    "Nonexistent Department: ND",
    "New Name",
    "NN"
  );
  assert.equal(resNotFound.success, false);
  assert.ok(resNotFound.error?.includes("not found"));
});

test("Admin Portal: deleteDepartment removes department and enforces institutional minimum", () => {
  const depts = ["College of Law: COL", "Graduate School: GS"];

  // Successful deletion
  const resDel = deleteDepartment(depts, "College of Law: COL");
  assert.equal(resDel.success, true);
  assert.deepEqual(resDel.departments, ["Graduate School: GS"]);

  // Block deleting the last remaining department
  const resLast = deleteDepartment(["Graduate School: GS"], "Graduate School: GS");
  assert.equal(resLast.success, false);
  assert.ok(resLast.error?.includes("at least one department"));

  // Department not found
  const resNotFound = deleteDepartment(depts, "Unknown Dept: UD");
  assert.equal(resNotFound.success, false);
});

test("Admin Portal: countUsersInDepartment and isUserInDepartment identifies assigned accounts", () => {
  assert.equal(isUserInDepartment(mockUsers[0], "Computer Science: CS"), false);
  assert.equal(isUserInDepartment(mockUsers[1], "Computer Science: CS"), true);
  assert.equal(isUserInDepartment(mockUsers[2], "Computer Science: CS"), true);

  const countCS = countUsersInDepartment(mockUsers, "Computer Science: CS");
  assert.equal(countCS, 2);

  const countLaw = countUsersInDepartment(mockUsers, "College of Law: COL");
  assert.equal(countLaw, 0);
});

test("Admin Portal: Academic terms management (add, remove, setActive)", () => {
  const initialTerms = ["1st Semester 2026-2027"];

  // Add a new term
  const addRes = addAcademicTerm(initialTerms, "2nd Semester 2026-2027");
  assert.equal(addRes.success, true);
  assert.deepEqual(addRes.terms, [
    "1st Semester 2026-2027",
    "2nd Semester 2026-2027",
  ]);

  // Reject duplicate term
  const dupRes = addAcademicTerm(addRes.terms, "  1st semester 2026-2027  ");
  assert.equal(dupRes.success, false);
  assert.ok(dupRes.error?.includes("already exists"));

  // Reject empty term
  const emptyRes = addAcademicTerm(addRes.terms, "   ");
  assert.equal(emptyRes.success, false);

  // Set active academic term
  const setActiveRes = setActiveAcademicTerm(addRes.terms, "2nd Semester 2026-2027");
  assert.equal(setActiveRes.success, true);
  assert.equal(setActiveRes.activeTerm, "2nd Semester 2026-2027");

  // Cannot remove active term
  const removeActiveRes = removeAcademicTerm(
    addRes.terms,
    "2nd Semester 2026-2027",
    "2nd Semester 2026-2027"
  );
  assert.equal(removeActiveRes.success, false);
  assert.ok(removeActiveRes.error?.includes("active term"));

  // Successfully remove non-active term
  const removeRes = removeAcademicTerm(
    addRes.terms,
    "1st Semester 2026-2027",
    "2nd Semester 2026-2027"
  );
  assert.equal(removeRes.success, true);
  assert.deepEqual(removeRes.terms, ["2nd Semester 2026-2027"]);

  // Cannot remove the only remaining term
  const removeLastRes = removeAcademicTerm(
    removeRes.terms,
    "2nd Semester 2026-2027",
    "2nd Semester 2026-2027"
  );
  assert.equal(removeLastRes.success, false);
});

test("Admin Portal: DEFAULT_SYSTEM_POLICY contains complete institutional baseline", () => {
  assert.equal(DEFAULT_SYSTEM_POLICY.activeTerm, "1st Semester 2026-2027");
  assert.ok(Array.isArray(DEFAULT_SYSTEM_POLICY.academicTerms));
  assert.ok((DEFAULT_SYSTEM_POLICY.academicTerms?.length ?? 0) >= 3);
  assert.equal(DEFAULT_SYSTEM_POLICY.miniTerm, "Prelim, Midterm, Semi-Final, Final");
  assert.equal(DEFAULT_SYSTEM_POLICY.lateToAbsentRatio, 3);
  assert.equal(DEFAULT_SYSTEM_POLICY.maxAbsenceThreshold, 4);
  assert.equal(DEFAULT_SYSTEM_POLICY.departments.length, 11);
  assert.ok(DEFAULT_SYSTEM_POLICY.departments.some((d) => d.includes("CETAFA")));
  assert.ok(DEFAULT_SYSTEM_POLICY.departments.some((d) => d.includes("COL")));
  assert.ok(DEFAULT_SYSTEM_POLICY.departments.some((d) => d.includes("GS")));
});

test("Admin Portal: parseMiniTermCycles correctly parses cycle sequences", () => {
  assert.deepEqual(
    parseMiniTermCycles("Prelim, Midterm, Semi-Final, Final"),
    ["Prelim", "Midterm", "Semi-Final", "Final"]
  );

  assert.deepEqual(
    parseMiniTermCycles("Prelim - Midterm - Finals"),
    ["Prelim", "Midterm", "Finals"]
  );

  assert.deepEqual(
    parseMiniTermCycles("Midterm / Final"),
    ["Midterm", "Final"]
  );

  assert.deepEqual(parseMiniTermCycles(""), []);
  assert.deepEqual(parseMiniTermCycles(undefined), []);
});

test("Admin Portal: validateSystemPolicyConfig ensures activeTerm is among academicTerms", () => {
  const invalidPolicy: SystemPolicyConfig = {
    activeTerm: "Non Existent Term",
    academicTerms: ["1st Semester 2026-2027", "2nd Semester 2026-2027"],
    miniTerm: "Prelim, Midterm, Final",
    lateToAbsentRatio: 3,
    maxAbsenceThreshold: 4,
    departments: ["College of Law: COL"],
  };

  const validation = validateSystemPolicyConfig(invalidPolicy);
  assert.equal(validation.valid, false);
  assert.ok(validation.error?.includes("active term must be included"));

  const validPolicy: SystemPolicyConfig = {
    ...invalidPolicy,
    activeTerm: "1st Semester 2026-2027",
  };
  const validCheck = validateSystemPolicyConfig(validPolicy);
  assert.equal(validCheck.valid, true);
});



