"use client";

import React, { useState, useEffect, useRef } from "react";
import { useAuth } from "@/features/auth/auth-context";
import { useOffline } from "@/features/offline/offline-context";
import { isLikelyNetworkError } from "@/lib/offline/offline-db";
import { registerBackButtonGuard } from "@/lib/mobile/back-guard";
import type {
  AcademicClass,
  AttendanceRecord,
  AttendanceStatus,
  RosterStudent,
  ExcuseRequest,
  SessionType,
  GradeItem,
  StudentGrade,
  ClassSession,
} from "@/types";
import {
  calculateEffectiveAbsencesWithSessions,
  isSessionExemptFromFDA,
} from "@/lib/attendance/session-engine";
import {
  filterAndSortStudents,
  type StudentFilterOption,
  type StudentSortOption,
} from "@/lib/roster/list-filter-engine";
import { StudentListControls } from "./shared/student-list-controls";
import { formatDepartment } from "@/lib/auth/auth-engine";
import { detectCrossModuleDiscrepancies } from "@/lib/sync/cross-module-sync";
import { RapidRollCallOverlay } from "./rapid-roll-call-overlay";
import { ExcuseSlipResolutionModal } from "./excuse-slip-resolution-modal";
import { EmptyState } from "./empty-state";
import { GenerateSessionsModal } from "./generate-sessions-modal";
import {
  saveAttendance,
  upsertSession,
  listAttendance,
  listSessions,
  listExcuses,
} from "@/lib/data/attendance";
import {
  CheckCircle2,
  Clock,
  ShieldCheck,
  XCircle,
  Sparkles,
  Calendar,
  AlertTriangle,
  Check,
  FileText,
  Plus,
  CalendarDays,
  ChevronDown,
  X,
  Users,
  Lock,
  Info,
  Pencil,
  Save,
  UserX,
} from "lucide-react";

interface ClassAttendanceSheetProps {
  academicClass: AcademicClass;
  autoLaunchRollCall?: boolean;
  sharedStudents: RosterStudent[];
  sharedRecords: AttendanceRecord[];
  onRecordsChange: (records: AttendanceRecord[]) => void;
  sharedSessions: ClassSession[];
  onSessionsChange: (sessions: ClassSession[]) => void;
  sharedExcuseRequests: ExcuseRequest[];
  onExcuseRequestsChange: (requests: ExcuseRequest[]) => void;
  gradeItems: GradeItem[];
  studentGrades: StudentGrade[];
  isRestricted?: boolean;
}

const SESSION_TYPE_CONFIG: Record<
  SessionType,
  {
    label: string;
    description: string;
    badgeClass: string;
    dotClass: string;
    isExempt: boolean;
  }
> = {
  regular: {
    label: "Regular Session",
    description: "Standard scheduled meeting. Absences count toward FDA limit.",
    badgeClass: "bg-zinc-100 text-zinc-900 border-zinc-200",
    dotClass: "bg-zinc-800",
    isExempt: false,
  },
  makeup: {
    label: "Make-up Class",
    description: "Catch-up session held outside normal hours.",
    badgeClass: "bg-purple-50 text-purple-800 border-purple-200",
    dotClass: "bg-purple-600",
    isExempt: false,
  },
  holiday: {
    label: "Official Holiday",
    description: "University/public holiday. Exempt from student absences.",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    dotClass: "bg-amber-500",
    isExempt: true,
  },
  suspended: {
    label: "Class Suspended",
    description: "Weather or campus suspension. Exempt from student absences.",
    badgeClass: "bg-sky-50 text-sky-800 border-sky-200",
    dotClass: "bg-sky-500",
    isExempt: true,
  },
  instructor_absence: {
    label: "Faculty Self-Absence",
    description: "Instructor absent or on leave. Students are NOT penalized.",
    badgeClass: "bg-rose-50 text-rose-800 border-rose-200",
    dotClass: "bg-[#7C1D26]",
    isExempt: true,
  },
};

