"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { AcademicClass, UserProfile } from "@/types";
import { useAuth } from "@/features/auth/auth-context";
import { useOffline } from "@/features/offline/offline-context";
import { ensureFreshSupabaseSession } from "@/lib/supabase/session-guard";
import { applyOutboxToPolicy } from "@/lib/offline/conflict-engine";
import {
  isLikelyNetworkError,
  listOutboxForUser,
  loadOfflineSnapshot,
  saveOfflineSnapshot,
} from "@/lib/offline/offline-db";
import { listProfiles, setSuspension } from "@/lib/data/profiles";
import { listVisibleClasses } from "@/lib/data/classes";
import { listRosterCounts } from "@/lib/data/roster";
import {
  fetchSystemPolicy,
  saveSystemPolicy,
  cascadeDepartmentRename,
  cascadeDepartmentDelete,
} from "@/lib/data/admin";
import { formatTime12Hour } from "@/lib/schedule/timetable-engine";
import { appCache } from "@/lib/cache/data-cache";
import {
  filterUsers,
  toggleUserSuspension,
  canSuspendUser,
  addDepartment,
  updateDepartment,
  deleteDepartment,
  countUsersInDepartment,
  isUserInDepartment,
  type SystemPolicyConfig,
  DEFAULT_SYSTEM_POLICY,
  parseMiniTermCycles,
} from "@/lib/admin/admin-portal-engine";
import { parseDepartment } from "@/lib/auth/auth-engine";
import { AdminProvisionModal } from "./admin-provision-modal";
import { AdminTermConfigModal } from "./admin-term-config-modal";
import {
  AdminDepartmentModal,
  type DepartmentModalMode,
} from "./admin-department-modal";
import { EmptyState } from "./empty-state";
import { DepartmentLabel } from "./department-label";
import {
  ShieldAlert,
  Users,
  Settings,
  GraduationCap,
  Lock,
  UserPlus,
  BookOpen,
  Search,
  CheckCircle2,
  Ban,
  Building2,
  Calendar,
  Clock,
  Info,
  ShieldCheck,
  Check,
  Pencil,
  Trash2,
  Plus,
} from "lucide-react";

interface AdminClassOverview {
  id: string;
  courseCode: string;
  courseTitle: string;
  section: string;
  instructorName: string;
  instructorEmail: string;
  department: string;
  enrolledCount: number;
  schedule: string;
  room: string;
  joinCode: string;
  term: string;
}

const EMPTY_POLICY: SystemPolicyConfig = DEFAULT_SYSTEM_POLICY;

/** Projects a stored class + its instructor + headcount into the admin table row. */
function toClassOverview(
  cls: AcademicClass,
  usersById: Map<string, UserProfile>,
  rosterCounts: Record<string, number>
): AdminClassOverview {
  const instructor = usersById.get(cls.instructorId);
  const primary = cls.schedule[0];
  const schedule = cls.schedule.length
    ? `${cls.schedule.map((b) => b.dayOfWeek.slice(0, 3)).join(" / ")}${
        primary
          ? ` (${formatTime12Hour(primary.startTime)} - ${formatTime12Hour(
              primary.endTime
            )})`
          : ""
      }`
    : "Schedule not set";

  return {
    id: cls.id,
    courseCode: cls.courseCode,
    courseTitle: cls.courseTitle,
    section: cls.section,
    instructorName: instructor
      ? `${instructor.firstName} ${instructor.lastName}`
      : "Unassigned",
    instructorEmail: instructor?.email ?? "—",
    department: instructor?.department ?? cls.term,
    enrolledCount: rosterCounts[cls.id] ?? 0,
    schedule,
    room: primary?.room ?? "TBA",
    joinCode: cls.joinCode,
    term: cls.term,
  };
}

export type AdminTab = "overview" | "users" | "classes" | "policies";

export interface AdminHubProps {
  activeTab?: AdminTab;
}

