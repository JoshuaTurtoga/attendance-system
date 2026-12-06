"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/features/auth/auth-context";
import { useOffline } from "@/features/offline/offline-context";
import {
  ensureFreshSupabaseSession,
  verifyActiveSessionOnEmptyRead,
} from "@/lib/supabase/session-guard";
import {
  loadOfflineSnapshot,
  saveOfflineSnapshot,
} from "@/lib/offline/offline-db";
import type {
  RosterStudent,
  JoinRequest,
  ClassSession,
  AttendanceRecord,
  GradeItem,
  StudentGrade,
  UserProfile,
} from "@/types";
import type { ClassPolicyConfig } from "@/lib/data/classes";
import {
  sortRosterAlphabetically,
  parseClipboardRosterData,
  parseStudentName,
  SequencedStudent,
} from "@/lib/roster/roster-engine";
import { evaluateDropEligibility, type DropEligibilityInfo } from "@/lib/roster/drop-engine";
import {
  filterAndSortStudents,
  type StudentFilterOption,
  type StudentSortOption,
} from "@/lib/roster/list-filter-engine";
import { StudentListControls } from "./shared/student-list-controls";
import { formatDepartment } from "@/lib/auth/auth-engine";
import { JoinRequestQueue } from "./join-request-queue";
import { StudentRecordInspectorModal } from "./student-record-inspector-modal";
import {
  deleteRosterStudent,
  importRosterStudents,
  listRoster,
  dropRosterStudent,
  restoreDroppedStudent,
  sendDropWarningNotification,
  linkAccountToRosterStudent,
} from "@/lib/data/roster";
import { listProfilesByIds } from "@/lib/data/profiles";
import { EmptyState } from "./empty-state";
import {
  Users,
  Plus,
  Save,
  Trash2,
  Check,
  FileSpreadsheet,
  AlertCircle,
  AlertTriangle,
  X,
  Sparkles,
  UserMinus,
  RotateCcw,
  ClipboardList,
  Link2,
  CreditCard,
  BellRing,
  RefreshCw,
} from "lucide-react";

interface ClassRosterTableProps {
  classId: string;
  courseCode?: string;
  courseTitle?: string;
  sharedStudents: RosterStudent[];
  onStudentsChange: (students: RosterStudent[]) => void;
  sharedRequests: JoinRequest[];
  onRequestsChange: (requests: JoinRequest[]) => void;
  sessions?: ClassSession[];
  attendanceRecords?: AttendanceRecord[];
  onAttendanceChange?: (records: AttendanceRecord[]) => void;
  gradeItems?: GradeItem[];
  studentGrades?: StudentGrade[];
  onGradesChange?: (grades: StudentGrade[]) => void;
  classPolicy?: ClassPolicyConfig;
  isRestricted?: boolean;
}

type RosterSubTab = "table" | "queue";

