"use client";

import React, { useState } from "react";
import { useAuth } from "@/features/auth/auth-context";
import type {
  RosterStudent,
  JoinRequest,
  AttendanceRecord,
  ClassSession,
  GradeItem,
  StudentGrade,
} from "@/types";
import {
  sortRosterAlphabetically,
  parseClipboardRosterData,
  parseStudentName,
  SequencedStudent,
} from "@/lib/roster/roster-engine";
import { formatDepartment } from "@/lib/auth/auth-engine";
import { calculateEffectiveAbsencesWithSessions } from "@/lib/attendance/session-engine";
import { JoinRequestQueue } from "./join-request-queue";
import {
  deleteRosterStudent,
  importRosterStudents,
  linkRosterStudentToAccount,
  listRoster,
  updateRosterStudentDropStatus,
} from "@/lib/data/roster";
import {
  createNotification,
  formatDroppedNotification,
  formatDropWarningNotification,
} from "@/lib/data/notifications";
import { EmptyState } from "./empty-state";
import {
  Users,
  Plus,
  Save,
  Trash2,
  Check,
  Search,
  FileSpreadsheet,
  AlertCircle,
  AlertTriangle,
  X,
  Sparkles,
  UserX,
  RotateCcw,
  Link2,
  Bell,
  UserCheck,
} from "lucide-react";

interface ClassRosterTableProps {
  classId: string;
  courseCode?: string;
  sharedStudents: RosterStudent[];
  onStudentsChange: (students: RosterStudent[]) => void;
  sharedRequests: JoinRequest[];
  onRequestsChange: (requests: JoinRequest[]) => void;
  attendanceRecords?: AttendanceRecord[];
  sessions?: ClassSession[];
  gradeItems?: GradeItem[];
  studentGrades?: StudentGrade[];
  isRestricted?: boolean;
}

type RosterSubTab = "table" | "queue" | "koalify";
type RosterSortKey = "lastName" | "studentNumber" | "program" | "academicLevel";