export function AdminHub({ activeTab = "overview" }: AdminHubProps = {}) {
  const { currentUser, supabase } = useAuth();
  const { isOnline, outboxItems, queueMutation, showOnlineOnlyAlert } =
    useOffline();
  const outboxRef = React.useRef(outboxItems);
  useEffect(() => {
    outboxRef.current = outboxItems;
  }, [outboxItems]);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [classes, setClasses] = useState<AcademicClass[]>([]);
  const [rosterCounts, setRosterCounts] = useState<Record<string, number>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Search & Filters for User Directory
  const [userSearchQuery, setUserSearchQuery] = useState("");
  const [userRoleFilter, setUserRoleFilter] = useState<string>("all");

  // Search for Classes
  const [classSearchQuery, setClassSearchQuery] = useState("");

  // Term Filter for Admin View
  const [selectedTermFilter, setSelectedTermFilter] = useState<string>("all");

  // Modals state
  const [isProvisionModalOpen, setIsProvisionModalOpen] = useState(false);
  const [isTermConfigModalOpen, setIsTermConfigModalOpen] = useState(false);
  const [isDeptModalOpen, setIsDeptModalOpen] = useState(false);
  const [deptModalMode, setDeptModalMode] = useState<DepartmentModalMode | null>(null);

  // System Policy Config state
  const [systemConfig, setSystemConfig] = useState<SystemPolicyConfig>(EMPTY_POLICY);

  // Action status message
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  interface AdminDataBundle {
    users: UserProfile[];
    classes: AcademicClass[];
    rosterCounts: Record<string, number>;
    systemConfig: SystemPolicyConfig;
  }

  const loadAdminData = useCallback(async () => {
    if (!supabase || !currentUser) {
      if (!supabase) setIsLoading(false);
      return;
    }

    const latestOutbox = await listOutboxForUser(currentUser.id);

    const applyBundle = (bundle: AdminDataBundle) => {
      setUsers(bundle.users);
      setClasses(bundle.classes);
      setRosterCounts(bundle.rosterCounts);
      if (bundle.systemConfig) {
        setSystemConfig(applyOutboxToPolicy(bundle.systemConfig, latestOutbox));
      }
    };

    const cached = appCache.get<AdminDataBundle>("admin_overview_data");
    let hasFallback = false;

    if (cached) {
      applyBundle(cached);
      hasFallback = true;
      setIsLoading(false);
    } else {
      const offlineSnap = await loadOfflineSnapshot<AdminDataBundle>(
        currentUser.id,
        "admin_overview_data"
      );
      if (offlineSnap) {
        applyBundle(offlineSnap.data);
        hasFallback = true;
        setIsLoading(false);
      } else {
        setIsLoading(true);
      }
    }
    setLoadError(null);

    if (!isOnline) {
      setIsLoading(false);
      return;
    }

    try {
      const hasSession = await ensureFreshSupabaseSession(supabase);
      if (!hasSession) {
        return;
      }

      const [profiles, classList, counts, policy] = await Promise.all([
        listProfiles(supabase),
        listVisibleClasses(supabase),
        listRosterCounts(supabase),
        fetchSystemPolicy(supabase),
      ]);
      const bundle: AdminDataBundle = {
        users: profiles,
        classes: classList,
        rosterCounts: counts,
        systemConfig: policy || EMPTY_POLICY,
      };
      appCache.set("admin_overview_data", bundle, 30_000, ["admin"]);
      if (currentUser) {
        void saveOfflineSnapshot(currentUser.id, "admin_overview_data", bundle);
      }
      applyBundle(bundle);
    } catch (err) {
      if (!hasFallback) {
        setLoadError(
          err instanceof Error ? err.message : "Unable to load institutional data."
        );
      }
    } finally {
      setIsLoading(false);
    }
  }, [supabase, currentUser, isOnline]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadAdminData();
    });
  }, [loadAdminData]);

  useEffect(() => {
    const onSyncComplete = () => {
      void loadAdminData();
    };
    window.addEventListener("koalify:sync-complete", onSyncComplete);
    return () => window.removeEventListener("koalify:sync-complete", onSyncComplete);
  }, [loadAdminData]);

  const handleToggleSuspension = async (user: UserProfile) => {
    if (!isOnline) {
      showOnlineOnlyAlert("Suspending or reactivating user accounts");
      return;
    }
    const check = canSuspendUser(user, currentUser?.id);
    if (!check.allowed) {
      showToast(check.reason || "Action not permitted on administrator accounts.");
      return;
    }
    const updated = toggleUserSuspension(user, currentUser?.id);
    setUsers((prev) => prev.map((u) => (u.id === user.id ? updated : u)));
    appCache.invalidateTag("admin");
    try {
      if (supabase) await setSuspension(supabase, user.id, Boolean(updated.isSuspended));
      showToast(
        updated.isSuspended
          ? `Account for ${user.firstName} ${user.lastName} has been suspended.`
          : `Account for ${user.firstName} ${user.lastName} has been reactivated.`
      );
    } catch (err) {
      setUsers((prev) => prev.map((u) => (u.id === user.id ? user : u)));
      showToast(err instanceof Error ? err.message : "Unable to update the account.");
    }
  };

  const handleInstructorProvisioned = (newUser: UserProfile) => {
    setUsers((prev) => [
      newUser,
      ...prev.filter((u) => u.id !== newUser.id && u.email !== newUser.email),
    ]);
    appCache.invalidateTag("admin");
    showToast(
      `Faculty account for ${newUser.firstName} ${newUser.lastName} provisioned successfully.`
    );
  };

  const handleSaveConfig = async (
    newConfig: SystemPolicyConfig,
    renames: Array<{ oldDept: string; newDept: string }> = [],
    deletions: string[] = []
  ) => {
    if (!isOnline && (renames.length > 0 || deletions.length > 0)) {
      showOnlineOnlyAlert("Renaming or deleting departments across users");
      return;
    }

    const queuePolicyOffline = async () => {
      await queueMutation({
        kind: "policy_update",
        entityKey: "system_policy::1",
        label: "Institutional Policy Settings",
        baseValue: systemConfig,
        localValue: newConfig,
        payload: { config: newConfig },
      });
      setSystemConfig(newConfig);
      appCache.invalidateTag("admin");
      showToast("Policy changes saved offline — will sync when online.");
    };

    try {
      if (!isOnline) {
        await queuePolicyOffline();
        return;
      }
      if (supabase) {
        await saveSystemPolicy(supabase, newConfig);
        for (const { oldDept, newDept } of renames) {
          await cascadeDepartmentRename(supabase, oldDept, newDept);
        }
        for (const dept of deletions) {
          await cascadeDepartmentDelete(supabase, dept);
        }
      }
      setSystemConfig(newConfig);
      if (renames.length > 0 || deletions.length > 0) {
        setUsers((prev) =>
          prev.map((u) => {
            if (!u.department) return u;
            let updatedDept: string | undefined = u.department;
            for (const { oldDept, newDept } of renames) {
              if (isUserInDepartment(u, oldDept)) {
                updatedDept = newDept;
              }
            }
            for (const del of deletions) {
              if (isUserInDepartment(u, del)) {
                updatedDept = undefined;
              }
            }
            return { ...u, department: updatedDept };
          })
        );
      }
      appCache.invalidateTag("admin");
      showToast("Institutional policies and term settings updated.");
    } catch (err) {
      if (renames.length === 0 && deletions.length === 0 && isLikelyNetworkError(err)) {
        await queuePolicyOffline();
      } else {
        showToast(err instanceof Error ? err.message : "Unable to save policies.");
      }
    }
  };

  const handleAddDepartmentDirect = async (name: string, code: string) => {
    if (!isOnline) {
      showOnlineOnlyAlert("Adding an academic department");
      return;
    }
    const res = addDepartment(systemConfig.departments, name, code);
    if (!res.success) throw new Error(res.error);
    const updatedConfig = { ...systemConfig, departments: res.departments };
    if (supabase) await saveSystemPolicy(supabase, updatedConfig);
    setSystemConfig(updatedConfig);
    appCache.invalidateTag("admin");
    showToast(`Department "${res.formatted}" added successfully.`);
  };

  const handleEditDepartmentDirect = async (
    oldDept: string,
    newName: string,
    newCode: string
  ) => {
    if (!isOnline) {
      showOnlineOnlyAlert("Renaming an academic department");
      return;
    }
    const res = updateDepartment(systemConfig.departments, oldDept, newName, newCode);
    if (!res.success) throw new Error(res.error);
    const updatedConfig = { ...systemConfig, departments: res.departments };
    if (supabase) {
      await saveSystemPolicy(supabase, updatedConfig);
      await cascadeDepartmentRename(supabase, oldDept, res.formatted!);
    }
    setSystemConfig(updatedConfig);
    setUsers((prev) =>
      prev.map((u) =>
        isUserInDepartment(u, oldDept) ? { ...u, department: res.formatted } : u
      )
    );
    appCache.invalidateTag("admin");
    showToast(`Department "${res.formatted}" updated successfully.`);
  };

  const handleDeleteDepartmentDirect = async (deptToDelete: string) => {
    if (!isOnline) {
      showOnlineOnlyAlert("Deleting an academic department");
      return;
    }
    const res = deleteDepartment(systemConfig.departments, deptToDelete);
    if (!res.success) throw new Error(res.error);
    const updatedConfig = { ...systemConfig, departments: res.departments };
    if (supabase) {
      await saveSystemPolicy(supabase, updatedConfig);
      await cascadeDepartmentDelete(supabase, deptToDelete);
    }
    setSystemConfig(updatedConfig);
    setUsers((prev) =>
      prev.map((u) =>
        isUserInDepartment(u, deptToDelete) ? { ...u, department: undefined } : u
      )
    );
    appCache.invalidateTag("admin");
    showToast(`Department "${deptToDelete}" deleted successfully.`);
  };

  // Filtered User list
  const filteredUsers = filterUsers(users, userSearchQuery, userRoleFilter);

  const usersById = useMemo(
    () => new Map(users.map((u) => [u.id, u])),
    [users]
  );

  const availableTerms = useMemo(() => {
    const set = new Set<string>();
    if (systemConfig.academicTerms && systemConfig.academicTerms.length > 0) {
      systemConfig.academicTerms.forEach((t) => set.add(t));
    }
    if (systemConfig.activeTerm && systemConfig.activeTerm !== "No term configured") {
      set.add(systemConfig.activeTerm);
    }
    classes.forEach((c) => {
      if (c.term) set.add(c.term);
    });
    return Array.from(set);
  }, [systemConfig, classes]);

  const termFilteredClasses = useMemo(() => {
    if (selectedTermFilter === "all") return classes;
    return classes.filter((c) => c.term === selectedTermFilter);
  }, [classes, selectedTermFilter]);

  const classOverviews = useMemo(
    () => termFilteredClasses.map((cls) => toClassOverview(cls, usersById, rosterCounts)),
    [termFilteredClasses, usersById, rosterCounts]
  );

  // Filtered Classes list
  const filteredClasses = classOverviews.filter((c) => {
    if (!classSearchQuery.trim()) return true;
    const q = classSearchQuery.toLowerCase();
    return (
      c.courseCode.toLowerCase().includes(q) ||
      c.courseTitle.toLowerCase().includes(q) ||
      c.instructorName.toLowerCase().includes(q) ||
      c.department.toLowerCase().includes(q) ||
      c.section.toLowerCase().includes(q) ||
      c.term.toLowerCase().includes(q)
    );
  });

  const facultyCount = users.filter((u) => u.roles.includes("instructor")).length;
  const studentCount = users.filter((u) => u.roles.includes("student")).length;

  return (
    <div className="space-y-8">
      {/* Toast notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 p-4 rounded-2xl bg-zinc-950 text-white shadow-2xl border border-zinc-800 flex items-start gap-3 text-xs font-semibold animate-in slide-in-from-bottom-2 duration-200 max-w-[calc(100vw-3rem)]">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <span className="min-w-0 break-words">{toastMessage}</span>
        </div>
      )}

      {/* Institutional Academic Governance Notice */}
      <div
        className="stagger-block flex items-start gap-4 p-5 rounded-3xl bg-amber-50/80 border border-amber-200/90 text-amber-950 shadow-xs"
        style={{ "--i": 0 } as React.CSSProperties}
      >
        <div className="w-10 h-10 rounded-2xl bg-amber-100 flex items-center justify-center shrink-0 text-amber-800">
          <ShieldCheck className="w-5 h-5 text-amber-800" />
        </div>
        <div className="text-xs space-y-1 min-w-0">
          <p className="font-bold text-amber-900 text-sm">
            Institutional Governance &amp; Academic Privacy
          </p>
          <p className="text-amber-800/90 leading-relaxed">
            As System Administrator, you manage accounts, academic departments, and attendance policies.
            Per university policy,{" "}
            <strong>
              academic records (grades, roll-call sessions, and student scores) are strictly locked from administrative modification.
            </strong>{" "}
            Only designated course faculty may create or edit academic evaluations.
          </p>
        </div>
      </div>

      {loadError && (
        <div className="flex items-start gap-3 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs font-semibold">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <span className="min-w-0 break-words">{loadError}</span>
        </div>
      )}

      {/* TAB 1: SYSTEM OVERSIGHT */}
      {activeTab === "overview" && (
        <div className="space-y-8">
          {/* Overview Term Selector */}
          <div
            className="stagger-block flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-3xl bg-white border border-zinc-200/80 shadow-xs"
            style={{ "--i": 1 } as React.CSSProperties}
          >
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[#7C1D26]/10 text-[#7C1D26] flex items-center justify-center">
                <Calendar className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-bold text-zinc-900">Dashboard Term Scope</p>
                <p className="text-[11px] text-zinc-500">
                  Filter dashboard metrics and classes by specific academic term
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs font-semibold text-zinc-600 hidden sm:inline">Scope:</label>
              <select
                value={selectedTermFilter}
                onChange={(e) => setSelectedTermFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-zinc-200 bg-zinc-50 text-xs font-semibold text-zinc-800 focus:outline-none focus:ring-2 focus:ring-[#7C1D26] cursor-pointer"
              >
                <option value="all">All Academic Terms ({classes.length} classes)</option>
                {availableTerms.map((t) => (
                  <option key={t} value={t}>
                    {t} {t === systemConfig.activeTerm ? "(Active Term)" : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Admin Stat Cards */}
          <div
            className="stagger-block grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
            style={{ "--i": 2 } as React.CSSProperties}
          >
            <div className="p-5 rounded-3xl bg-white border border-zinc-200/80 shadow-xs">
              <div className="flex items-center justify-between text-zinc-400">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                  Faculty Members
                </span>
                <div className="w-8 h-8 rounded-xl bg-rose-50 text-[#7C1D26] flex items-center justify-center">
                  <Users className="w-4 h-4" />
                </div>
              </div>
              <p className="text-3xl font-black text-zinc-950 mt-3">{facultyCount}</p>
              <p className="text-xs text-zinc-500 mt-1">
                Across {systemConfig.departments.length} departments
              </p>
            </div>

            <div className="p-5 rounded-3xl bg-white border border-zinc-200/80 shadow-xs">
              <div className="flex items-center justify-between text-zinc-400">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                  Registered Students
                </span>
                <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <GraduationCap className="w-4 h-4" />
                </div>
              </div>
              <p className="text-3xl font-black text-zinc-950 mt-3">{studentCount}</p>
              <p className="text-xs text-zinc-500 mt-1">Verified university numbers</p>
            </div>

            <div className="p-5 rounded-3xl bg-white border border-zinc-200/80 shadow-xs">
              <div className="flex items-center justify-between text-zinc-400">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                  {selectedTermFilter === "all" ? "Total Classes" : "Term Classes"}
                </span>
                <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <BookOpen className="w-4 h-4" />
                </div>
              </div>
              <p className="text-3xl font-black text-zinc-950 mt-3">{termFilteredClasses.length}</p>
              <p className="text-xs text-zinc-500 mt-1">
                {selectedTermFilter === "all" ? `Across all terms (Active: ${systemConfig.activeTerm})` : selectedTermFilter}
              </p>
            </div>

            <div className="p-5 rounded-3xl bg-white border border-zinc-200/80 shadow-xs">
              <div className="flex items-center justify-between text-zinc-400">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                  Attendance Policy
                </span>
                <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                  <Lock className="w-4 h-4" />
                </div>
              </div>
              <p className="text-2xl font-black text-zinc-950 mt-3">
                {systemConfig.lateToAbsentRatio} L = 1 A
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                FDA Limit: Max {systemConfig.maxAbsenceThreshold} Absences
              </p>
            </div>
          </div>

          {/* Quick Actions & Governance Overview */}
          <div
            className="stagger-block grid grid-cols-1 md:grid-cols-2 gap-6"
            style={{ "--i": 3 } as React.CSSProperties}
          >
            <div className="p-6 rounded-3xl bg-white border border-zinc-200/80 shadow-xs space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#7C1D26]/10 text-[#7C1D26] flex items-center justify-center">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-zinc-900 text-base">
                    Faculty Account Provisioning
                  </h3>
                  <p className="text-xs text-zinc-400">Exclusive admin workflow</p>
                </div>
              </div>
              <p className="text-xs text-zinc-600 leading-relaxed">
                Faculty accounts cannot self-register. Provision instructors with temporary credentials and assigned academic departments.
              </p>
              <div className="pt-2 flex items-center gap-3">
                <button
                  onClick={() => {
                    if (!isOnline) {
                      showOnlineOnlyAlert("Provisioning a new instructor");
                      return;
                    }
                    setIsProvisionModalOpen(true);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-[#7C1D26] hover:bg-[#5E141B] text-white text-xs font-bold transition cursor-pointer whitespace-nowrap"
                >
                  Provision New Instructor
                </button>
              </div>
            </div>

            <div className="p-6 rounded-3xl bg-white border border-zinc-200/80 shadow-xs space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-zinc-100 text-zinc-800 flex items-center justify-center">
                  <Settings className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-zinc-900 text-base">
                    Institutional Policies & Term
                  </h3>
                  <p className="text-xs text-zinc-400">Semester calendar & FDA ratios</p>
                </div>
              </div>
              <p className="text-xs text-zinc-600 leading-relaxed">
                Configure the active academic semester, mini-terms, departmental structures, and failure due to absences (FDA) thresholds.
              </p>
              <div className="pt-2 flex items-center gap-3">
                <button
                  onClick={() => setIsTermConfigModalOpen(true)}
                  className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-bold transition cursor-pointer whitespace-nowrap"
                >
                  Configure Term &amp; Rules
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: USER DIRECTORY & MANAGEMENT */}
      {activeTab === "users" && (
        <div className="space-y-6">
          {/* Controls Bar */}
          <div
            className="stagger-block flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 bg-white p-4 rounded-3xl border border-zinc-200/80 shadow-xs"
            style={{ "--i": 2 } as React.CSSProperties}
          >
            {/* Search */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearchQuery}
                onChange={(e) => setUserSearchQuery(e.target.value)}
                placeholder="Search user by name, email, student ID, department..."
                className="w-full pl-10 pr-4 py-2 rounded-xl border border-zinc-200 text-xs text-zinc-900 bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26]"
              />
            </div>

            {/* Role Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {(["all", "instructor", "student", "admin"] as const).map((role) => (
                <button
                  key={role}
                  onClick={() => setUserRoleFilter(role)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer capitalize ${
                    userRoleFilter === role
                      ? "bg-zinc-900 text-white"
                      : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
                  }`}
                >
                  {role === "all" ? "All Roles" : `${role}s`}
                </button>
              ))}
            </div>
          </div>

          {/* Users Table */}
          {isLoading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-zinc-400">
              <div className="w-6 h-6 rounded-full border-2 border-zinc-300 border-t-[#7C1D26] animate-spin" />
              <p className="text-xs font-semibold">Loading institutional accounts…</p>
            </div>
          ) : users.length === 0 ? (
            <EmptyState
              icon={<Users className="w-6 h-6" />}
              title="No user accounts yet"
              description="Faculty and student accounts will appear here once instructors are provisioned and students register with a verified university email."
            />
          ) : (
          <div
            className="stagger-block bg-white rounded-3xl border border-zinc-200/80 shadow-xs overflow-hidden"
            style={{ "--i": 3 } as React.CSSProperties}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50/60 text-zinc-500 font-bold uppercase tracking-wider text-[10px]">
                    <th className="py-3.5 px-4">User</th>
                    <th className="py-3.5 px-4">Roles</th>
                    <th className="py-3.5 px-4">Academic Dept / ID</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 text-zinc-700">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-zinc-400">
                        No user accounts match your search or filter criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((user) => (
                      <tr key={user.id} className="hover:bg-zinc-50/60 transition">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-zinc-100 border border-zinc-200 flex items-center justify-center font-bold text-xs text-zinc-700 overflow-hidden shrink-0">
                              {user.avatarUrl ? (
                                <img
                                  src={user.avatarUrl}
                                  alt={user.firstName}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                `${user.firstName?.[0] ?? ""}${user.lastName?.[0] ?? ""}` || "?"
                              )}
                            </div>
                            <div>
                              <p className="font-bold text-zinc-950">
                                {user.firstName} {user.middleName || ""} {user.lastName}
                              </p>
                              <p className="text-[11px] text-zinc-400 font-mono">
                                {user.email}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <div className="flex flex-wrap gap-1">
                            {user.roles.map((r) => (
                              <span
                                key={r}
                                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold uppercase tracking-wider ${
                                  r === "admin"
                                    ? "bg-amber-100 text-amber-800"
                                    : r === "instructor"
                                    ? "bg-rose-100 text-[#7C1D26]"
                                    : "bg-emerald-100 text-emerald-800"
                                }`}
                              >
                                {r}
                              </span>
                            ))}
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <p className="font-medium text-zinc-900">
                            <DepartmentLabel
                              department={user.department}
                              fallback="General Administration"
                            />
                          </p>
                          {user.studentNumber && (
                            <p className="text-[10px] text-zinc-400 font-mono">
                              ID: {user.studentNumber}
                            </p>
                          )}
                        </td>

                        <td className="py-3 px-4">
                          {user.isSuspended ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 text-[10px] font-bold">
                              <Ban className="w-3 h-3" />
                              Suspended
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                              <Check className="w-3 h-3" />
                              Active
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-4 text-right">
                          {user.roles.includes("admin") || user.id === currentUser?.id ? (
                            <span
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-zinc-100 text-zinc-400 text-[11px] font-semibold cursor-not-allowed select-none"
                              title={
                                user.id === currentUser?.id
                                  ? "Administrators cannot suspend their own account."
                                  : "Administrator accounts are protected and cannot be suspended."
                              }
                            >
                              <Lock className="w-3 h-3 text-zinc-400" />
                              Protected
                            </span>
                          ) : (
                            <button
                              onClick={() => handleToggleSuspension(user)}
                              className={`px-3 py-1 rounded-xl text-[11px] font-semibold transition cursor-pointer ${
                                user.isSuspended
                                  ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200"
                                  : "bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200"
                              }`}
                            >
                              {user.isSuspended ? "Reactivate" : "Suspend"}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
          )}
        </div>
      )}

      {/* TAB 3: INSTITUTIONAL CLASS OVERSIGHT */}
      {activeTab === "classes" && (
        <div className="space-y-6">
          {/* Read-Only Notice */}
          <div
            className="stagger-block p-4 rounded-2xl bg-zinc-100 border border-zinc-200 text-zinc-700 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3"
            style={{ "--i": 2 } as React.CSSProperties}
          >
            <div className="flex items-start sm:items-center gap-2.5 min-w-0">
              <Info className="w-4 h-4 text-zinc-500 shrink-0 mt-0.5 sm:mt-0" />
              <span className="min-w-0 break-words">
                <strong>Read-Only Oversight:</strong> You have high-level visibility across all active class enrollments and course assignments. Individual gradebooks and attendance sheets are locked to assigned instructors.
              </span>
            </div>
            <span className="text-[11px] text-zinc-500 font-mono font-semibold whitespace-nowrap self-start sm:self-auto shrink-0">
              Active Term: {systemConfig.activeTerm}
            </span>
          </div>

          {/* Term Filter Bar & Search */}
          <div
            className="stagger-block flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-3xl bg-white border border-zinc-200/80 shadow-xs"
            style={{ "--i": 3 } as React.CSSProperties}
          >
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#7C1D26]" />
              <span className="text-xs font-bold text-zinc-900">Term Filter:</span>
              <select
                value={selectedTermFilter}
                onChange={(e) => setSelectedTermFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-zinc-200 bg-zinc-50 text-xs font-semibold text-zinc-800 focus:outline-none focus:ring-2 focus:ring-[#7C1D26] cursor-pointer"
              >
                <option value="all">All Academic Terms ({classes.length} classes)</option>
                {availableTerms.map((t) => (
                  <option key={t} value={t}>
                    {t} {t === systemConfig.activeTerm ? "(Active Term)" : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="text-[11px] text-zinc-500 font-medium">
              Showing {filteredClasses.length} of {termFilteredClasses.length} classes
            </div>
          </div>

          {/* Class Search Bar */}
          <div
            className="stagger-block relative"
            style={{ "--i": 3 } as React.CSSProperties}
          >
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={classSearchQuery}
              onChange={(e) => setClassSearchQuery(e.target.value)}
              placeholder="Search classes by code, title, section, or faculty..."
              className="w-full pl-10 pr-4 py-2.5 rounded-2xl border border-zinc-200 text-xs text-zinc-900 bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26] shadow-xs"
            />
          </div>

          {/* Classes Table */}
          {isLoading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-zinc-400">
              <div className="w-6 h-6 rounded-full border-2 border-zinc-300 border-t-[#7C1D26] animate-spin" />
              <p className="text-xs font-semibold">Loading class records…</p>
            </div>
          ) : classes.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="w-6 h-6" />}
              title="No classes created yet"
              description="Once instructors create their first course, enrollments and scheduled sessions will appear here for institutional oversight."
            />
          ) : (
          <div
            className="stagger-block bg-white rounded-3xl border border-zinc-200/80 shadow-xs overflow-hidden"
            style={{ "--i": 4 } as React.CSSProperties}
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50/60 text-zinc-500 font-bold uppercase tracking-wider text-[10px]">
                    <th className="py-3.5 px-4">Course</th>
                    <th className="py-3.5 px-4">Academic Term</th>
                    <th className="py-3.5 px-4">Faculty Assigned</th>
                    <th className="py-3.5 px-4">Department</th>
                    <th className="py-3.5 px-4">Schedule & Venue</th>
                    <th className="py-3.5 px-4">Enrollment</th>
                    <th className="py-3.5 px-4 text-right">Join Code</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 text-zinc-700">
                  {filteredClasses.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-zinc-400">
                        No university classes match your search query.
                      </td>
                    </tr>
                  ) : (
                    filteredClasses.map((cls) => (
                      <tr key={cls.id} className="hover:bg-zinc-50/60 transition">
                        <td className="py-3 px-4">
                          <p className="font-bold text-zinc-950">
                            {cls.courseCode}{" "}
                            <span className="text-zinc-500 font-normal">({cls.section})</span>
                          </p>
                          <p className="text-[11px] text-zinc-500">{cls.courseTitle}</p>
                        </td>

                        <td className="py-3 px-4">
                          <span
                            className={`inline-block px-2.5 py-1 rounded-xl text-[11px] font-semibold border ${
                              cls.term === systemConfig.activeTerm
                                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                : "bg-zinc-100 text-zinc-700 border-zinc-200"
                            }`}
                          >
                            {cls.term}
                          </span>
                        </td>

                        <td className="py-3 px-4">
                          <p className="font-semibold text-zinc-900">{cls.instructorName}</p>
                          <p className="text-[10px] text-zinc-400 font-mono">
                            {cls.instructorEmail}
                          </p>
                        </td>

                        <td className="py-3 px-4">
                          <span className="text-zinc-600">
                            <DepartmentLabel department={cls.department} />
                          </span>
                        </td>

                        <td className="py-3 px-4">
                          <p className="font-medium text-zinc-900">{cls.schedule}</p>
                          <p className="text-[10px] text-zinc-400">{cls.room}</p>
                        </td>

                        <td className="py-3 px-4">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-bold">
                            <Users className="w-3 h-3" />
                            {cls.enrolledCount} Students
                          </span>
                        </td>

                        <td className="py-3 px-4 text-right">
                          <span className="font-mono font-bold text-xs px-2 py-1 rounded-lg bg-zinc-100 text-zinc-800 border border-zinc-200">
                            {cls.joinCode}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
          )}
        </div>
      )}

      {/* TAB 4: INSTITUTIONAL POLICY & TERM SETTINGS */}
      {activeTab === "policies" && (
        <div className="space-y-6">
          <div
            className="stagger-block flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            style={{ "--i": 2 } as React.CSSProperties}
          >
            <div>
              <h3 className="text-base font-bold text-zinc-950">
                Institutional Policy Governance
              </h3>
              <p className="text-xs text-zinc-400">
                Standardized academic term calendar and attendance cut-limit parameters
              </p>
            </div>
            <button
              onClick={() => setIsTermConfigModalOpen(true)}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#7C1D26] hover:bg-[#5E141B] text-white text-xs font-bold transition shadow-xs cursor-pointer self-start sm:self-auto whitespace-nowrap"
            >
              <Settings className="w-3.5 h-3.5" />
              Configure Settings
            </button>
          </div>

          <div
            className="stagger-block grid grid-cols-1 lg:grid-cols-3 gap-6"
            style={{ "--i": 3 } as React.CSSProperties}
          >
            {/* 1. Term & Calendar Card */}
            <div className="p-6 rounded-3xl bg-white border border-zinc-200/80 shadow-xs space-y-4 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-rose-50 text-[#7C1D26] flex items-center justify-center">
                      <Calendar className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-bold text-zinc-950 text-sm">Academic Terms</h4>
                      <p className="text-[11px] text-zinc-400">Institutional calendar cycle</p>
                    </div>
                  </div>
                  <button
                    onClick={() => setIsTermConfigModalOpen(true)}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-[#7C1D26] hover:bg-zinc-100 transition cursor-pointer"
                    title="Configure Terms"
                  >
                    <Settings className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-4 rounded-2xl bg-zinc-50 border border-zinc-200/80 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-zinc-500 font-medium">Active Academic Term:</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                      <Check className="w-3 h-3" />
                      Active
                    </span>
                  </div>
                  <p className="font-bold text-zinc-950 text-sm">{systemConfig.activeTerm}</p>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[11px] text-zinc-400 font-semibold uppercase tracking-wider block">
                    Configured Terms ({systemConfig.academicTerms?.length || 1}):
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {(systemConfig.academicTerms && systemConfig.academicTerms.length > 0
                      ? systemConfig.academicTerms
                      : [systemConfig.activeTerm]
                    ).map((t) => {
                      const isActive =
                        t.trim().toLowerCase() === systemConfig.activeTerm.trim().toLowerCase();
                      return (
                        <span
                          key={t}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold border transition ${
                            isActive
                              ? "bg-[#7C1D26]/10 text-[#7C1D26] border-[#7C1D26]/30 font-bold"
                              : "bg-zinc-50 text-zinc-700 border-zinc-200"
                          }`}
                        >
                          {isActive && <Check className="w-3 h-3 text-[#7C1D26]" />}
                          {t}
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* 2. Term Sub-Cycles (Mini-terms) Card */}
            <div className="p-6 rounded-3xl bg-white border border-zinc-200/80 shadow-xs space-y-4 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-sky-50 text-sky-700 flex items-center justify-center">
                      <BookOpen className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-bold text-zinc-950 text-sm">Term Sub-Cycles</h4>
                      <p className="text-[11px] text-zinc-400">Grading periods &amp; intervals</p>
                    </div>
                  </div>
                  <button
                    onClick={() => setIsTermConfigModalOpen(true)}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-sky-700 hover:bg-zinc-100 transition cursor-pointer"
                    title="Configure Sub-Cycles"
                  >
                    <Settings className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-4 rounded-2xl bg-zinc-50 border border-zinc-200/80 space-y-1.5">
                  <span className="text-xs text-zinc-500 font-medium">Active Sub-Cycles:</span>
                  <p className="font-bold text-zinc-950 text-sm">
                    {systemConfig.miniTerm || "Prelim, Midterm, Semi-Final, Final"}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[11px] text-zinc-400 font-semibold uppercase tracking-wider block">
                    Grading Period Sequence:
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {parseMiniTermCycles(
                      systemConfig.miniTerm || "Prelim, Midterm, Semi-Final, Final"
                    ).map((cycle, i) => (
                      <span
                        key={cycle + i}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold bg-sky-50 text-sky-800 border border-sky-200"
                      >
                        <span className="text-sky-400 font-normal">{i + 1}.</span>
                        {cycle}
                      </span>
                    ))}
                  </div>
                  <p className="text-[11px] text-zinc-400 pt-1 leading-relaxed">
                    Faculty gradebooks and Rapid Grading utilize these periods for assessment classification.
                  </p>
                </div>
              </div>
            </div>

            {/* 3. Attendance & FDA Policy Card */}
            <div className="p-6 rounded-3xl bg-white border border-zinc-200/80 shadow-xs space-y-4 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center">
                      <Clock className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-bold text-zinc-950 text-sm">Attendance &amp; FDA Rules</h4>
                      <p className="text-[11px] text-zinc-400">University standard cut-limits</p>
                    </div>
                  </div>
                  <button
                    onClick={() => setIsTermConfigModalOpen(true)}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-amber-700 hover:bg-zinc-100 transition cursor-pointer"
                    title="Configure Rules"
                  >
                    <Settings className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="p-3 rounded-2xl bg-zinc-50 border border-zinc-200/80 space-y-1">
                    <span className="text-[11px] text-zinc-500 font-medium block">Late-to-Absent:</span>
                    <span className="font-bold text-zinc-900 text-xs block">
                      {systemConfig.lateToAbsentRatio} Lates = 1 Absent
                    </span>
                    <span className="text-[10px] text-zinc-400 block leading-tight">
                      Standard cut-limit ratio
                    </span>
                  </div>
                  <div className="p-3 rounded-2xl bg-zinc-50 border border-zinc-200/80 space-y-1">
                    <span className="text-[11px] text-zinc-500 font-medium block">FDA Threshold:</span>
                    <span className="font-bold text-rose-700 text-xs block">
                      Max {systemConfig.maxAbsenceThreshold} Absences
                    </span>
                    <span className="text-[10px] text-zinc-400 block leading-tight">
                      Failure Due to Absences
                    </span>
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-200/70 text-[11px] text-amber-900 flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    <strong>Excuse Policy:</strong> Official medical and approved excuses do not count toward FDA cut-limits.
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Department Catalog */}
          <div
            className="stagger-block p-6 rounded-3xl bg-white border border-zinc-200/80 shadow-xs space-y-4"
            style={{ "--i": 4 } as React.CSSProperties}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Building2 className="w-4 h-4 text-[#7C1D26]" />
                <h4 className="font-bold text-sm text-zinc-950">
                  Registered University Departments ({systemConfig.departments.length})
                </h4>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!isOnline) {
                    showOnlineOnlyAlert("Adding an academic department");
                    return;
                  }
                  setDeptModalMode({ type: "add" });
                  setIsDeptModalOpen(true);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold transition cursor-pointer self-start sm:self-auto"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Department
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {systemConfig.departments.length === 0 ? (
                <p className="text-xs text-zinc-400 col-span-full">
                  No departments configured yet. Use “Add Department” to define the
                  university’s academic departments.
                </p>
              ) : (
                systemConfig.departments.map((dept) => {
                  const { name, code } = parseDepartment(dept);
                  const assignedCount = countUsersInDepartment(users, dept);
                  return (
                    <div
                      key={dept}
                      className="p-3.5 rounded-2xl bg-zinc-50 border border-zinc-200/80 hover:border-zinc-300 transition flex items-center justify-between gap-3 shadow-2xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="font-bold text-xs text-zinc-900 truncate" title={name}>
                            {name}
                          </p>
                          <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-zinc-200/80 text-zinc-700 font-mono font-bold shrink-0">
                            {code}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400 mt-1 flex items-center gap-1">
                          <Users className="w-3 h-3 text-zinc-400 shrink-0" />
                          <span>
                            {assignedCount} {assignedCount === 1 ? "account" : "accounts"} assigned
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            if (!isOnline) {
                              showOnlineOnlyAlert("Renaming an academic department");
                              return;
                            }
                            setDeptModalMode({ type: "edit", department: dept });
                            setIsDeptModalOpen(true);
                          }}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-[#7C1D26] hover:bg-white border border-transparent hover:border-zinc-200 transition cursor-pointer"
                          title="Edit Department"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (!isOnline) {
                              showOnlineOnlyAlert("Deleting an academic department");
                              return;
                            }
                            setDeptModalMode({
                              type: "delete",
                              department: dept,
                              userCount: assignedCount,
                            });
                            setIsDeptModalOpen(true);
                          }}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-white border border-transparent hover:border-zinc-200 transition cursor-pointer"
                          title="Delete Department"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <AdminProvisionModal
        isOpen={isProvisionModalOpen}
        onClose={() => setIsProvisionModalOpen(false)}
        existingUsers={users}
        departments={systemConfig.departments}
        onInstructorProvisioned={handleInstructorProvisioned}
      />

      {isTermConfigModalOpen && (
        <AdminTermConfigModal
          isOpen={isTermConfigModalOpen}
          onClose={() => setIsTermConfigModalOpen(false)}
          initialConfig={systemConfig}
          onSaveConfig={handleSaveConfig}
          existingUsers={users}
        />
      )}

      <AdminDepartmentModal
        isOpen={isDeptModalOpen}
        onClose={() => {
          setIsDeptModalOpen(false);
          setDeptModalMode(null);
        }}
        mode={deptModalMode}
        departments={systemConfig.departments}
        existingUsers={users}
        onAdd={handleAddDepartmentDirect}
        onEdit={handleEditDepartmentDirect}
        onDelete={handleDeleteDepartmentDirect}
      />
    </div>
  );
}