export function ClassRosterTable({
  classId,
  courseCode = "Class",
  courseTitle = "",
  sharedStudents,
  onStudentsChange,
  sharedRequests,
  onRequestsChange,
  sessions = [],
  attendanceRecords = [],
  onAttendanceChange,
  gradeItems = [],
  studentGrades = [],
  onGradesChange,
  classPolicy = { lateToAbsentRatio: 3, maxAbsenceThreshold: 4, fdaEnabled: true },
  isRestricted = false,
}: ClassRosterTableProps) {
  const { supabase, currentUser } = useAuth();
  const { isOnline, showOnlineOnlyAlert } = useOffline();
  const isSuspended = isRestricted || Boolean(currentUser?.isSuspended);
  const [activeSubTab, setActiveSubTab] = useState<RosterSubTab>("table");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<StudentSortOption>("name-asc");
  const [filterBy, setFilterBy] = useState<StudentFilterOption>("all");
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  // Profiles for linked accounts & UB ID preview
  const [profilesMap, setProfilesMap] = useState<Record<string, UserProfile>>({});

  // Drop & Drop-eligibility modal state
  const [dropTarget, setDropTarget] = useState<{
    student: RosterStudent;
    eligibility?: DropEligibilityInfo;
  } | null>(null);
  const [dropReason, setDropReason] = useState("");
  const [dropWarningSentMsg, setDropWarningSentMsg] = useState<string | null>(null);

  // Per-student inspector modal
  const [inspectedStudent, setInspectedStudent] = useState<RosterStudent | null>(null);

  // Quick account linking modal from Roster
  const [linkingRosterStudent, setLinkingRosterStudent] = useState<RosterStudent | null>(null);
  const [selectedAccountUserId, setSelectedAccountUserId] = useState("");

  // Bulk paste modal state
  const [isPasteModalOpen, setIsPasteModalOpen] = useState(false);
  const [pasteRawText, setPasteRawText] = useState("");
  const [pastePreview, setPastePreview] = useState<RosterStudent[]>([]);
  const [pasteError, setPasteError] = useState("");

  // New inline row draft
  const [isAddingInline, setIsAddingInline] = useState(false);
  const [draftStudentNumber, setDraftStudentNumber] = useState("");
  const [draftFullName, setDraftFullName] = useState("");
  const [draftProgram, setDraftProgram] = useState("BSCS");
  const [draftLevel, setDraftLevel] = useState("3rd Year");

  const pendingCount = sharedRequests.filter((r) => r.status === "pending").length;

  const knownUserIds = useMemo(() => {
    const ids = new Set<string>();
    for (const s of sharedStudents) {
      if (s.userId) ids.add(s.userId);
    }
    for (const r of sharedRequests) {
      if (r.requesterId && r.status === "approved") ids.add(r.requesterId);
    }
    return Array.from(ids);
  }, [sharedStudents, sharedRequests]);

  useEffect(() => {
    if (!supabase || knownUserIds.length === 0) return;
    let cancelled = false;
    const profilesCacheKey = `class_profiles_${classId}`;
    void (async () => {
      if (currentUser) {
        const snap = await loadOfflineSnapshot<Record<string, UserProfile>>(
          currentUser.id,
          profilesCacheKey
        );
        if (!cancelled && snap) {
          setProfilesMap(snap.data);
        }
      }
      if (!isOnline) return;
      try {
        const map = await listProfilesByIds(supabase, knownUserIds);
        if (!cancelled && Object.keys(map).length > 0) {
          setProfilesMap(map);
          if (currentUser) {
            void saveOfflineSnapshot(currentUser.id, profilesCacheKey, map);
          }
        }
      } catch {
        // Keep cached profiles snapshot if network fails
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, knownUserIds, classId, currentUser, isOnline]);

  const unlinkedApprovedAccounts = useMemo(() => {
    const linkedIds = new Set(sharedStudents.map((s) => s.userId).filter(Boolean));
    const list: { userId: string; label: string; avatarUrl?: string }[] = [];
    const seen = new Set<string>();
    for (const r of sharedRequests) {
      if (r.status !== "approved" || !r.requesterId || linkedIds.has(r.requesterId) || seen.has(r.requesterId)) {
        continue;
      }
      seen.add(r.requesterId);
      const prof = profilesMap[r.requesterId];
      const name = prof ? `${prof.lastName}, ${prof.firstName}` : r.studentName;
      list.push({
        userId: r.requesterId,
        label: `${name} (${prof?.studentNumber || r.studentNumber})`,
        avatarUrl: prof?.avatarUrl || r.photoIdUrl || undefined,
      });
    }
    return list;
  }, [sharedRequests, sharedStudents, profilesMap]);

  const dropEligibility = useMemo(
    () =>
      evaluateDropEligibility({
        roster: sharedStudents,
        attendanceRecords,
        sessions,
        maxAbsenceThreshold: classPolicy.maxAbsenceThreshold,
        lateToAbsentRatio: classPolicy.lateToAbsentRatio,
        consecutiveAbsenceLimit: 3,
      }),
    [sharedStudents, attendanceRecords, sessions, classPolicy]
  );

  const handleConfirmDrop = async () => {
    if (!isOnline) {
      showOnlineOnlyAlert("Dropping a student");
      return;
    }
    if (!supabase || !dropTarget || !dropReason.trim() || isProcessing || isSuspended) return;
    setIsProcessing(true);
    try {
      await dropRosterStudent(supabase, {
        studentId: dropTarget.student.id,
        classId,
        reason: dropReason.trim(),
        courseCode,
        courseTitle,
        userId: dropTarget.student.userId,
      });
      await refreshRoster();
      setDropTarget(null);
      setDropReason("");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to drop student.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSendDropWarning = async () => {
    if (!isOnline) {
      showOnlineOnlyAlert("Sending drop warning notifications");
      return;
    }
    if (!supabase || !dropTarget?.student.userId || !dropTarget.eligibility || isProcessing || isSuspended) return;
    setIsProcessing(true);
    try {
      await sendDropWarningNotification(supabase, {
        classId,
        userId: dropTarget.student.userId,
        courseCode,
        courseTitle,
        reason: `Reason: ${dropTarget.eligibility.reasons.join(" and ")}.`,
      });
      setDropWarningSentMsg(`Warning notification sent to ${dropTarget.student.firstName} ${dropTarget.student.lastName}.`);
      setTimeout(() => setDropWarningSentMsg(null), 4000);
      setDropTarget(null);
      setDropReason("");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to send warning notification.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRestoreDropped = async (student: RosterStudent) => {
    if (!isOnline) {
      showOnlineOnlyAlert("Restoring a dropped student");
      return;
    }
    if (!supabase || isProcessing || isSuspended) return;
    if (!confirm(`Restore ${student.lastName}, ${student.firstName} back to active status?`)) return;
    setIsProcessing(true);
    try {
      await restoreDroppedStudent(supabase, student.id, classId);
      await refreshRoster();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to restore student.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleConfirmQuickLink = async () => {
    if (!isOnline) {
      showOnlineOnlyAlert("Linking a student account");
      return;
    }
    if (!supabase || !linkingRosterStudent || !selectedAccountUserId || isProcessing || isSuspended) return;
    setIsProcessing(true);
    try {
      const account = unlinkedApprovedAccounts.find((a) => a.userId === selectedAccountUserId);
      await linkAccountToRosterStudent(supabase, {
        rosterStudentId: linkingRosterStudent.id,
        classId,
        userId: selectedAccountUserId,
        avatarUrl: account?.avatarUrl,
      });
      await refreshRoster();
      setLinkingRosterStudent(null);
      setSelectedAccountUserId("");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to link account.");
    } finally {
      setIsProcessing(false);
    }
  };

  const refreshRoster = async () => {
    if (!supabase) return;
    try {
      const hasSession = await ensureFreshSupabaseSession(supabase);
      if (!hasSession) return;
      let data = await listRoster(supabase, classId);
      if (data.length === 0) {
        const verification = await verifyActiveSessionOnEmptyRead(supabase);
        if (verification === "retry") {
          data = await listRoster(supabase, classId);
        } else if (verification === "invalid") {
          return;
        }
      }
      onStudentsChange(data);
    } catch (err) {
      console.error("Failed to refresh roster", err);
    }
  };

  // Alphabetically sorted roster with sequence numbers, then sorted/filtered
  const sequencedRoster: SequencedStudent[] = sortRosterAlphabetically(sharedStudents);
  const filteredRoster = filterAndSortStudents(sequencedRoster, {
    searchQuery,
    sortBy,
    filterBy,
  });

  const handleSaveAll = () => {
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2500);
  };

  const handleDeleteStudent = async (id: string) => {
    if (!isOnline) {
      showOnlineOnlyAlert("Removing a student from the roster");
      return;
    }
    if (!supabase || isProcessing || isSuspended) return;
    if (!confirm("Are you sure you want to remove this student from the roster?")) return;

    setIsProcessing(true);
    try {
      await deleteRosterStudent(supabase, id);
      await refreshRoster();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to delete student");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleAddInlineSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      showOnlineOnlyAlert("Adding a student to the roster");
      return;
    }
    if (!draftStudentNumber.trim() || !draftFullName.trim() || !supabase || isProcessing || isSuspended) return;

    setIsProcessing(true);
    try {
      const { lastName, firstName, middleInitial } = parseStudentName(draftFullName);
      await importRosterStudents(supabase, classId, [
        {
          studentNumber: draftStudentNumber.trim(),
          lastName,
          firstName,
          middleInitial: middleInitial || undefined,
          program: draftProgram.trim(),
          academicLevel: draftLevel.trim(),
        },
      ]);
      await refreshRoster();
      setDraftStudentNumber("");
      setDraftFullName("");
      setIsAddingInline(false);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to add student");
    } finally {
      setIsProcessing(false);
    }
  };

  const handlePreviewPaste = (text: string) => {
    setPasteRawText(text);
    setPasteError("");
    const parsed = parseClipboardRosterData(text, classId);
    if (parsed.length === 0) {
      setPasteError("No valid rows detected. Ensure columns are separated by tabs.");
      setPastePreview([]);
    } else {
      setPastePreview(parsed);
    }
  };

  const handleConfirmPaste = async () => {
    if (!isOnline) {
      showOnlineOnlyAlert("Importing students into the roster");
      return;
    }
    if (pastePreview.length > 0 && supabase && !isProcessing && !isSuspended) {
      setIsProcessing(true);
      try {
        await importRosterStudents(
          supabase,
          classId,
          pastePreview.map((s) => ({
            studentNumber: s.studentNumber,
            lastName: s.lastName,
            firstName: s.firstName,
            middleInitial: s.middleInitial,
            program: s.program,
            academicLevel: s.academicLevel,
          }))
        );
        await refreshRoster();
        setIsPasteModalOpen(false);
        setPasteRawText("");
        setPastePreview([]);
      } catch (err) {
        alert(err instanceof Error ? err.message : "Failed to import students");
      } finally {
        setIsProcessing(false);
      }
    }
  };

  return (
    <div className="space-y-5 animate-in fade-in duration-200">
      {/* Sub-Tab Navigation: Roster vs Join Queue */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200/80 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setActiveSubTab("table")}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
              activeSubTab === "table"
                ? "bg-[#7C1D26] text-white shadow-sm"
                : "text-zinc-600 hover:bg-zinc-100"
            }`}
          >
            <Users className="w-4 h-4 shrink-0" />
            <span>Master Class List ({sharedStudents.length})</span>
          </button>

          <button
            onClick={() => setActiveSubTab("queue")}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
              activeSubTab === "queue"
                ? "bg-[#7C1D26] text-white shadow-sm"
                : "text-zinc-600 hover:bg-zinc-100"
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>Join Request Queue</span>
            {pendingCount > 0 && (
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                  activeSubTab === "queue"
                    ? "bg-white text-[#7C1D26]"
                    : "bg-rose-100 text-rose-700"
                }`}
              >
                {pendingCount}
              </span>
            )}
          </button>
        </div>

        {activeSubTab === "table" && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (!isSuspended) setIsPasteModalOpen(true);
              }}
              disabled={isSuspended}
              title={isSuspended ? "Roster modifications disabled while suspended." : undefined}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-200 bg-white text-xs font-semibold text-zinc-700 shadow-xs transition whitespace-nowrap ${
                isSuspended ? "opacity-40 cursor-not-allowed" : "hover:bg-zinc-50 cursor-pointer"
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#7C1D26] shrink-0" />
              <span>Paste from Sheets</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (!isSuspended) setIsAddingInline(true);
              }}
              disabled={isSuspended}
              title={isSuspended ? "Roster modifications disabled while suspended." : undefined}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-200 bg-white text-xs font-semibold text-zinc-700 shadow-xs transition whitespace-nowrap ${
                isSuspended ? "opacity-40 cursor-not-allowed" : "hover:bg-zinc-50 cursor-pointer"
              }`}
            >
              <Plus className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
              <span>Add Row</span>
            </button>

            <button
              type="button"
              onClick={handleSaveAll}
              disabled={isSuspended}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#7C1D26] text-white text-xs font-semibold shadow-sm transition whitespace-nowrap ${
                isSuspended ? "opacity-40 cursor-not-allowed" : "hover:bg-[#5E141B] cursor-pointer"
              }`}
            >
              {savedSuccess ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-300" />
                  <span>Saved</span>
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  <span>Save All</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {/* Render Join Request Queue */}
      {activeSubTab === "queue" && (
        <JoinRequestQueue
          classId={classId}
          requests={sharedRequests}
          roster={sharedStudents}
          onRosterUpdated={onStudentsChange}
          onRequestStatusUpdated={onRequestsChange}
          isRestricted={isSuspended}
        />
      )}

      {/* Render Master 5-Column Roster Table */}
      {activeSubTab === "table" && (
        <div className="space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
            <StudentListControls
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              sortBy={sortBy}
              onSortChange={setSortBy}
              filterBy={filterBy}
              onFilterChange={setFilterBy}
              placeholder="Search roster by name, ID..."
            />
            <p className="text-xs text-zinc-400">
              Click any student name to view &amp; edit their grades and attendance
            </p>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-zinc-200/90 bg-white shadow-sm">
            <table className="w-full min-w-[720px] text-left border-collapse">
              <thead>
                <tr className="bg-zinc-50/90 border-b border-zinc-200/80 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                  <th className="py-3 px-4 w-12 text-center">#</th>
                  <th className="py-3 px-4 w-44">Student Number</th>
                  <th className="py-3 px-4">Student Name (Last, First M.I.)</th>
                  <th className="py-3 px-4 w-36">Program / Strand</th>
                  <th className="py-3 px-4 w-32">Academic Level</th>
                  <th className="py-3 px-4 w-36 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-xs text-zinc-700 font-medium">
                {/* Inline Add Row Form */}
                {isAddingInline && (
                  <tr className="bg-[#7C1D26]/5 animate-in fade-in duration-150">
                    <td className="py-2.5 px-4 text-center font-bold text-[#7C1D26]">+</td>
                    <td className="py-2.5 px-3">
                      <input
                        type="text"
                        required
                        autoFocus
                        placeholder="2024-XXXXX"
                        value={draftStudentNumber}
                        onChange={(e) => setDraftStudentNumber(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 bg-white font-mono text-xs focus:outline-none focus:ring-1 focus:ring-[#7C1D26]"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="text"
                        required
                        placeholder="Last Name, First Name M.I."
                        value={draftFullName}
                        onChange={(e) => setDraftFullName(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 bg-white text-xs focus:outline-none focus:ring-1 focus:ring-[#7C1D26]"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <input
                        type="text"
                        placeholder="e.g. BSCS"
                        value={draftProgram}
                        onChange={(e) => setDraftProgram(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300 bg-white text-xs font-mono"
                      />
                    </td>
                    <td className="py-2.5 px-3">
                      <select
                        value={draftLevel}
                        onChange={(e) => setDraftLevel(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-300/80 bg-white/80 backdrop-blur-md text-xs text-zinc-800 font-medium shadow-2xs focus:outline-none focus:ring-2 focus:ring-[#7C1D26]/30 focus:border-[#7C1D26] cursor-pointer"
                      >
                        <option value="1st Year">1st Year</option>
                        <option value="2nd Year">2nd Year</option>
                        <option value="3rd Year">3rd Year</option>
                        <option value="4th Year">4th Year</option>
                        <option value="5th Year">5th Year</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-4 text-center">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          onClick={handleAddInlineSubmit}
                          className="p-1 rounded bg-[#7C1D26] text-white hover:bg-[#5E141B] cursor-pointer"
                          title="Commit Row"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setIsAddingInline(false)}
                          className="p-1 rounded bg-zinc-200 text-zinc-600 hover:bg-zinc-300 cursor-pointer"
                          title="Cancel"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                )}

                {filteredRoster.length === 0 && !isAddingInline ? (
                  <tr>
                    <td colSpan={6} className="py-8 px-4">
                      <EmptyState
                        icon={<Users className="w-6 h-6" />}
                        title="No students on roster"
                        description="Click &ldquo;Add Row&rdquo; or &ldquo;Paste from Sheets&rdquo; to populate the class list."
                        action={
                          <div className="flex flex-wrap items-center justify-center gap-2">
                            {isOnline && sharedStudents.length === 0 && (
                              <button
                                type="button"
                                onClick={() => void refreshRoster()}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-zinc-200 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 transition cursor-pointer"
                              >
                                <RefreshCw className="w-3.5 h-3.5 text-[#7C1D26]" />
                                <span>Reload</span>
                              </button>
                            )}
                            <button
                              onClick={() => setIsPasteModalOpen(true)}
                              className="px-4 py-2 rounded-xl border border-zinc-200 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 transition cursor-pointer"
                            >
                              Paste from Sheets
                            </button>
                            <button
                              onClick={() => setIsAddingInline(true)}
                              className="px-4 py-2 rounded-xl bg-[#7C1D26] text-white text-xs font-semibold hover:bg-[#5E141B] transition cursor-pointer"
                            >
                              Add Row
                            </button>
                          </div>
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  filteredRoster.map((student) => {
                    const fullNameDisplay = `${student.lastName}, ${student.firstName}${
                      student.middleInitial ? ` ${student.middleInitial}` : ""
                    }`;
                    const isLinked = Boolean(student.userId || student.avatarUrl);
                    const linkedProfile = student.userId ? profilesMap[student.userId] : undefined;
                    const eligibleInfo = dropEligibility[student.id];

                    return (
                      <tr
                        key={student.id}
                        className={`transition-colors group ${
                          student.isDropped
                            ? "bg-rose-50/90 hover:bg-rose-100/70 border-l-4 border-l-rose-500"
                            : eligibleInfo?.eligible
                            ? "bg-amber-50/60 hover:bg-amber-50 border-l-4 border-l-amber-500"
                            : "hover:bg-zinc-50/80"
                        }`}
                      >
                        {/* Col 1: Sequence # */}
                        <td className="py-3 px-4 text-center font-mono font-bold text-zinc-400">
                          {student.sequenceNumber}
                        </td>

                        {/* Col 2: Student Number */}
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-[#7C1D26]">
                              {student.studentNumber}
                            </span>
                            {isLinked && (
                              <span
                                className="w-4 h-4 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-[10px]"
                                title="Live Student Account Linked"
                              >
                                <Check className="w-2.5 h-2.5 stroke-[3]" />
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Col 3: Student Name */}
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            {student.avatarUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={student.avatarUrl}
                                alt={student.firstName}
                                className="w-7 h-7 rounded-full object-cover border border-zinc-200"
                              />
                            ) : (
                              <div className="w-7 h-7 rounded-full bg-zinc-100 text-zinc-500 font-bold text-[10px] flex items-center justify-center">
                                {student.lastName[0]}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <button
                                  type="button"
                                  onClick={() => setInspectedStudent(student)}
                                  className={`font-semibold text-left hover:underline cursor-pointer ${
                                    student.isDropped ? "text-rose-900 line-through" : "text-zinc-900"
                                  }`}
                                  title="Click to inspect & edit student grades and attendance"
                                >
                                  {fullNameDisplay}
                                </button>
                                {student.isDropped && (
                                  <span
                                    className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-200/80 text-rose-900 border border-rose-300"
                                    title={student.dropReason ? `Reason: ${student.dropReason}` : "Dropped"}
                                  >
                                    Dropped
                                  </span>
                                )}
                                {!student.isDropped && eligibleInfo?.eligible && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDropTarget({ student, eligibility: eligibleInfo });
                                      setDropReason(eligibleInfo.reasons.join("; "));
                                    }}
                                    className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 flex items-center gap-1 cursor-pointer"
                                    title={`Eligible to drop: ${eligibleInfo.reasons.join(", ")}. Click to Drop or Warn.`}
                                  >
                                    <AlertTriangle className="w-3 h-3 text-amber-700" />
                                    <span>Drop Eligible ({eligibleInfo.reasons[0]})</span>
                                  </button>
                                )}
                              </div>
                              {student.isDropped && student.dropReason && (
                                <p className="text-[11px] text-rose-700 mt-0.5">
                                  Reason: {student.dropReason}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Col 4: Program */}
                        <td className="py-3 px-4 font-mono text-zinc-600">
                          <span
                            className="px-2 py-0.5 rounded bg-zinc-100 border border-zinc-200 text-[11px] whitespace-nowrap"
                            title={formatDepartment(student.program, "full") || student.program}
                          >
                            {formatDepartment(student.program, "short") || student.program}
                          </span>
                        </td>

                        {/* Col 5: Academic Level */}
                        <td className="py-3 px-4 text-zinc-600 text-[11px]">
                          {student.academicLevel}
                        </td>

                        {/* Col 6: Actions */}
                        <td className="py-3 px-4 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => setInspectedStudent(student)}
                              className="p-1.5 rounded-lg text-zinc-500 hover:text-[#7C1D26] hover:bg-zinc-100 transition cursor-pointer"
                              title="View / Edit student grades & attendance"
                            >
                              <ClipboardList className="w-3.5 h-3.5" />
                            </button>

                            {linkedProfile?.ubIdUrl && (
                              <a
                                href={linkedProfile.ubIdUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1.5 rounded-lg text-zinc-500 hover:text-[#7C1D26] hover:bg-zinc-100 transition"
                                title="View linked student UB ID picture"
                              >
                                <CreditCard className="w-3.5 h-3.5" />
                              </a>
                            )}

                            {!isSuspended && !student.userId && unlinkedApprovedAccounts.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setLinkingRosterStudent(student);
                                  setSelectedAccountUserId("");
                                }}
                                className="p-1.5 rounded-lg text-zinc-500 hover:text-emerald-700 hover:bg-emerald-50 transition cursor-pointer"
                                title="Link Koalify account"
                              >
                                <Link2 className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {!isSuspended && (
                              student.isDropped ? (
                                <button
                                  type="button"
                                  onClick={() => handleRestoreDropped(student)}
                                  className="p-1.5 rounded-lg text-rose-700 hover:bg-rose-100 transition cursor-pointer"
                                  title="Restore dropped student"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDropTarget({ student, eligibility: eligibleInfo });
                                    setDropReason(eligibleInfo?.reasons.join("; ") || "");
                                  }}
                                  className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                                  title="Drop student"
                                >
                                  <UserMinus className="w-3.5 h-3.5" />
                                </button>
                              )
                            )}

                            {!isSuspended && (
                              <button
                                type="button"
                                onClick={() => handleDeleteStudent(student.id)}
                                className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 transition cursor-pointer"
                                title="Delete student"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Bottom Action Bar: Dual Add Row Button at bottom of roster list */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-zinc-50 border border-zinc-200/80">
            <span className="text-xs text-zinc-500 font-medium">
              Showing {filteredRoster.length} of {sharedStudents.length} enrolled students
            </span>
            <button
              type="button"
              onClick={() => {
                if (!isSuspended) setIsAddingInline(true);
              }}
              disabled={isSuspended}
              title={isSuspended ? "Roster modifications disabled while suspended." : undefined}
              className={`flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-zinc-200 bg-white text-xs font-semibold text-zinc-800 shadow-xs transition hover:bg-zinc-100 hover:border-zinc-300 ${
                isSuspended ? "opacity-40 cursor-not-allowed" : "cursor-pointer"
              }`}
            >
              <Plus className="w-3.5 h-3.5 text-[#7C1D26] shrink-0" />
              <span>Add Row</span>
            </button>
          </div>
        </div>
      )}

      {/* Clipboard Bulk Import Modal */}
      {isPasteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/40 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-2xl bg-white rounded-3xl border border-zinc-200 shadow-2xl p-6 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-[#7C1D26]" />
                <h3 className="font-bold text-zinc-900 text-base">
                  Paste Class Roster from Excel or Google Sheets
                </h3>
              </div>
              <button
                onClick={() => setIsPasteModalOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-zinc-100 flex items-center justify-center text-zinc-400 hover:text-zinc-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-zinc-500 leading-relaxed">
              Copy a 4 or 5-column table from Excel or Google Sheets (`#`, `Student Number`, `Student Name`, `Program`, `Year Level`) and paste it below. Columns are automatically parsed.
            </p>

            <textarea
              rows={6}
              value={pasteRawText}
              onChange={(e) => handlePreviewPaste(e.target.value)}
              placeholder={`Paste copied spreadsheet rows here...\nExample:\n1\t2024-10492\tChen, Marcus L.\tBSCS\t3rd Year\n2\t2024-10821\tAquino, Sofia R.\tBSCS\t3rd Year`}
              className="w-full p-3 rounded-2xl border border-zinc-200 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-[#7C1D26]/30 bg-zinc-50/50"
            />

            {pasteError && (
              <div className="flex items-center gap-2 text-rose-600 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{pasteError}</span>
              </div>
            )}

            {/* Parsed Preview Table */}
            {pastePreview.length > 0 && (
              <div className="space-y-2 flex-1 overflow-y-auto">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                  Detected {pastePreview.length} Valid Student Records:
                </span>
                <div className="border border-zinc-200 rounded-xl overflow-hidden max-h-48 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-zinc-100 text-[10px] font-bold text-zinc-500 uppercase">
                      <tr>
                        <th className="py-2 px-3">Student Number</th>
                        <th className="py-2 px-3">Name</th>
                        <th className="py-2 px-3">Program</th>
                        <th className="py-2 px-3">Level</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 font-medium">
                      {pastePreview.map((s, idx) => (
                        <tr key={idx} className="hover:bg-zinc-50">
                          <td className="py-1.5 px-3 font-mono font-bold text-[#7C1D26]">
                            {s.studentNumber}
                          </td>
                          <td className="py-1.5 px-3">
                            {s.lastName}, {s.firstName} {s.middleInitial || ""}
                          </td>
                          <td className="py-1.5 px-3 whitespace-nowrap" title={formatDepartment(s.program, "full") || s.program}>
                            {formatDepartment(s.program, "short") || s.program}
                          </td>
                          <td className="py-1.5 px-3 text-zinc-500">{s.academicLevel}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-zinc-100 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsPasteModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-zinc-600 hover:bg-zinc-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={pastePreview.length === 0}
                onClick={handleConfirmPaste}
                className="px-5 py-2.5 rounded-xl bg-[#7C1D26] hover:bg-[#5E141B] disabled:opacity-50 text-white text-xs font-semibold shadow-md shadow-[#7C1D26]/20 transition cursor-pointer"
              >
                Import {pastePreview.length} Students to Roster
              </button>
            </div>
          </div>
        </div>
      )}
      {dropWarningSentMsg && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-2xl bg-zinc-900 text-white text-xs font-semibold shadow-xl">
          {dropWarningSentMsg}
        </div>
      )}

      {/* Drop / Drop-Eligibility Action Modal */}
      {dropTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-sm"
          onClick={() => setDropTarget(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-3xl border border-zinc-200 shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <h3 className="text-sm font-bold text-zinc-950 flex items-center gap-2">
                <UserMinus className="w-4 h-4 text-rose-600" />
                <span>
                  {dropTarget.eligibility
                    ? "Drop-Eligible Student Action"
                    : "Drop Student from Class"}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setDropTarget(null)}
                className="p-1 rounded-lg hover:bg-zinc-100 text-zinc-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <p className="font-bold text-zinc-900">
                {dropTarget.student.lastName}, {dropTarget.student.firstName} (
                {dropTarget.student.studentNumber})
              </p>
              {dropTarget.eligibility && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 space-y-1">
                  <p className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                    Flagged as Drop-Eligible:
                  </p>
                  <ul className="list-disc list-inside text-[11px]">
                    {dropTarget.eligibility.reasons.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-700 mb-1">
                Reason for Dropping *
              </label>
              <textarea
                rows={3}
                value={dropReason}
                onChange={(e) => setDropReason(e.target.value)}
                placeholder="Enter reason (will be sent to student's linked Koalify account)..."
                className="w-full px-3 py-2 rounded-xl border border-zinc-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#7C1D26]/30 resize-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-100">
              {dropTarget.eligibility && dropTarget.student.userId ? (
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={handleSendDropWarning}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold cursor-pointer"
                >
                  <BellRing className="w-3.5 h-3.5" />
                  <span>Send Warning</span>
                </button>
              ) : (
                <span className="text-[11px] text-zinc-400">
                  {dropTarget.student.userId
                    ? "Linked account will be notified."
                    : "Unlinked roster student."}
                </span>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDropTarget(null)}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-zinc-600 hover:bg-zinc-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!dropReason.trim() || isProcessing}
                  onClick={handleConfirmDrop}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
                >
                  {isProcessing ? "Dropping..." : "Confirm Drop"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Link Koalify Account Modal */}
      {linkingRosterStudent && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-sm"
          onClick={() => setLinkingRosterStudent(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-3xl border border-zinc-200 shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <h3 className="text-sm font-bold text-zinc-950">Link Koalify Account</h3>
              <button
                type="button"
                onClick={() => setLinkingRosterStudent(null)}
                className="p-1 rounded-lg hover:bg-zinc-100 text-zinc-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-600">
              Select a joined Koalify account to link with{" "}
              <strong>
                {linkingRosterStudent.lastName}, {linkingRosterStudent.firstName}
              </strong>
              :
            </p>
            <select
              value={selectedAccountUserId}
              onChange={(e) => setSelectedAccountUserId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-zinc-300 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26]/30"
            >
              <option value="">Choose an unlinked account...</option>
              {unlinkedApprovedAccounts.map((acc) => (
                <option key={acc.userId} value={acc.userId}>
                  {acc.label}
                </option>
              ))}
            </select>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setLinkingRosterStudent(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-zinc-600 hover:bg-zinc-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!selectedAccountUserId || isProcessing}
                onClick={handleConfirmQuickLink}
                className="px-4 py-2 rounded-xl bg-[#7C1D26] hover:bg-[#5E141B] disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
              >
                Link Account
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Per-Student Grade & Attendance Inspector Modal */}
      <StudentRecordInspectorModal
        classId={classId}
        courseCode={courseCode}
        student={inspectedStudent}
        sessions={sessions}
        attendanceRecords={attendanceRecords}
        gradeItems={gradeItems}
        studentGrades={studentGrades}
        ubIdUrl={inspectedStudent?.userId ? profilesMap[inspectedStudent.userId]?.ubIdUrl : undefined}
        isRestricted={isSuspended}
        onClose={() => setInspectedStudent(null)}
        onAttendanceUpdated={(updated) => onAttendanceChange?.(updated)}
        onGradesUpdated={(updated) => onGradesChange?.(updated)}
      />
    </div>
  );
}