export function ClassRosterTable({
  classId,
  courseCode = "Class",
  sharedStudents,
  onStudentsChange,
  sharedRequests,
  onRequestsChange,
  attendanceRecords = [],
  sessions = [],
  gradeItems = [],
  studentGrades = [],
  isRestricted = false,
}: ClassRosterTableProps) {
  const { supabase, currentUser } = useAuth();
  const isSuspended = isRestricted || Boolean(currentUser?.isSuspended);
  const [activeSubTab, setActiveSubTab] = useState<RosterSubTab>("table");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortKey, setSortKey] = useState<RosterSortKey>("lastName");
  const [programFilter, setProgramFilter] = useState<string>("all");
  const [levelFilter, setLevelFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "dropped" | "at_risk">("all");
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  // Drop confirmation modal state
  const [dropModalStudent, setDropModalStudent] = useState<RosterStudent | null>(null);
  const [dropReasonInput, setDropReasonInput] = useState("");

  // Link account modal state (from Master Class List row)
  const [linkModalStudent, setLinkModalStudent] = useState<RosterStudent | null>(null);
  // Selected roster student per Koalify account (for linking from Koalify tab)
  const [selectedLinkTargetByRequest, setSelectedLinkTargetByRequest] = useState<Record<string, string>>({});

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
  const approvedAccounts = sharedRequests.filter(
    (r) => r.status === "approved" && Boolean(r.requesterId)
  );
  const linkedUserIds = new Set(
    sharedStudents.map((s) => s.userId).filter((uid): uid is string => Boolean(uid))
  );
  const unlinkedAccounts = approvedAccounts.filter(
    (r) => r.requesterId && !linkedUserIds.has(r.requesterId)
  );

  const showToast = (msg: string) => {
    setActionToast(msg);
    setTimeout(() => setActionToast(null), 3500);
  };

  const refreshRoster = async () => {
    if (!supabase) return;
    try {
      const data = await listRoster(supabase, classId);
      onStudentsChange(data);
    } catch (err) {
      console.error("Failed to refresh roster", err);
    }
  };

  // Compute at-risk status per student (FDA / Near FDA / Incomplete NG)
  const sessionTypeMap = sessions.reduce((acc, s) => {
    acc[s.date] = s.type;
    return acc;
  }, {} as Record<string, ClassSession["type"]>);

  const atRiskReasons: Record<string, string[]> = {};
  for (const s of sharedStudents) {
    if (s.isDropped) continue;
    const reasons: string[] = [];
    const recs = attendanceRecords.filter((r) => r.studentId === s.id);
    if (recs.length > 0) {
      const metrics = calculateEffectiveAbsencesWithSessions(
        recs.map((r) => ({
          status: r.status,
          sessionType: sessionTypeMap[r.date] || "regular",
        })),
        4
      );
      if (metrics.isFDA) reasons.push(`FDA Exceeded (${metrics.effectiveAbsences} abs)`);
      else if (metrics.isWarning) reasons.push(`Near FDA (${metrics.effectiveAbsences} abs)`);
    }
    if (gradeItems.length >= 2) {
      const scoredCount = studentGrades.filter(
        (g) => g.studentId === s.id && g.score !== null && g.score !== undefined
      ).length;
      if (scoredCount === 0) {
        reasons.push("No Grade / Incomplete (NG)");
      }
    }
    if (reasons.length > 0) {
      atRiskReasons[s.id] = reasons;
    }
  }
  const atRiskStudents = sharedStudents.filter((s) => !s.isDropped && atRiskReasons[s.id]);

  // Unique filter options
  const programOptions = Array.from(new Set(sharedStudents.map((s) => s.program).filter(Boolean))).sort();
  const levelOptions = Array.from(new Set(sharedStudents.map((s) => s.academicLevel).filter(Boolean))).sort();

  // Sequenced & sorted roster
  const sequencedRoster: SequencedStudent[] = sortRosterAlphabetically(sharedStudents);
  const sortedRoster = [...sequencedRoster].sort((a, b) => {
    if (sortKey === "studentNumber") return a.studentNumber.localeCompare(b.studentNumber);
    if (sortKey === "program") return a.program.localeCompare(b.program);
    if (sortKey === "academicLevel") return a.academicLevel.localeCompare(b.academicLevel);
    return a.sequenceNumber - b.sequenceNumber;
  });

  // Search + filter view
  const filteredRoster = sortedRoster.filter((s) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      !q ||
      s.lastName.toLowerCase().includes(q) ||
      s.firstName.toLowerCase().includes(q) ||
      s.studentNumber.toLowerCase().includes(q) ||
      s.program.toLowerCase().includes(q);
    if (!matchesSearch) return false;
    if (programFilter !== "all" && s.program !== programFilter) return false;
    if (levelFilter !== "all" && s.academicLevel !== levelFilter) return false;
    if (statusFilter === "active" && s.isDropped) return false;
    if (statusFilter === "dropped" && !s.isDropped) return false;
    if (statusFilter === "at_risk" && (s.isDropped || !atRiskReasons[s.id])) return false;
    return true;
  });

  const handleConfirmDrop = async () => {
    if (!dropModalStudent || !supabase || isProcessing || isSuspended) return;
    setIsProcessing(true);
    try {
      const reason = dropReasonInput.trim() || undefined;
      await updateRosterStudentDropStatus(supabase, dropModalStudent.id, true, reason);
      if (dropModalStudent.userId) {
        const notif = formatDroppedNotification(courseCode, reason);
        await createNotification(supabase, {
          recipientId: dropModalStudent.userId,
          classId,
          kind: notif.kind,
          title: notif.title,
          body: notif.body,
        });
      }
      await refreshRoster();
      showToast(`${dropModalStudent.lastName}, ${dropModalStudent.firstName} marked as Dropped.`);
      setDropModalStudent(null);
      setDropReasonInput("");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to drop student");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReinstateStudent = async (student: RosterStudent) => {
    if (!supabase || isProcessing || isSuspended) return;
    setIsProcessing(true);
    try {
      await updateRosterStudentDropStatus(supabase, student.id, false);
      await refreshRoster();
      showToast(`${student.lastName}, ${student.firstName} reinstated to active roster.`);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to reinstate student");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSendWarning = async (student: RosterStudent, reason: string) => {
    if (!supabase || isProcessing || isSuspended) return;
    if (!student.userId) {
      alert("This student does not have a linked Koalify account yet. Link their account first to send an in-app warning.");
      return;
    }
    setIsProcessing(true);
    try {
      const notif = formatDropWarningNotification(courseCode, reason);
      await createNotification(supabase, {
        recipientId: student.userId,
        classId,
        kind: notif.kind,
        title: notif.title,
        body: notif.body,
      });
      showToast(`Warning notification sent to ${student.lastName}, ${student.firstName}.`);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to send warning");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleLinkStudentAccount = async (
    studentId: string,
    requesterId: string,
    photoIdUrl?: string
  ) => {
    if (!supabase || isProcessing || isSuspended) return;
    setIsProcessing(true);
    try {
      await linkRosterStudentToAccount(supabase, studentId, requesterId, photoIdUrl);
      await refreshRoster();
      setLinkModalStudent(null);
      showToast("Koalify account linked to roster student.");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to link account");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSaveAll = () => {
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2500);
  };

  const handleDeleteStudent = async (id: string) => {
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
      {/* Action Toast */}
      {actionToast && (
        <div className="flex items-center gap-2 p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold shadow-xs animate-in fade-in">
          <Check className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{actionToast}</span>
        </div>
      )}

      {/* Sub-Tab Navigation: Roster vs Join Queue vs Koalify Accounts */}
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

          <button
            onClick={() => setActiveSubTab("koalify")}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
              activeSubTab === "koalify"
                ? "bg-[#7C1D26] text-white shadow-sm"
                : "text-zinc-600 hover:bg-zinc-100"
            }`}
          >
            <UserCheck className="w-4 h-4 shrink-0" />
            <span>Koalify Accounts ({approvedAccounts.length})</span>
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

      {/* Render Koalify Accounts Joined */}
      {activeSubTab === "koalify" && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-zinc-50 border border-zinc-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-zinc-900">
                Koalify Accounts Joined ({approvedAccounts.length})
              </h3>
              <p className="text-xs text-zinc-500">
                Raw Koalify accounts approved into this class. Link an account to a Master Class List student to grant them grade &amp; attendance viewing privileges.
              </p>
            </div>
            <span className="text-[11px] font-mono font-semibold text-zinc-600 bg-white px-3 py-1 rounded-xl border border-zinc-200 whitespace-nowrap">
              {unlinkedAccounts.length} unlinked
            </span>
          </div>

          {approvedAccounts.length === 0 ? (
            <EmptyState
              icon={<UserCheck className="w-6 h-6" />}
              title="No Koalify accounts joined yet"
              description="Approved student join requests will appear here so you can verify or link them to roster entries."
            />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-zinc-200/90 bg-white shadow-sm">
              <table className="w-full min-w-[680px] text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-50/90 border-b border-zinc-200/80 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                    <th className="py-3 px-4">Koalify Account</th>
                    <th className="py-3 px-4">Submitted ID / Program</th>
                    <th className="py-3 px-4">Linked Roster Student</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 font-medium text-zinc-700">
                  {approvedAccounts.map((req) => {
                    const linkedStudent = sharedStudents.find(
                      (s) => s.userId && s.userId === req.requesterId
                    );
                    const unlinkedRosterStudents = sharedStudents.filter(
                      (s) => !s.userId && !s.isDropped
                    );
                    const selectedTarget = selectedLinkTargetByRequest[req.id] || "";

                    return (
                      <tr key={req.id} className="hover:bg-zinc-50/70 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            {req.photoIdUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={req.photoIdUrl}
                                alt={req.studentName}
                                className="w-8 h-8 rounded-full object-cover border border-zinc-200"
                              />
                            ) : (
                              <div className="w-8 h-8 rounded-full bg-[#7C1D26]/10 text-[#7C1D26] font-bold text-xs flex items-center justify-center">
                                {req.studentName[0]}
                              </div>
                            )}
                            <div>
                              <p className="font-bold text-zinc-900">{req.studentName}</p>
                              <p className="text-[11px] text-zinc-500 font-mono">
                                ID: {req.requesterId?.slice(0, 8) || "Koalify"}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="font-mono font-bold text-[#7C1D26] block">
                            {req.studentNumber}
                          </span>
                          <span className="text-[11px] text-zinc-500">
                            {formatDepartment(req.program, "short") || req.program} · {req.academicLevel}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          {linkedStudent ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
                              <Check className="w-3 h-3" />
                              {linkedStudent.lastName}, {linkedStudent.firstName} ({linkedStudent.studentNumber})
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-semibold">
                              Not linked to roster
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {!linkedStudent && !isSuspended && req.requesterId && (
                            <div className="inline-flex items-center gap-2">
                              <select
                                value={selectedTarget}
                                onChange={(e) =>
                                  setSelectedLinkTargetByRequest((prev) => ({
                                    ...prev,
                                    [req.id]: e.target.value,
                                  }))
                                }
                                className="px-2.5 py-1.5 rounded-xl border border-zinc-200 bg-zinc-50 text-xs max-w-[190px]"
                              >
                                <option value="">Select roster student...</option>
                                {unlinkedRosterStudents.map((st) => (
                                  <option key={st.id} value={st.id}>
                                    {st.lastName}, {st.firstName} ({st.studentNumber})
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={!selectedTarget || isProcessing}
                                onClick={() =>
                                  handleLinkStudentAccount(
                                    selectedTarget,
                                    req.requesterId!,
                                    req.photoIdUrl
                                  )
                                }
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#7C1D26] hover:bg-[#5E141B] text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
                              >
                                <Link2 className="w-3 h-3" />
                                <span>Link</span>
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Render Master 5-Column Roster Table */}
      {activeSubTab === "table" && (
        <div className="space-y-4">
          {/* At-Risk / Auto-Drop Review Banner */}
          {atRiskStudents.length > 0 && (
            <div className="p-4 rounded-2xl bg-amber-50/90 border border-amber-200 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-amber-950 text-xs font-bold">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    At-Risk Students Detected ({atRiskStudents.length}) — Review and manually Drop or Send Warning
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setStatusFilter(statusFilter === "at_risk" ? "all" : "at_risk")}
                  className="text-[11px] font-bold text-[#7C1D26] hover:underline self-start sm:self-auto cursor-pointer"
                >
                  {statusFilter === "at_risk" ? "Show All Students" : "Filter At-Risk Only"}
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {atRiskStudents.slice(0, 5).map((st) => {
                  const reasonText = (atRiskReasons[st.id] || []).join(" · ");
                  return (
                    <div
                      key={st.id}
                      className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-amber-200/80 text-xs shadow-2xs"
                    >
                      <span className="font-bold text-zinc-900">
                        {st.lastName}, {st.firstName}
                      </span>
                      <span className="text-[10px] font-mono text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded">
                        {reasonText}
                      </span>
                      {!isSuspended && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleSendWarning(st, reasonText)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-[10px] font-bold cursor-pointer"
                            title="Send in-app warning notification"
                          >
                            <Bell className="w-3 h-3" />
                            Warn
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDropModalStudent(st);
                              setDropReasonInput(reasonText);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-800 text-[10px] font-bold cursor-pointer"
                            title="Drop student from class"
                          >
                            <UserX className="w-3 h-3" />
                            Drop
                          </button>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-60 shrink-0">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search roster by name, ID..."
                  className="pl-9 pr-4 py-1.5 text-xs rounded-xl border border-zinc-200/90 bg-white w-full focus:outline-none focus:ring-2 focus:ring-[#7C1D26]/30 font-medium"
                />
              </div>

              <select
                value={sortKey}
                onChange={(e) => setSortKey(e.target.value as RosterSortKey)}
                aria-label="Sort roster"
                className="px-2.5 py-1.5 text-xs rounded-xl border border-zinc-200/90 bg-white font-medium text-zinc-700 cursor-pointer"
              >
                <option value="lastName">Sort: Last Name</option>
                <option value="studentNumber">Sort: Student ID</option>
                <option value="program">Sort: Program</option>
                <option value="academicLevel">Sort: Year Level</option>
              </select>

              {programOptions.length > 1 && (
                <select
                  value={programFilter}
                  onChange={(e) => setProgramFilter(e.target.value)}
                  aria-label="Filter by program"
                  className="px-2.5 py-1.5 text-xs rounded-xl border border-zinc-200/90 bg-white font-medium text-zinc-700 cursor-pointer"
                >
                  <option value="all">All Programs</option>
                  {programOptions.map((p) => (
                    <option key={p} value={p}>
                      {formatDepartment(p, "short") || p}
                    </option>
                  ))}
                </select>
              )}

              {levelOptions.length > 1 && (
                <select
                  value={levelFilter}
                  onChange={(e) => setLevelFilter(e.target.value)}
                  aria-label="Filter by year level"
                  className="px-2.5 py-1.5 text-xs rounded-xl border border-zinc-200/90 bg-white font-medium text-zinc-700 cursor-pointer"
                >
                  <option value="all">All Levels</option>
                  {levelOptions.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </select>
              )}

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                aria-label="Filter by status"
                className="px-2.5 py-1.5 text-xs rounded-xl border border-zinc-200/90 bg-white font-medium text-zinc-700 cursor-pointer"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active Only</option>
                <option value="at_risk">At Risk</option>
                <option value="dropped">Dropped</option>
              </select>
            </div>
            <p className="text-xs text-zinc-400">
              Showing {filteredRoster.length} of {sharedStudents.length} students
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
                  <th className="py-3 px-4 w-16 text-center">Actions</th>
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
                          <div className="flex items-center gap-2">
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
                    const isDropped = Boolean(student.isDropped);
                    const riskReasons = atRiskReasons[student.id];

                    return (
                      <tr
                        key={student.id}
                        className={`transition-colors group ${
                          isDropped
                            ? "bg-rose-50/75 hover:bg-rose-50"
                            : riskReasons
                            ? "bg-amber-50/40 hover:bg-amber-50/70"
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
                          <div className="flex items-center gap-2.5 flex-wrap">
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
                            <span className={`font-semibold ${isDropped ? "text-rose-800 line-through" : "text-zinc-900"}`}>
                              {fullNameDisplay}
                            </span>
                            {isDropped && (
                              <span
                                className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 border border-rose-200 text-[9px] font-black uppercase"
                                title={student.dropReason ? `Reason: ${student.dropReason}` : "Dropped"}
                              >
                                Dropped
                              </span>
                            )}
                            {!isDropped && riskReasons && (
                              <span
                                className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 text-[9px] font-bold"
                                title={riskReasons.join(" · ")}
                              >
                                At Risk: {riskReasons[0]}
                              </span>
                            )}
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

                        {/* Col 6: Actions (Link / Warn / Drop or Reinstate / Delete) */}
                        <td className="py-3 px-4 text-center">
                          {!isSuspended && (
                            <div className="flex items-center justify-center gap-1.5">
                              {!student.userId && unlinkedAccounts.length > 0 && !isDropped && (
                                <button
                                  type="button"
                                  onClick={() => setLinkModalStudent(student)}
                                  className="text-zinc-400 hover:text-[#7C1D26] transition cursor-pointer"
                                  title="Link to Koalify account"
                                >
                                  <Link2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {!isDropped && riskReasons && (
                                <button
                                  type="button"
                                  onClick={() => handleSendWarning(student, riskReasons.join(" · "))}
                                  className="text-amber-600 hover:text-amber-800 transition cursor-pointer"
                                  title="Send drop warning notification"
                                >
                                  <Bell className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {isDropped ? (
                                <button
                                  type="button"
                                  onClick={() => handleReinstateStudent(student)}
                                  className="text-emerald-600 hover:text-emerald-800 transition cursor-pointer"
                                  title="Reinstate student"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDropModalStudent(student);
                                    setDropReasonInput(riskReasons ? riskReasons.join(" · ") : "");
                                  }}
                                  className="opacity-60 group-hover:opacity-100 text-zinc-400 hover:text-rose-600 transition cursor-pointer"
                                  title="Drop student"
                                >
                                  <UserX className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleDeleteStudent(student.id)}
                                className="opacity-0 group-hover:opacity-100 text-zinc-400 hover:text-rose-600 transition cursor-pointer"
                                title="Delete student"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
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

      {/* Drop Student Confirmation Modal */}
      {dropModalStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/50 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-md bg-white rounded-3xl border border-zinc-200 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
              <div className="flex items-center gap-2">
                <UserX className="w-5 h-5 text-rose-600" />
                <h3 className="font-bold text-zinc-950 text-sm">Drop Student from Class</h3>
              </div>
              <button
                type="button"
                onClick={() => setDropModalStudent(null)}
                className="p-1 rounded-lg hover:bg-zinc-100 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-600 leading-relaxed">
              Mark{" "}
              <strong className="text-zinc-900">
                {dropModalStudent.lastName}, {dropModalStudent.firstName}
              </strong>{" "}
              as dropped? They will remain visible in the roster (shaded red) but will be excluded from Rapid Roll-Call and Rapid Grading.
            </p>
            <div>
              <label className="text-xs font-bold text-zinc-700 block mb-1">
                Reason (optional):
              </label>
              <input
                type="text"
                value={dropReasonInput}
                onChange={(e) => setDropReasonInput(e.target.value)}
                placeholder="e.g. FDA Exceeded, Incomplete / NG, Student Request"
                className="w-full px-3 py-2 rounded-xl border border-zinc-200 text-xs bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDropModalStudent(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-zinc-600 hover:bg-zinc-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDrop}
                disabled={isProcessing}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-xs disabled:opacity-50 cursor-pointer"
              >
                {isProcessing ? "Dropping..." : "Confirm Drop"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Link Roster Student to Koalify Account Modal */}
      {linkModalStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/50 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-md bg-white rounded-3xl border border-zinc-200 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
              <div className="flex items-center gap-2">
                <Link2 className="w-5 h-5 text-[#7C1D26]" />
                <h3 className="font-bold text-zinc-950 text-sm">Link Koalify Account</h3>
              </div>
              <button
                type="button"
                onClick={() => setLinkModalStudent(null)}
                className="p-1 rounded-lg hover:bg-zinc-100 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-600">
              Choose an unlinked Koalify account to grant viewing privileges for{" "}
              <strong className="text-zinc-900">
                {linkModalStudent.lastName}, {linkModalStudent.firstName} ({linkModalStudent.studentNumber})
              </strong>
              :
            </p>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {unlinkedAccounts.map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  disabled={isProcessing || !acc.requesterId}
                  onClick={() =>
                    acc.requesterId &&
                    handleLinkStudentAccount(linkModalStudent.id, acc.requesterId, acc.photoIdUrl)
                  }
                  className="w-full text-left p-3 rounded-2xl border border-zinc-200 hover:border-[#7C1D26]/50 hover:bg-zinc-50 flex items-center justify-between gap-2 transition cursor-pointer"
                >
                  <div>
                    <p className="text-xs font-bold text-zinc-900">{acc.studentName}</p>
                    <p className="text-[11px] text-zinc-500 font-mono">
                      {acc.studentNumber} · {acc.program}
                    </p>
                  </div>
                  <span className="text-[11px] font-bold text-[#7C1D26]">Link</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
