"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/features/auth/auth-context";
import type {
  AcademicClass,
  AttendanceRecord,
  ClassSession,
  ExcuseRequest,
  GradeItem,
  JoinRequest,
  RosterStudent,
  StudentGrade,
} from "@/types";
import { formatTime12Hour } from "@/lib/schedule/timetable-engine";
import { listRoster, listJoinRequests } from "@/lib/data/roster";
import { listAttendance, listSessions, listExcuses } from "@/lib/data/attendance";
import { listGradeItems, listStudentGrades } from "@/lib/data/grades";
import { downloadExcelWorkbook } from "@/lib/export/excel-export";
import { detectCrossModuleDiscrepancies } from "@/lib/sync/cross-module-sync";
import { appCache } from "@/lib/cache/data-cache";
import { ClassRosterTable } from "./class-roster-table";
import { ClassAttendanceSheet } from "./class-attendance-sheet";
import { ClassGradesMatrix } from "./class-grades-matrix";
import {
  CheckCircle2,
  Copy,
  Check,
  Calendar,
  Clock,
  MapPin,
  Download,
  AlertTriangle,
  Lock,
  Trash2,
} from "lucide-react";
import { DeleteClassModal } from "./delete-class-modal";

export type WorkspaceTab = "roster" | "attendance" | "grades" | "notes";

interface ClassWorkspaceProps {
  academicClass: AcademicClass;
  activeTab: WorkspaceTab;
  autoLaunchRollCall?: boolean;
  autoLaunchGradingToday?: boolean;
  onDeleteClass?: (classId: string) => Promise<void>;
}

const emptySubscribe = () => () => {};