export function ClassAttendanceSheet({
  academicClass,
  autoLaunchRollCall = false,
  sharedStudents,
  sharedRecords,
  onRecordsChange,
  sharedSessions,
  onSessionsChange,
  sharedExcuseRequests,
  onExcuseRequestsChange,
  gradeItems,
  studentGrades,
  isRestricted = false,
}: ClassAttendanceSheetProps) {
  const { supabase, currentUser } = useAuth();
  const { isOnline, queueMutation, showOnlineOnlyAlert } = useOffline();
  const isSuspended = isRestricted || Boolean(currentUser?.isSuspended);
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const today = new Date();
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const day = String(today.getDate()).padStart(2, "0");
    return `${today.getFullYear()}-${month}-${day}`;
  });
  const [isRollCallOpen, setIsRollCallOpen] = useState(!isSuspended && autoLaunchRollCall);
  const [isRollCallDatePromptOpen, setIsRollCallDatePromptOpen] = useState(false);
  const [rollCallDate, setRollCallDate] = useState<string>(() => {
    const today = new Date();
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const day = String(today.getDate()).padStart(2, "0");
    return `${today.getFullYear()}-${month}-${day}`;
  });
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<StudentSortOption>("name-asc");
  const [filterBy, setFilterBy] = useState<StudentFilterOption>("all");
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  // Explicit Edit Mode (cells are NOT editable on tap by default)
  const [isEditMode, setIsEditMode] = useState(false);
  const [pendingEdits, setPendingEdits] = useState<Record<string, AttendanceStatus>>({});
  const [isConfirmSaveOpen, setIsConfirmSaveOpen] = useState(false);
  const [isConfirmMarkBlankAbsentOpen, setIsConfirmMarkBlankAbsentOpen] = useState(false);

  const sessionDates = sharedSessions.map((s) => s.date).sort();
  const sessionTypes = sharedSessions.reduce((acc, s) => {
    acc[s.date] = s.type;
    return acc;
  }, {} as Record<string, SessionType>);

  const refreshAttendance = async () => {
    if (!supabase) return;
    try {
      const [newRecords, newSessions, newExcuses] = await Promise.all([
        listAttendance(supabase, academicClass.id),
        listSessions(supabase, academicClass.id),
        listExcuses(supabase, academicClass.id),
      ]);
      onRecordsChange(newRecords);
      onSessionsChange(newSessions);
      onExcuseRequestsChange(newExcuses);
    } catch (err) {
      console.error("Failed to refresh attendance data", err);
    }
  };

  // Cross-module discrepancy checking for selected session date
  const discrepanciesForDate = detectCrossModuleDiscrepancies({
    date: selectedDate,
    students: sharedStudents,
    attendanceRecords: sharedRecords,
    gradeItems,
    studentGrades,
  });

  // Add Custom Make-up Date Modal State
  const [isAddDateModalOpen, setIsAddDateModalOpen] = useState(false);
  const [isExcuseModalOpen, setIsExcuseModalOpen] = useState(false);
  const [newCustomDate, setNewCustomDate] = useState("");
  const [newCustomType, setNewCustomType] = useState<SessionType>("makeup");

  // Selected slip document preview modal
  const [previewDocUrl, setPreviewDocUrl] = useState<string | null>(null);
  const [docLoadError, setDocLoadError] = useState(false);

  // Generate Sessions Modal State
  const [isGenerateDatesModalOpen, setIsGenerateDatesModalOpen] = useState(false);

  // Session Classification Dropdown State
  const [isSessionDropdownOpen, setIsSessionDropdownOpen] = useState(false);
  const sessionDropdownRef = useRef<HTMLDivElement>(null);

  // Close session dropdown when clicking outside
  useEffect(() => {
    if (!isSessionDropdownOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        sessionDropdownRef.current &&
        !sessionDropdownRef.current.contains(e.target as Node)
      ) {
        setIsSessionDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isSessionDropdownOpen]);

  // Warn before leaving page if Edit Mode has unsaved changes
  const pendingEditCount = Object.keys(pendingEdits).length;
  useEffect(() => {
    if (pendingEditCount === 0) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [pendingEditCount]);

  // Sorted and filtered students
  const filteredStudents = filterAndSortStudents(sharedStudents, {
    searchQuery,
    sortBy,
    filterBy,
  });

  const pendingExcuseCount = sharedExcuseRequests.filter((r) => r.status === "pending").length;

  // Active date session type
  const activeSessionType = sessionTypes[selectedDate] || "regular";

  // Helper: queue attendance rows offline with exact pre-edit baseline & optimistic UI update
  const queueAttendanceOffline = async (
    rows: Array<{
      studentId: string;
      date: string;
      status: AttendanceStatus;
      note?: string | null;
      documentUrl?: string | null;
    }>,
    targetSessionType: SessionType
  ) => {
    const nextMap = new Map<string, AttendanceRecord>();
    for (const r of sharedRecords) {
      nextMap.set(`${r.classId}::${r.studentId}::${r.date}`, r);
    }

    for (const row of rows) {
      const existing = nextMap.get(
        `${academicClass.id}::${row.studentId}::${row.date}`
      );
      const st = sharedStudents.find((s) => s.id === row.studentId);
      const studentLabel = st
        ? `${st.lastName}, ${st.firstName}`
        : row.studentId;

      await queueMutation({
        kind: "attendance_upsert",
        entityKey: `att::${academicClass.id}::${row.studentId}::${row.date}`,
        label: `Attendance · ${studentLabel} (${row.date})`,
        classId: academicClass.id,
        baseValue: existing
          ? { status: existing.status, note: existing.note ?? null }
          : null,
        localValue: { status: row.status, note: row.note ?? null },
        payload: {
          classId: academicClass.id,
          studentId: row.studentId,
          date: row.date,
          status: row.status,
          note: row.note ?? null,
          ...(row.documentUrl !== undefined ? { documentUrl: row.documentUrl } : {}),
          sessionType: targetSessionType,
        },
      });

      nextMap.set(`${academicClass.id}::${row.studentId}::${row.date}`, {
        id: existing?.id || `offline_att_${row.studentId}_${row.date}`,
        classId: academicClass.id,
        studentId: row.studentId,
        date: row.date,
        status: row.status,
        note: row.note ?? undefined,
        documentUrl: row.documentUrl ?? existing?.documentUrl,
        createdAt: existing?.createdAt || new Date().toISOString(),
      });
    }

    onRecordsChange(Array.from(nextMap.values()));

    const uniqueDates = Array.from(new Set(rows.map((r) => r.date)));
    const nextSessions = [...sharedSessions];
    for (const d of uniqueDates) {
      if (!nextSessions.some((s) => s.date === d)) {
        nextSessions.push({
          id: `session_${academicClass.id}_${d}`,
          classId: academicClass.id,
          date: d,
          type: targetSessionType,
          exemptFromFDA: isSessionExemptFromFDA(targetSessionType),
        });
      }
    }
    onSessionsChange(nextSessions);
  };

  // Handle saving attendance from Rapid Roll-Call
  const handleSaveRollCall = async (newRecords: AttendanceRecord[]) => {
    if (isSuspended) {
      alert("Restricted Account: Suspended faculty members cannot record or modify attendance.");
      return;
    }
    if (!supabase || isProcessing) return;
    const targetDate = newRecords[0]?.date || rollCallDate || selectedDate;
    const targetSessionType = sessionTypes[targetDate] || "regular";
    const rowsToSave = newRecords.map((r) => ({
      studentId: r.studentId,
      date: targetDate,
      status: r.status,
      note: r.note,
    }));

    setIsProcessing(true);
    try {
      if (!isOnline) {
        await queueAttendanceOffline(rowsToSave, targetSessionType);
        setSelectedDate(targetDate);
        setSaveSuccessMsg(
          `Saved offline (${rowsToSave.length} records) — will sync when online.`
        );
        setTimeout(() => setSaveSuccessMsg(null), 4000);
        return;
      }

      await Promise.all([
        saveAttendance(supabase, academicClass.id, rowsToSave),
        upsertSession(supabase, academicClass.id, targetDate, targetSessionType),
      ]);
      setSelectedDate(targetDate);
      await refreshAttendance();
      setSaveSuccessMsg(`Roll-call committed successfully for ${targetDate} (${newRecords.length} records).`);
      setTimeout(() => setSaveSuccessMsg(null), 4000);
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        await queueAttendanceOffline(rowsToSave, targetSessionType);
        setSelectedDate(targetDate);
        setSaveSuccessMsg(
          `Saved offline (${rowsToSave.length} records) — will sync when online.`
        );
        setTimeout(() => setSaveSuccessMsg(null), 4000);
      } else {
        alert(err instanceof Error ? err.message : "Failed to save roll-call");
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const todayDayName = new Date().toLocaleDateString("en-US", { weekday: "long" });
  const hasClassToday = academicClass.schedule.some(
    (b) => b.dayOfWeek.toLowerCase() === todayDayName.toLowerCase()
  );

  const handleOpenRollCallPrompt = () => {
    if (isSuspended) return;
    const todayIso = (() => {
      const t = new Date();
      return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
    })();
    if (hasClassToday) {
      setRollCallDate(todayIso);
    } else if (sessionDates.length > 0 && sessionDates.includes(selectedDate)) {
      setRollCallDate(selectedDate);
    } else if (sessionDates.length > 0) {
      setRollCallDate(sessionDates[0]);
    } else {
      setRollCallDate("");
    }
    setIsRollCallDatePromptOpen(true);
  };

  // Stage single student status on cell click (only while in Edit Mode)
  const handleCellToggle = (student: RosterStudent, date: string) => {
    if (isSuspended || !isEditMode || student.isDropped) return;

    const sType = sessionTypes[date] || "regular";
    if (isSessionExemptFromFDA(sType)) return;

    const editKey = `${student.id}::${date}`;
    const existing = sharedRecords.find(
      (r) => r.studentId === student.id && r.date === date && r.classId === academicClass.id
    );
    const currentStatus = pendingEdits[editKey] ?? existing?.status;

    const nextStatus: Record<string, AttendanceStatus> = {
      P: "L",
      L: "E",
      E: "A",
      A: "P",
    };

    const newStatus: AttendanceStatus = currentStatus ? nextStatus[currentStatus] || "P" : "P";
    setPendingEdits((prev) => ({ ...prev, [editKey]: newStatus }));
  };

  const handleToggleEditMode = () => {
    if (isSuspended) return;
    if (!isEditMode) {
      setIsEditMode(true);
      return;
    }
    if (pendingEditCount > 0) {
      setIsConfirmSaveOpen(true);
    } else {
      setIsEditMode(false);
    }
  };

  const handleCommitPendingEdits = async () => {
    if (!supabase || isProcessing || pendingEditCount === 0) return;
    setIsProcessing(true);
    const rows = Object.entries(pendingEdits).map(([key, status]) => {
      const [studentId, date] = key.split("::");
      const existing = sharedRecords.find(
        (r) => r.studentId === studentId && r.date === date && r.classId === academicClass.id
      );
      return {
        studentId,
        date,
        status,
        note: existing?.note,
        documentUrl: existing?.documentUrl,
      };
    });

    try {
      if (!isOnline) {
        await queueAttendanceOffline(rows, "regular");
        setPendingEdits({});
        setIsConfirmSaveOpen(false);
        setIsEditMode(false);
        setSaveSuccessMsg(
          `Saved offline (${rows.length} change(s)) — will sync when online.`
        );
        setTimeout(() => setSaveSuccessMsg(null), 3500);
        return;
      }

      await saveAttendance(supabase, academicClass.id, rows);
      const uniqueDates = Array.from(new Set(rows.map((r) => r.date)));
      for (const d of uniqueDates) {
        if (!sessionTypes[d]) {
          await upsertSession(supabase, academicClass.id, d, "regular");
        }
      }
      await refreshAttendance();
      setPendingEdits({});
      setIsConfirmSaveOpen(false);
      setIsEditMode(false);
      setSaveSuccessMsg(`Saved ${rows.length} attendance change(s).`);
      setTimeout(() => setSaveSuccessMsg(null), 3500);
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        await queueAttendanceOffline(rows, "regular");
        setPendingEdits({});
        setIsConfirmSaveOpen(false);
        setIsEditMode(false);
        setSaveSuccessMsg(
          `Saved offline (${rows.length} change(s)) — will sync when online.`
        );
        setTimeout(() => setSaveSuccessMsg(null), 3500);
      } else {
        alert(err instanceof Error ? err.message : "Failed to save attendance changes");
      }
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDiscardPendingEdits = () => {
    setPendingEdits({});
    setIsConfirmSaveOpen(false);
    setIsEditMode(false);
  };

  // Guard Android Back button when table Edit Mode has unsaved attendance changes
  useEffect(() => {
    if (!isEditMode || pendingEditCount === 0) return;
    return registerBackButtonGuard(() => {
      if (isConfirmSaveOpen) {
        setIsConfirmSaveOpen(false);
        return true;
      }
      setIsConfirmSaveOpen(true);
      return true;
    });
  }, [isEditMode, pendingEditCount, isConfirmSaveOpen]);

  const blankActiveStudentsForSelectedDate = sharedStudents.filter((s) => {
    if (s.isDropped) return false;
    return !sharedRecords.some(
      (r) => r.studentId === s.id && r.date === selectedDate && r.classId === academicClass.id
    );
  });

  const handleMarkAllBlankAsAbsent = async () => {
    if (!supabase || isProcessing || isSuspended) return;
    if (isSessionExemptFromFDA(activeSessionType)) return;
    if (blankActiveStudentsForSelectedDate.length === 0) return;

    const rows = blankActiveStudentsForSelectedDate.map((s) => ({
      studentId: s.id,
      date: selectedDate,
      status: "A" as AttendanceStatus,
    }));

    setIsProcessing(true);
    try {
      if (!isOnline) {
        await queueAttendanceOffline(rows, "regular");
        setIsConfirmMarkBlankAbsentOpen(false);
        setSaveSuccessMsg(
          `Saved offline (${rows.length} absent cell(s)) — will sync when online.`
        );
        setTimeout(() => setSaveSuccessMsg(null), 3500);
        return;
      }

      await saveAttendance(supabase, academicClass.id, rows);
      if (!sessionTypes[selectedDate]) {
        await upsertSession(supabase, academicClass.id, selectedDate, "regular");
      }
      await refreshAttendance();
      setIsConfirmMarkBlankAbsentOpen(false);
      setSaveSuccessMsg(
        `Marked ${blankActiveStudentsForSelectedDate.length} blank cell(s) as Absent for ${selectedDate}.`
      );
      setTimeout(() => setSaveSuccessMsg(null), 3500);
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        await queueAttendanceOffline(rows, "regular");
        setIsConfirmMarkBlankAbsentOpen(false);
        setSaveSuccessMsg(
          `Saved offline (${rows.length} absent cell(s)) — will sync when online.`
        );
        setTimeout(() => setSaveSuccessMsg(null), 3500);
      } else {
        alert(err instanceof Error ? err.message : "Failed to mark blank cells as absent");
      }
    } finally {
      setIsProcessing(false);
    }
  };

  // Switch session type classification for selected date
  const handleSetSessionType = async (type: SessionType) => {
    if (isSuspended) {
      alert("Restricted Account: Suspended faculty members cannot change session classification.");
      return;
    }
    if (!selectedDate) {
      alert("Please select a session date first.");
      return;
    }

    // Optimistically update shared sessions so the UI updates immediately
    const existingIndex = sharedSessions.findIndex((s) => s.date === selectedDate);
    const updatedSessions =
      existingIndex >= 0
        ? sharedSessions.map((s, idx) => (idx === existingIndex ? { ...s, type } : s))
        : [
            ...sharedSessions,
            {
              id: `session_${academicClass.id}_${selectedDate}`,
              classId: academicClass.id,
              date: selectedDate,
              type,
              createdAt: selectedDate,
            },
          ];
    onSessionsChange(updatedSessions);

    if (!supabase) return;
    setIsProcessing(true);
    try {
      await upsertSession(supabase, academicClass.id, selectedDate, type);
      await refreshAttendance();
      const label = SESSION_TYPE_CONFIG[type]?.label || type;
      setSaveSuccessMsg(`Session for ${selectedDate} set to ${label}.`);
      setTimeout(() => setSaveSuccessMsg(null), 3000);
    } catch (err) {
      await refreshAttendance();
      alert(err instanceof Error ? err.message : "Failed to update session type");
    } finally {
      setIsProcessing(false);
    }
  };

  // Add custom date (e.g. make-up class or institutional date)
  const handleAddCustomDate = async () => {
    if (isSuspended) {
      alert("Restricted Account: Suspended faculty members cannot add session dates.");
      return;
    }
    if (!newCustomDate || !supabase || isProcessing) return;

    setIsProcessing(true);
    try {
      await upsertSession(supabase, academicClass.id, newCustomDate, newCustomType);
      await refreshAttendance();
      setSelectedDate(newCustomDate);
      setIsAddDateModalOpen(false);
      setNewCustomDate("");
      setSaveSuccessMsg(`Session date ${newCustomDate} (${newCustomType}) added.`);
      setTimeout(() => setSaveSuccessMsg(null), 3000);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to add date");
    } finally {
      setIsProcessing(false);
    }
  };

  // Auto-generate session dates from custom range selected in modal
  const handleGenerateSessions = async (dates: string[]) => {
    if (isSuspended) {
      alert("Restricted Account: Suspended faculty members cannot generate session dates.");
      return;
    }
    if (!supabase || isProcessing) return;

    setIsProcessing(true);
    try {
      await Promise.all(
        dates.map((d) => upsertSession(supabase, academicClass.id, d, "regular"))
      );
      await refreshAttendance();
      if (dates.length > 0 && !dates.includes(selectedDate)) {
        setSelectedDate(dates[0]);
      }
      setSaveSuccessMsg(`Generated ${dates.length} class session dates.`);
      setTimeout(() => setSaveSuccessMsg(null), 3500);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to generate dates");
    } finally {
      setIsProcessing(false);
    }
  };

  // Compute stats for selected date
  const recordsForDate = sharedRecords.filter(
    (r) => r.classId === academicClass.id && r.date === selectedDate
  );
  const presentCount = recordsForDate.filter((r) => r.status === "P").length;
  const lateCount = recordsForDate.filter((r) => r.status === "L").length;
  const excusedCount = recordsForDate.filter((r) => r.status === "E").length;
  const absentCount = recordsForDate.filter((r) => r.status === "A").length;

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {saveSuccessMsg && (
        <div className="flex items-center gap-2 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold shadow-xs animate-in slide-in-from-top-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{saveSuccessMsg}</span>
        </div>
      )}

      {/* Primary Toolbar & Action Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-3xl bg-zinc-50 border border-zinc-200/80">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[#7C1D26] whitespace-nowrap">
              Attendance Management
            </span>
            <span className="text-[10px] font-mono bg-zinc-200/80 text-zinc-700 px-2 py-0.5 rounded font-semibold whitespace-nowrap">
              3 Late = 1 Absence Policy
            </span>
          </div>
          <h2 className="text-lg font-bold text-zinc-950 mt-0.5">
            Master Attendance Sheet & Session Engine
          </h2>
          <p className="text-xs text-zinc-500">
            Automated session date generator, excuse resolution queue, and single-key roll-call.
          </p>
        </div>

        {/* Action Trigger Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Excuse Slips Queue Button */}
          <button
            onClick={() => {
              if (!isOnline) {
                showOnlineOnlyAlert("Resolving excuse slips");
                return;
              }
              setIsExcuseModalOpen(true);
            }}
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-white border border-zinc-200 hover:border-[#7C1D26]/40 hover:bg-zinc-50 text-zinc-800 text-xs font-bold shadow-xs transition cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4 text-[#7C1D26]" />
            <span>Excuse Slips</span>
            {pendingExcuseCount > 0 ? (
              <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white font-mono text-[10px] font-black">
                {pendingExcuseCount}
              </span>
            ) : (
              <span className="text-zinc-400 text-[10px] font-normal">0 pending</span>
            )}
          </button>

          {/* Rapid Roll-Call Launcher */}
          <button
            onClick={handleOpenRollCallPrompt}
            disabled={isSuspended}
            title={isSuspended ? "Account restricted: Cannot launch roll-call" : undefined}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[#7C1D26] text-white text-xs font-bold shadow-md shadow-[#7C1D26]/20 transition ${
              isSuspended ? "opacity-40 cursor-not-allowed" : "hover:bg-[#5E141B] cursor-pointer"
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>Launch Rapid Roll-Call</span>
          </button>
        </div>
      </div>

      {/* Discrepancy Alert for Selected Session */}
      {discrepanciesForDate.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs shadow-xs animate-in fade-in">
          <div className="flex items-start sm:items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
            <span className="font-semibold min-w-0 break-words">
              Cross-Module Conflict on {selectedDate}: {discrepanciesForDate[0].message}
            </span>
          </div>
          <span className="text-[10px] uppercase font-bold text-amber-700 bg-amber-100/80 px-2 py-0.5 rounded whitespace-nowrap self-start sm:self-auto shrink-0">
            Review Status
          </span>
        </div>
      )}

      {/* Session Controls, Date Picker & Classification Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-4 rounded-2xl bg-white border border-zinc-200 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-700 mr-1">
            <Calendar className="w-4 h-4 text-[#7C1D26]" />
            <span>Active Session Date:</span>
          </div>
          <select
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-3 py-1.5 rounded-xl border border-zinc-200 text-xs font-mono font-bold text-zinc-800 bg-zinc-50 focus:outline-none focus:ring-2 focus:ring-[#7C1D26] cursor-pointer"
          >
            {sessionDates.length === 0 && (
              <option value={selectedDate}>{selectedDate} (No sessions)</option>
            )}
            {sessionDates.map((d) => (
              <option key={d} value={d}>
                {d} {d === "2026-10-16" ? "(Today)" : ""} - ({sessionTypes[d] || "regular"})
              </option>
            ))}
          </select>

          {/* Redesigned Session Classification Selector */}
          <div ref={sessionDropdownRef} className="relative">
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-zinc-400 font-medium hidden sm:inline">Type:</span>
              <button
                type="button"
                onClick={() => {
                  if (!isSuspended) setIsSessionDropdownOpen(!isSessionDropdownOpen);
                }}
                disabled={isSuspended}
                aria-expanded={isSessionDropdownOpen}
                aria-haspopup="listbox"
                className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-semibold transition shadow-2xs ${
                  isSuspended
                    ? "opacity-60 cursor-not-allowed bg-zinc-50 border-zinc-200 text-zinc-500"
                    : `hover:bg-zinc-50 cursor-pointer ${
                        SESSION_TYPE_CONFIG[activeSessionType]?.badgeClass || "bg-zinc-50 border-zinc-200 text-zinc-800"
                      }`
                }`}
                title={
                  isSuspended
                    ? "Account restricted"
                    : `Session Type: ${SESSION_TYPE_CONFIG[activeSessionType]?.label || "Regular Session"}. Click to change.`
                }
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    SESSION_TYPE_CONFIG[activeSessionType]?.dotClass || "bg-zinc-800"
                  }`}
                />
                <span className="font-semibold">
                  {SESSION_TYPE_CONFIG[activeSessionType]?.label || "Regular Session"}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-zinc-400 transition-transform duration-200 ${
                    isSessionDropdownOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
            </div>

            {/* Dropdown Menu */}
            {isSessionDropdownOpen && (
              <div
                role="listbox"
                className="absolute top-full left-0 mt-1.5 w-72 bg-white rounded-2xl border border-zinc-200 shadow-2xl p-1.5 z-50 space-y-1 animate-in fade-in zoom-in-95 duration-150 ring-1 ring-black/5"
              >
                <div className="px-2.5 py-1.5 text-[10px] font-bold text-zinc-400 uppercase tracking-wider border-b border-zinc-100 flex items-center justify-between">
                  <span>Session Classification</span>
                  <span className="font-mono text-zinc-500 font-semibold">{selectedDate}</span>
                </div>

                {(Object.keys(SESSION_TYPE_CONFIG) as SessionType[]).map((typeKey) => {
                  const item = SESSION_TYPE_CONFIG[typeKey];
                  const isSelected = activeSessionType === typeKey;

                  return (
                    <button
                      key={typeKey}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => {
                        void handleSetSessionType(typeKey);
                        setIsSessionDropdownOpen(false);
                      }}
                      className={`w-full text-left p-2.5 rounded-xl transition flex items-start justify-between gap-2 cursor-pointer ${
                        isSelected
                          ? "bg-zinc-100/90 text-zinc-950 font-bold"
                          : "hover:bg-zinc-50 text-zinc-700"
                      }`}
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${item.dotClass}`} />
                          <span className="text-xs font-semibold">{item.label}</span>
                          {item.isExempt && (
                            <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-emerald-100 text-emerald-800">
                              FDA Exempt
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-zinc-500 font-normal leading-tight">
                          {item.description}
                        </p>
                      </div>
                      {isSelected && (
                        <Check className="w-4 h-4 text-[#7C1D26] shrink-0 mt-0.5" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Add Date / Auto Generate Buttons */}
          <button
            onClick={() => {
              if (isSuspended) return;
              setIsAddDateModalOpen(true);
            }}
            disabled={isSuspended}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-zinc-200 text-zinc-700 text-xs font-semibold transition ${
              isSuspended ? "opacity-40 cursor-not-allowed" : "hover:bg-zinc-100 cursor-pointer"
            }`}
            title={isSuspended ? "Account restricted: Cannot add dates" : "Add Make-up class date"}
          >
            <Plus className="w-3.5 h-3.5 text-[#7C1D26]" />
            <span>Add Date</span>
          </button>

          <button
            onClick={() => {
              if (isSuspended) return;
              setIsGenerateDatesModalOpen(true);
            }}
            disabled={isSuspended}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-200 text-zinc-700 text-xs font-semibold transition ${
              isSuspended ? "opacity-40 cursor-not-allowed" : "hover:bg-zinc-100 cursor-pointer"
            }`}
            title={isSuspended ? "Account restricted: Cannot generate dates" : "Select date range to auto-generate class sessions"}
          >
            <CalendarDays className="w-3.5 h-3.5 text-zinc-500" />
            <span>Generate Dates</span>
          </button>

          {!isSuspended && sessionDates.length > 0 && (
            <button
              type="button"
              onClick={handleToggleEditMode}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
                isEditMode
                  ? "bg-amber-100 border-amber-300 text-amber-900"
                  : "bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-100"
              }`}
            >
              {isEditMode ? (
                <>
                  <Save className="w-3.5 h-3.5 text-amber-800" />
                  <span>
                    {pendingEditCount > 0
                      ? `Save / Exit Edit (${pendingEditCount})`
                      : "Exit Edit Mode"}
                  </span>
                </>
              ) : (
                <>
                  <Pencil className="w-3.5 h-3.5 text-[#7C1D26]" />
                  <span>Edit Mode</span>
                </>
              )}
            </button>
          )}

          {!isSuspended &&
            sessionDates.length > 0 &&
            !isSessionExemptFromFDA(activeSessionType) &&
            blankActiveStudentsForSelectedDate.length > 0 && (
              <button
                type="button"
                onClick={() => setIsConfirmMarkBlankAbsentOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-semibold transition cursor-pointer"
                title={`Mark ${blankActiveStudentsForSelectedDate.length} unmarked active students as Absent on ${selectedDate}`}
              >
                <UserX className="w-3.5 h-3.5 text-rose-600" />
                <span>Mark Blank Absent ({blankActiveStudentsForSelectedDate.length})</span>
              </button>
            )}
        </div>

        {/* Sort, Filter & Search */}
        <StudentListControls
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          sortBy={sortBy}
          onSortChange={setSortBy}
          filterBy={filterBy}
          onFilterChange={setFilterBy}
          placeholder="Search student or ID..."
        />
      </div>

      {/* Date Metrics Pill Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="p-3.5 rounded-2xl bg-white border border-zinc-200 shadow-xs">
          <span className="text-[10px] uppercase font-bold text-zinc-400">Class Enrolled</span>
          <p className="text-xl font-bold text-zinc-900 mt-0.5">{sharedStudents.length} Students</p>
        </div>
        <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase font-bold text-emerald-800">Present (P)</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          </div>
          <p className="text-xl font-bold text-emerald-900 mt-0.5">{presentCount}</p>
        </div>
        <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase font-bold text-amber-800">Late (L)</span>
            <Clock className="w-3.5 h-3.5 text-amber-600" />
          </div>
          <p className="text-xl font-bold text-amber-900 mt-0.5">{lateCount}</p>
        </div>
        <div className="p-3.5 rounded-2xl bg-blue-50/70 border border-blue-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase font-bold text-blue-800">Excused (E)</span>
            <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
          </div>
          <p className="text-xl font-bold text-blue-900 mt-0.5">{excusedCount}</p>
        </div>
        <div className="p-3.5 rounded-2xl bg-rose-50/70 border border-rose-200 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase font-bold text-rose-800">Absent (A)</span>
            <XCircle className="w-3.5 h-3.5 text-rose-600" />
          </div>
          <p className="text-xl font-bold text-rose-900 mt-0.5">{absentCount}</p>
        </div>
      </div>

      {/* Master Grid Table View (DOCUMENTATION.md § 4.B.TAB 2) */}
      <div className="rounded-3xl border border-zinc-200/80 bg-white overflow-hidden shadow-xs space-y-2">
        {/* Subtle Date Format & Table Status Explainer Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-5 pt-4 pb-1 text-xs text-zinc-500">
          <span className="text-zinc-400">
            Showing {filteredStudents.length} students · {sessionDates.length} recorded session dates
          </span>
          <div
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-zinc-50 border border-zinc-200/80 text-[11px] text-zinc-600 font-medium self-start sm:self-auto"
            title="All session columns show dates in Month-Day (MM-DD) format"
          >
            <Info className="w-3.5 h-3.5 text-[#7C1D26] shrink-0" />
            <span>Session column format: <strong className="font-semibold text-zinc-900">Month-Day</strong> (MM-DD)</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-200 bg-zinc-50/80 text-[11px] font-bold text-zinc-500 uppercase tracking-wider">
                <th className="py-3.5 px-4 w-12 text-center">#</th>
                <th className="py-3.5 px-4 w-32 font-mono">Student ID</th>
                <th className="py-3.5 px-4 min-w-[200px]">Student Name</th>
                <th className="py-3.5 px-3 w-28">Program</th>
                {sessionDates.map((date) => {
                  const sType = sessionTypes[date] || "regular";

                  return (
                    <th
                      key={date}
                      onClick={() => setSelectedDate(date)}
                      className={`py-3 px-2 w-28 text-center font-mono cursor-pointer transition select-none hover:bg-zinc-100 ${
                        date === selectedDate ? "bg-[#7C1D26]/10 text-[#7C1D26] ring-1 ring-inset ring-[#7C1D26]/30 font-bold" : ""
                      }`}
                      title={`Date: ${date} (Month-Day: ${date.slice(5)}) · Click to set active session`}
                    >
                      <div className="whitespace-nowrap">{date.slice(5)}</div>
                      {sType !== "regular" && (
                        <span
                          className={`inline-block px-1.5 py-0.2 rounded text-[8px] font-sans font-black uppercase mt-0.5 ${
                            sType === "instructor_absence"
                              ? "bg-[#7C1D26] text-white"
                              : sType === "holiday"
                              ? "bg-amber-100 text-amber-800"
                              : sType === "suspended"
                              ? "bg-blue-100 text-blue-800"
                              : "bg-purple-100 text-purple-800"
                          }`}
                        >
                          {sType === "instructor_absence"
                            ? "Faculty Abs"
                            : sType === "holiday"
                            ? "Holiday"
                            : sType === "suspended"
                            ? "Suspended"
                            : "Make-up"}
                        </span>
                      )}
                      {date === selectedDate && sType === "regular" && (
                        <span className="text-[9px] font-sans font-bold text-[#7C1D26] block">
                          Active
                        </span>
                      )}
                    </th>
                  );
                })}
                <th className="py-3.5 px-3 w-28 text-center">Lates / Abs</th>
                <th className="py-3.5 px-4 w-32 text-center">FDA Standing</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={sessionDates.length + 6} className="py-12 px-4">
                    <EmptyState
                      icon={<Users className="w-6 h-6" />}
                      title="No students on roster"
                      description="Populate your class roster first to start recording attendance."
                    />
                  </td>
                </tr>
              ) : sessionDates.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 px-4">
                    <EmptyState
                      icon={<Calendar className="w-6 h-6" />}
                      title="No session dates generated"
                      description="You need to generate or add class session dates before you can record attendance."
                      action={
                        <button
                          onClick={() => {
                            if (!isSuspended) setIsGenerateDatesModalOpen(true);
                          }}
                          className="px-4 py-2 rounded-xl bg-[#7C1D26] text-white text-xs font-semibold hover:bg-[#5E141B] transition cursor-pointer"
                        >
                          Generate Dates
                        </button>
                      }
                    />
                  </td>
                </tr>
              ) : (
                filteredStudents.map((student, idx) => {
                // Collect attendance records with session types for accurate FDA calculation
                const studentRecords = sessionDates.map((date) => {
                  const rec = sharedRecords.find(
                    (r) =>
                      r.studentId === student.id &&
                      r.date === date &&
                      r.classId === academicClass.id
                  );
                  return {
                    status: rec?.status || ("A" as AttendanceStatus),
                    sessionType: sessionTypes[date] || "regular",
                    recorded: Boolean(rec),
                    documentUrl: rec?.documentUrl,
                    note: rec?.note,
                  };
                });

                // Compute FDA using only recorded sessions
                const validRecordsForFDA = studentRecords
                  .filter((s) => s.recorded)
                  .map((s) => ({ status: s.status, sessionType: s.sessionType }));

                const metrics = calculateEffectiveAbsencesWithSessions(validRecordsForFDA, 4);

                return (
                  <tr
                    key={student.id}
                    className={`transition-colors group ${
                      student.isDropped
                        ? "bg-rose-50/90 hover:bg-rose-100/70 border-l-4 border-l-rose-500"
                        : "hover:bg-zinc-50/70"
                    }`}
                  >
                    {/* Sequence */}
                    <td className="py-3.5 px-4 text-center font-mono font-semibold text-zinc-400">
                      {idx + 1}
                    </td>

                    {/* Student Number */}
                    <td className="py-3.5 px-4 font-mono font-bold text-zinc-700">
                      {student.studentNumber}
                    </td>

                    {/* Student Name */}
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-full bg-zinc-100 border border-zinc-200 overflow-hidden shrink-0 flex items-center justify-center">
                          {student.avatarUrl ? (
                            <img
                              src={student.avatarUrl}
                              alt={student.lastName}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <span className="text-[10px] font-bold text-zinc-500">
                              {student.lastName[0]}
                            </span>
                          )}
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`font-bold ${student.isDropped ? "text-rose-900 line-through" : "text-zinc-900"}`}>
                              {student.lastName}, {student.firstName}{" "}
                              {student.middleInitial || ""}
                            </span>
                            {student.isDropped && (
                              <span
                                className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-200/80 text-rose-900 border border-rose-300"
                                title={student.dropReason ? `Reason: ${student.dropReason}` : "Dropped"}
                              >
                                Dropped
                              </span>
                            )}
                            {!student.userId && (
                              <span
                                className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200/80"
                                title="Unlinked: This student does not have a linked university account yet. Attendance can still be marked and tracked normally."
                              >
                                Unlinked
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Program */}
                    <td className="py-3.5 px-3 text-zinc-600 font-medium">
                      <span title={formatDepartment(student.program, "full") || student.program}>
                        {formatDepartment(student.program, "short") || student.program}
                      </span>{" "}
                      · {student.academicLevel.split(" ")[0]}
                    </td>

                    {/* Dynamic Date Session Cells */}
                    {sessionDates.map((date) => {
                      const rec = sharedRecords.find(
                        (r) =>
                          r.studentId === student.id &&
                          r.date === date &&
                          r.classId === academicClass.id
                      );
                      const sType = sessionTypes[date] || "regular";
                      const isNoClassDay = isSessionExemptFromFDA(sType);

                      // Feature 4: Gray out and lock cells for days marked as "no class"
                      // Crucially preserves existing attendance data in state and UI
                      if (isNoClassDay) {
                        return (
                          <td
                            key={date}
                            className={`py-3 px-2 text-center bg-zinc-100/60 ${
                              date === selectedDate ? "ring-1 ring-inset ring-zinc-300" : ""
                            }`}
                          >
                            <div className="inline-flex flex-col items-center">
                              <button
                                type="button"
                                disabled={true}
                                title={`No class on this day (${SESSION_TYPE_CONFIG[sType]?.label || "No Class"}). Cell is locked to preserve attendance records.`}
                                className="inline-flex items-center justify-center gap-1 w-8 h-8 rounded-xl font-bold font-mono text-xs cursor-not-allowed bg-zinc-200/60 text-zinc-400 border border-zinc-300/80 opacity-75 shadow-2xs"
                              >
                                {rec?.status ? (
                                  <span
                                    className="flex items-center gap-0.5 text-zinc-500 font-semibold"
                                    title={`Preserved attendance: ${rec.status} (${SESSION_TYPE_CONFIG[sType]?.label || "No Class"})`}
                                  >
                                    <Lock className="w-2.5 h-2.5 text-zinc-400 shrink-0" />
                                    <span>{rec.status}</span>
                                  </span>
                                ) : (
                                  <Lock className="w-3 h-3 text-zinc-400" />
                                )}
                              </button>
                              <span className="text-[8px] font-medium text-zinc-400 mt-0.5">
                                No Class
                              </span>
                            </div>
                          </td>
                        );
                      }

                      const editKey = `${student.id}::${date}`;
                      const stagedStatus = pendingEdits[editKey];
                      const displayStatus = stagedStatus ?? rec?.status;
                      const cellDisabled = isSuspended || !isEditMode || Boolean(student.isDropped);

                      return (
                        <td
                          key={date}
                          className={`py-3 px-2 text-center ${
                            date === selectedDate ? "bg-[#7C1D26]/5" : ""
                          }`}
                        >
                          <div className="inline-flex flex-col items-center">
                            <button
                              type="button"
                              disabled={cellDisabled}
                              onClick={() => {
                                if (cellDisabled) return;
                                handleCellToggle(student, date);
                              }}
                              title={
                                student.isDropped
                                  ? "Dropped student: attendance locked"
                                  : isSuspended
                                  ? "Account restricted: Attendance records cannot be edited."
                                  : !isEditMode
                                  ? "Read-only: Click 'Edit Mode' above to modify cells"
                                  : rec?.note
                                  ? `Note: ${rec.note} (Click to toggle)`
                                  : "Click to toggle (P -> L -> E -> A)"
                              }
                              className={`inline-flex items-center justify-center w-8 h-8 rounded-xl font-bold font-mono text-xs transition shadow-xs ${
                                cellDisabled ? "cursor-default opacity-85" : "cursor-pointer"
                              } ${stagedStatus ? "ring-2 ring-amber-400" : ""} ${
                                displayStatus === "P"
                                  ? `bg-emerald-100 text-emerald-800 border border-emerald-300 ${!cellDisabled ? "hover:bg-emerald-200" : ""}`
                                  : displayStatus === "L"
                                  ? `bg-amber-100 text-amber-800 border border-amber-300 ${!cellDisabled ? "hover:bg-amber-200" : ""}`
                                  : displayStatus === "E"
                                  ? `bg-blue-100 text-blue-800 border border-blue-300 ${!cellDisabled ? "hover:bg-blue-200" : ""}`
                                  : displayStatus === "A"
                                  ? `bg-rose-100 text-rose-800 border border-rose-300 ${!cellDisabled ? "hover:bg-rose-200" : ""}`
                                  : `bg-zinc-100 text-zinc-400 border border-zinc-200 ${!cellDisabled ? "hover:bg-zinc-200" : ""}`
                              }`}
                            >
                              {displayStatus || "--"}
                            </button>

                            {/* Indicators: Note or Attached Medical Document */}
                            <div className="flex items-center gap-1 mt-0.5">
                              {rec?.documentUrl && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDocLoadError(false);
                                    setPreviewDocUrl(rec.documentUrl || null);
                                  }}
                                  className="text-blue-600 hover:text-blue-800 transition"
                                  title="View approved medical certificate"
                                >
                                  <FileText className="w-3 h-3" />
                                </button>
                              )}
                              {rec?.note && !rec.documentUrl && (
                                <div
                                  className="w-1.5 h-1.5 rounded-full bg-[#7C1D26]"
                                  title={rec.note}
                                />
                              )}
                            </div>
                          </div>
                        </td>
                      );
                    })}

                    {/* Total Lates & Effective Absences */}
                    <td className="py-3.5 px-3 text-center font-mono text-zinc-700">
                      <span>{metrics.late}L</span>
                      <span className="mx-1 text-zinc-300">/</span>
                      <span className="font-bold text-[#7C1D26]">
                        {metrics.effectiveAbsences}A
                      </span>
                    </td>

                    {/* FDA Status Badge */}
                    <td className="py-3.5 px-4 text-center">
                      {metrics.isFDA ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-rose-100 text-rose-800 border border-rose-300">
                          <AlertTriangle className="w-3 h-3 text-rose-600" />
                          <span>FDA RISK</span>
                        </span>
                      ) : metrics.isWarning ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                          <Clock className="w-3 h-3 text-amber-600" />
                          <span>NEAR LIMIT</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                          <Check className="w-3 h-3 text-emerald-600" />
                          <span>SAFE</span>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirm Save Attendance Edits Modal */}
      {isConfirmSaveOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-zinc-950/70 backdrop-blur-md">
          <div className="w-full max-w-lg bg-white rounded-3xl p-6 shadow-2xl border border-zinc-200 space-y-4">
            <h3 className="text-base font-bold text-zinc-950">
              Confirm Attendance Changes ({pendingEditCount})
            </h3>
            <p className="text-xs text-zinc-500">
              Review the attendance edits you made before saving them to the class record.
            </p>
            <div className="max-h-56 overflow-y-auto rounded-2xl border border-zinc-200 divide-y divide-zinc-100 text-xs">
              {Object.entries(pendingEdits).map(([key, nextStatus]) => {
                const [studentId, date] = key.split("::");
                const st = sharedStudents.find((s) => s.id === studentId);
                const prevRec = sharedRecords.find(
                  (r) => r.studentId === studentId && r.date === date && r.classId === academicClass.id
                );
                return (
                  <div key={key} className="px-3.5 py-2 flex items-center justify-between gap-2">
                    <span className="font-semibold text-zinc-800 truncate">
                      {st ? `${st.lastName}, ${st.firstName}` : studentId} ·{" "}
                      <span className="font-mono text-zinc-500">{date}</span>
                    </span>
                    <span className="font-mono font-bold text-[#7C1D26] shrink-0">
                      {prevRec?.status || "--"} → {nextStatus}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-zinc-100">
              <button
                type="button"
                onClick={() => setIsConfirmSaveOpen(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-zinc-600 hover:bg-zinc-100 cursor-pointer"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={handleDiscardPendingEdits}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 cursor-pointer"
              >
                Discard Changes
              </button>
              <button
                type="button"
                disabled={isProcessing}
                onClick={handleCommitPendingEdits}
                className="px-4 py-2 rounded-xl bg-[#7C1D26] hover:bg-[#5E141B] text-white text-xs font-bold cursor-pointer"
              >
                {isProcessing ? "Saving..." : "Confirm & Save"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Mark All Blank Cells as Absent Modal */}
      {isConfirmMarkBlankAbsentOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-zinc-950/70 backdrop-blur-md">
          <div className="w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl border border-zinc-200 space-y-4">
            <h3 className="text-base font-bold text-zinc-950">
              Mark All Blank Cells as Absent?
            </h3>
            <p className="text-xs text-zinc-600">
              This will mark <strong>{blankActiveStudentsForSelectedDate.length}</strong> unmarked
              active student(s) as <strong>Absent (A)</strong> for{" "}
              <span className="font-mono font-bold text-[#7C1D26]">{selectedDate}</span>.
              Dropped students are excluded.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsConfirmMarkBlankAbsentOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-zinc-600 hover:bg-zinc-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isProcessing}
                onClick={handleMarkAllBlankAsAbsent}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
              >
                {isProcessing ? "Updating..." : "Confirm Mark Absent"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pre-Roll-Call "For what date?" Prompt Modal */}
      {isRollCallDatePromptOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-zinc-950/70 backdrop-blur-md">
          <div className="w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl border border-zinc-200 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <h3 className="text-base font-bold text-zinc-950 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[#7C1D26]" />
                <span>For what date?</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsRollCallDatePromptOpen(false)}
                className="p-1 rounded-lg hover:bg-zinc-100 text-zinc-400 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-600">
              {hasClassToday
                ? `This class meets today (${todayDayName}). Defaulting to today's date.`
                : `No scheduled class today (${todayDayName}). Please select the session date for roll-call.`}
            </p>
            <div className="space-y-2">
              <input
                type="date"
                value={rollCallDate}
                onChange={(e) => setRollCallDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-xs font-mono font-bold text-zinc-900 focus:outline-none focus:ring-2 focus:ring-[#7C1D26]/30"
              />
              {sessionDates.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {sessionDates.slice(-5).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setRollCallDate(d)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold border cursor-pointer ${
                        rollCallDate === d
                          ? "bg-[#7C1D26] text-white border-[#7C1D26]"
                          : "bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-100">
              <button
                type="button"
                onClick={() => setIsRollCallDatePromptOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-zinc-600 hover:bg-zinc-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!rollCallDate}
                onClick={() => {
                  setSelectedDate(rollCallDate);
                  setIsRollCallDatePromptOpen(false);
                  setIsRollCallOpen(true);
                }}
                className="px-4 py-2 rounded-xl bg-[#7C1D26] hover:bg-[#5E141B] disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
              >
                Start Roll-Call
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rapid Roll-Call Inline Glass Spotlight Overlay Modal */}
      {isRollCallOpen && (
        <RapidRollCallOverlay
          key={`${academicClass.id}-${rollCallDate || selectedDate}`}
          isOpen={isRollCallOpen}
          onClose={() => setIsRollCallOpen(false)}
          onSave={handleSaveRollCall}
          students={sharedStudents}
          classId={academicClass.id}
          courseCode={academicClass.courseCode}
          section={academicClass.section}
          date={rollCallDate || selectedDate}
        />
      )}

      {/* Excuse Slip Resolution Modal */}
      <ExcuseSlipResolutionModal
        isOpen={isExcuseModalOpen}
        onClose={() => setIsExcuseModalOpen(false)}
        classId={academicClass.id}
        requests={sharedExcuseRequests}
        attendanceRecords={sharedRecords}
        onRefresh={refreshAttendance}
        isRestricted={isSuspended}
      />

      {/* Add Custom Make-up / Session Date Modal */}
      {isAddDateModalOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-zinc-950/70 backdrop-blur-md animate-in fade-in">
          <div className="w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl border border-zinc-200 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-zinc-950">Add Session Date</h3>
              <button
                onClick={() => setIsAddDateModalOpen(false)}
                className="p-1 text-zinc-400 hover:text-zinc-700 rounded-lg hover:bg-zinc-100 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-zinc-700 block mb-1">
                  Select Date (YYYY-MM-DD):
                </label>
                <input
                  type="date"
                  value={newCustomDate}
                  onChange={(e) => setNewCustomDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 text-xs bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26]"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-zinc-700 block mb-1">
                  Session Type:
                </label>
                <select
                  value={newCustomType}
                  onChange={(e) => setNewCustomType(e.target.value as SessionType)}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 text-xs bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26]"
                >
                  <option value="makeup">Make-up Class</option>
                  <option value="regular">Regular Class</option>
                  <option value="holiday">Holiday</option>
                  <option value="suspended">Suspended (Weather/Institutional)</option>
                  <option value="instructor_absence">Faculty Self-Absence</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-zinc-100">
              <button
                type="button"
                onClick={() => setIsAddDateModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-zinc-600 hover:bg-zinc-100 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleAddCustomDate}
                disabled={!newCustomDate}
                className="px-4 py-2 rounded-xl bg-[#7C1D26] hover:bg-[#5E141B] text-white text-xs font-semibold shadow-xs disabled:opacity-40 transition cursor-pointer"
              >
                Add Session Date
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Document Preview Modal */}
      {previewDocUrl && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-6 bg-zinc-950/80 backdrop-blur-md animate-in fade-in">
          <div className="w-full max-w-xl bg-white rounded-3xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#7C1D26]" />
                <span>Verified Excuse Document</span>
              </h3>
              <button
                onClick={() => {
                  setPreviewDocUrl(null);
                  setDocLoadError(false);
                }}
                className="p-1 rounded-lg hover:bg-zinc-100 text-zinc-500 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="rounded-2xl overflow-hidden border border-zinc-200 bg-zinc-100 min-h-[250px] max-h-[60vh] flex items-center justify-center p-2">
              {docLoadError ? (
                <div className="flex flex-col items-center justify-center py-10 px-4 text-center">
                  <div className="w-12 h-12 rounded-full bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 mb-3">
                    <FileText className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-semibold text-zinc-800">Unable to load document</p>
                  <p className="text-xs text-zinc-500 mt-1 max-w-xs">
                    The document file could not be retrieved from storage or is no longer available.
                  </p>
                </div>
              ) : previewDocUrl.toLowerCase().endsWith(".pdf") || previewDocUrl.includes("application/pdf") || previewDocUrl.startsWith("data:application/pdf") ? (
                <iframe
                  src={previewDocUrl}
                  title="Excuse Document PDF"
                  className="w-full h-[60vh] border-0 rounded-2xl"
                  onError={() => setDocLoadError(true)}
                />
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={previewDocUrl}
                  alt="Document preview"
                  className="w-full h-auto max-h-[60vh] object-contain rounded-xl"
                  onError={() => setDocLoadError(true)}
                />
              )}
            </div>
            <div className="flex items-center justify-end pt-2">
              <button
                onClick={() => {
                  setPreviewDocUrl(null);
                  setDocLoadError(false);
                }}
                className="px-5 py-2.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition cursor-pointer"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Generate Semester Sessions Modal with Custom Date Range */}
      <GenerateSessionsModal
        isOpen={isGenerateDatesModalOpen}
        onClose={() => setIsGenerateDatesModalOpen(false)}
        academicClass={academicClass}
        onGenerate={handleGenerateSessions}
      />
    </div>
  );
}