/** Local-time ISO date (YYYY-MM-DD) */
function toLocalISODate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function ClassWorkspace({
  academicClass,
  activeTab,
  autoLaunchRollCall = false,
  autoLaunchGradingToday = false,
  onDeleteClass,
}: ClassWorkspaceProps) {
  const { supabase, currentUser } = useAuth();
  const [copiedCode, setCopiedCode] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  // ============================================================
  // UNIFIED CROSS-MODULE STATE (Milestone 9: Smart Sync)
  // Shared across Master Roster, Attendance Tab 2, and Grades Tab 3
  // ============================================================
  const [students, setStudents] = useState<RosterStudent[]>([]);
  const [joinRequests, setJoinRequests] = useState<JoinRequest[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [sessions, setSessions] = useState<ClassSession[]>([]);
  const [gradeItems, setGradeItems] = useState<GradeItem[]>([]);
  const [studentGrades, setStudentGrades] = useState<StudentGrade[]>([]);
  const [excuseRequests, setExcuseRequests] = useState<ExcuseRequest[]>([]);

  const today = isMounted ? new Date() : null;
  const todayIso = today ? toLocalISODate(today) : "";

  // Load all class data from Supabase
  useEffect(() => {
    if (!supabase || !academicClass.id) return;

    let cancelled = false;
    const cacheKey = `workspace_bundle_${academicClass.id}`;

    void (async () => {
      // SWR: serve instantly from cache if available to eliminate blank loading screens
      const cached = appCache.get<{
        students: RosterStudent[];
        joinRequests: JoinRequest[];
        attendanceRecords: AttendanceRecord[];
        sessions: ClassSession[];
        gradeItems: GradeItem[];
        studentGrades: StudentGrade[];
        excuseRequests: ExcuseRequest[];
      }>(cacheKey);

      if (cached) {
        setStudents(cached.students);
        setJoinRequests(cached.joinRequests);
        setAttendanceRecords(cached.attendanceRecords);
        setSessions(cached.sessions);
        setGradeItems(cached.gradeItems);
        setStudentGrades(cached.studentGrades);
        setExcuseRequests(cached.excuseRequests);
        setIsLoading(false);
      } else {
        setIsLoading(true);
      }
      setError(null);
      try {
        const [
          rosterData,
          requestsData,
          attendanceData,
          sessionsData,
          gradesItemsData,
          gradesData,
          excusesData,
        ] = await Promise.all([
          listRoster(supabase, academicClass.id),
          listJoinRequests(supabase, academicClass.id),
          listAttendance(supabase, academicClass.id),
          listSessions(supabase, academicClass.id),
          listGradeItems(supabase, academicClass.id),
          listStudentGrades(supabase, academicClass.id),
          listExcuses(supabase, academicClass.id),
        ]);

        if (cancelled) return;

        setStudents(rosterData);
        setJoinRequests(requestsData);
        setAttendanceRecords(attendanceData);
        setSessions(sessionsData);
        setGradeItems(gradesItemsData);
        setStudentGrades(gradesData);
        setExcuseRequests(excusesData);

        appCache.set(
          cacheKey,
          {
            students: rosterData,
            joinRequests: requestsData,
            attendanceRecords: attendanceData,
            sessions: sessionsData,
            gradeItems: gradesItemsData,
            studentGrades: gradesData,
            excuseRequests: excusesData,
          },
          60_000,
          [`class-${academicClass.id}`, "grades", "attendance", "roster"]
        );
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load class data");
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [supabase, academicClass.id]);

  // Cross-Module Discrepancy Detection (Scenario A/B verification)
  const discrepancies = detectCrossModuleDiscrepancies({
    date: todayIso, // Check current session
    students,
    attendanceRecords,
    gradeItems,
    studentGrades,
  });

  const handleCopyCode = () => {
    navigator.clipboard.writeText(academicClass.joinCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  // Scenario B: Handle auto-generation of attendance from recorded grades
  const handleAttendanceAutoGenerated = (
    newRecords: AttendanceRecord[],
    createdSession?: ClassSession
  ) => {
    appCache.invalidateTag(`class-${academicClass.id}`);
    // 1. Merge new attendance records
    setAttendanceRecords((prev) => {
      const newKeys = new Set(newRecords.map((r) => `${r.studentId}_${r.date}`));
      const remaining = prev.filter(
        (r) => !newKeys.has(`${r.studentId}_${r.date}`)
      );
      return [...remaining, ...newRecords];
    });

    // 2. Ensure session date is recorded
    if (createdSession) {
      setSessions((prev) => {
        const exists = prev.some((s) => s.date === createdSession.date);
        if (!exists) return [...prev, createdSession].sort((a, b) => a.date.localeCompare(b.date));
        return prev;
      });
    }

    setToastMessage(
      `Smart Cross-Module Sync: Today's attendance (${createdSession?.date || todayIso}) automatically generated and synchronized with Tab 2.`
    );
    setTimeout(() => setToastMessage(null), 5000);
  };

  // Multi-Sheet Institutional Excel (.xlsx / SpreadsheetML) Export
  const handleExportWorkbook = () => {
    const instructorName = currentUser 
      ? `${currentUser.firstName} ${currentUser.lastName}`
      : "Instructor";

    downloadExcelWorkbook(
      {
        courseTitle: academicClass.courseTitle,
        courseCode: academicClass.courseCode,
        section: academicClass.section,
        term: academicClass.term,
        instructorName,
        students,
        sessions,
        attendanceRecords,
        gradeItems,
        studentGrades,
      },
      `${academicClass.courseCode}_${academicClass.section}_Institutional_Record.xls`
    );
    setToastMessage("Institutional workbook generated with Roster, Attendance & Grades.");
    setTimeout(() => setToastMessage(null), 3000);
  };

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-24 space-y-4">
        <div className="w-8 h-8 rounded-full border-4 border-zinc-200 border-t-[#7C1D26] animate-spin" />
        <p className="text-sm font-medium text-zinc-500">Loading class workspace...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 rounded-3xl bg-rose-50 border border-rose-200 text-rose-800 space-y-2">
        <h3 className="font-bold">Error Loading Workspace</h3>
        <p className="text-sm">{error}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMessage && (
        <div
          className="stagger-block flex items-start gap-2 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold shadow-xs animate-in slide-in-from-top-2"
          style={{ "--i": 0 } as React.CSSProperties}
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span className="min-w-0 break-words">{toastMessage}</span>
        </div>
      )}

      {/* Discrepancy Alert Banner */}
      {discrepancies.length > 0 && (
        <div
          className="stagger-block flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 p-3.5 rounded-2xl bg-amber-50/90 border border-amber-200 text-amber-900 text-xs shadow-xs"
          style={{ "--i": 0 } as React.CSSProperties}
        >
          <div className="flex items-start sm:items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
            <span className="font-semibold min-w-0 break-words">
              Cross-Module Audit: {discrepancies.length} attendance vs. grade conflict detected ({discrepancies[0].activityTitle}).
            </span>
          </div>
          <span className="text-[11px] font-mono text-amber-700 bg-amber-100/80 px-2 py-0.5 rounded whitespace-nowrap self-start sm:self-auto shrink-0">
            {discrepancies[0].studentName} (Absent with Score)
          </span>
        </div>
      )}

      {/* Class Identity Header */}
      <div
        className="stagger-block flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 sm:p-6 rounded-3xl glass-card border border-zinc-200/80"
        style={{ "--i": 0 } as React.CSSProperties}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-sm font-mono font-bold text-[#7C1D26] bg-[#7C1D26]/5 px-2.5 py-1 rounded-lg border border-[#7C1D26]/20 whitespace-nowrap">
              {academicClass.courseCode} • {academicClass.section}
            </span>
            <span className="text-[11px] font-semibold uppercase px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-600 border border-zinc-200/80 whitespace-nowrap">
              {academicClass.classType}
            </span>
            <span className="text-xs text-zinc-400 font-medium whitespace-nowrap">
              {academicClass.units} Units • {academicClass.term}
            </span>
          </div>

          <h1 className="text-xl md:text-2xl font-bold text-zinc-950 mt-1.5 tracking-tight">
            {academicClass.courseTitle}
          </h1>

          {/* Schedule Badges */}
          <div className="flex flex-wrap items-center gap-2 md:gap-3 mt-3 text-xs text-zinc-600">
            {academicClass.schedule.map((block, idx) => (
              <div
                key={idx}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-100/80 border border-zinc-200/60 font-medium whitespace-nowrap"
              >
                <Calendar className="w-3 h-3 text-[#7C1D26] shrink-0" />
                <span>{block.dayOfWeek}</span>
                <Clock className="w-3 h-3 text-zinc-400 ml-1 shrink-0" />
                <span>
                  {formatTime12Hour(block.startTime)} - {formatTime12Hour(block.endTime)}
                </span>
                <MapPin className="w-3 h-3 text-zinc-400 ml-1 shrink-0" />
                <span className="text-zinc-800 font-semibold">{block.room}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Join Code & Multi-Sheet Excel Export */}
        <div className="flex flex-col items-start md:items-end justify-center shrink-0 gap-3">
          <div className="flex items-center gap-2">
            <button
              onClick={handleExportWorkbook}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-zinc-200 hover:border-[#7C1D26]/50 hover:bg-zinc-50 text-zinc-700 text-xs font-semibold shadow-xs transition cursor-pointer whitespace-nowrap"
              title="Download institutional multi-sheet Excel (.xlsx)"
            >
              <Download className="w-3.5 h-3.5 text-[#7C1D26] shrink-0" />
              <span>Export Excel Record</span>
            </button>
            {onDeleteClass && (
              <button
                type="button"
                onClick={() => setIsDeleteModalOpen(true)}
                disabled={Boolean(currentUser?.isSuspended)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-zinc-200 hover:border-rose-300 hover:bg-rose-50 text-zinc-600 hover:text-rose-600 text-xs font-semibold shadow-xs transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                title={
                  currentUser?.isSuspended
                    ? "Account is suspended. Cannot delete class."
                    : "Delete this class"
                }
              >
                <Trash2 className="w-3.5 h-3.5 text-zinc-400 hover:text-rose-600 shrink-0" />
                <span>Delete Class</span>
              </button>
            )}
          </div>

          <div>
            <p className="text-[10px] uppercase font-bold text-zinc-400 tracking-wider md:text-right">
              Class Join Code
            </p>
            <div className="flex items-center gap-2 mt-1">
              <span className="font-mono text-lg font-bold text-[#7C1D26] bg-white px-3 py-1.5 rounded-xl border border-zinc-200 shadow-xs tracking-wider whitespace-nowrap">
                {academicClass.joinCode}
              </span>
              <button
                onClick={handleCopyCode}
                className="p-2 rounded-xl bg-white border border-zinc-200 hover:bg-zinc-50 text-zinc-600 transition shadow-xs cursor-pointer shrink-0"
                title="Copy join code"
              >
                {copiedCode ? (
                  <Check className="w-4 h-4 text-emerald-600" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
              </button>
            </div>
            <span className="text-[10px] text-zinc-400 mt-1 block md:text-right">
              Share code with students
            </span>
          </div>
        </div>
      </div>

      {currentUser?.isSuspended && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0 border border-rose-200">
              <Lock className="w-4 h-4" />
            </div>
            <div>
              <span className="font-extrabold uppercase tracking-wider text-[10px] px-2 py-0.5 rounded-full bg-rose-200 text-rose-900 mr-2">
                Class Workspace Locked &bull; Read-Only Mode
              </span>
              <p className="mt-0.5 text-rose-800 text-xs">
                Your faculty account is under administrative suspension. Attendance recording, grade edits, and roster modifications are disabled.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-semibold text-rose-700 shrink-0 hidden sm:inline-block">
            Contact Registrar
          </span>
        </div>
      )}

      {/* Tab Content Panes with Live State Sync — navigation driven by sidebar */}
      <div
        className="stagger-block p-4 md:p-6 rounded-3xl bg-white border border-zinc-200/80 shadow-sm min-h-[400px] min-w-0"
        style={{ "--i": 1 } as React.CSSProperties}
      >
        <div>
          {activeTab === "roster" && (
            <ClassRosterTable
              classId={academicClass.id}
              sharedStudents={students}
              onStudentsChange={setStudents}
              sharedRequests={joinRequests}
              onRequestsChange={setJoinRequests}
              isRestricted={Boolean(currentUser?.isSuspended)}
            />
          )}

          {activeTab === "attendance" && (
            <ClassAttendanceSheet
              academicClass={academicClass}
              autoLaunchRollCall={autoLaunchRollCall && !currentUser?.isSuspended}
              sharedStudents={students}
              sharedRecords={attendanceRecords}
              onRecordsChange={setAttendanceRecords}
              sharedSessions={sessions}
              onSessionsChange={setSessions}
              sharedExcuseRequests={excuseRequests}
              onExcuseRequestsChange={setExcuseRequests}
              gradeItems={gradeItems}
              studentGrades={studentGrades}
              isRestricted={Boolean(currentUser?.isSuspended)}
            />
          )}

          {activeTab === "grades" && (
            <ClassGradesMatrix
              academicClass={academicClass}
              autoLaunchGradingToday={autoLaunchGradingToday && !currentUser?.isSuspended}
              sharedStudents={students}
              todayAttendance={attendanceRecords.filter((a) => a.date === todayIso)}
              allAttendanceRecords={attendanceRecords}
              sharedGradeItems={gradeItems}
              onGradeItemsChange={setGradeItems}
              sharedStudentGrades={studentGrades}
              onStudentGradesChange={setStudentGrades}
              onAttendanceAutoGenerated={handleAttendanceAutoGenerated}
              isRestricted={Boolean(currentUser?.isSuspended)}
            />
          )}

          {activeTab === "notes" && (
            <div className="space-y-4">
              <h3 className="text-base font-bold text-zinc-900 tracking-tight">
                Class Notes & Syllabus
              </h3>
              <p className="text-xs text-zinc-500">
                Instructor notes, lesson outlines, and institutional notices.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Delete Class Safeguard Modal */}
      <DeleteClassModal
        isOpen={isDeleteModalOpen}
        academicClass={academicClass}
        initialStats={{
          enrolledCount: students.length,
          verifiedJoinedCount: students.filter((s) => Boolean(s.userId)).length,
        }}
        onClose={() => setIsDeleteModalOpen(false)}
        onConfirmDelete={async (classId) => {
          if (onDeleteClass) {
            await onDeleteClass(classId);
          }
          setIsDeleteModalOpen(false);
        }}
      />
    </div>
  );
}
