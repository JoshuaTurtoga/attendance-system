"use client";

import React, { useEffect, useState, useCallback, useSyncExternalStore } from "react";
import { useAuth } from "@/features/auth/auth-context";
import { useOffline } from "@/features/offline/offline-context";
import {
  ensureFreshSupabaseSession,
  verifyActiveSessionOnEmptyRead,
} from "@/lib/supabase/session-guard";
import {
  applyOutboxToAttendance,
  applyOutboxToGradeItems,
  applyOutboxToGrades,
  applyOutboxToNotes,
} from "@/lib/offline/conflict-engine";
import {
  isLikelyNetworkError,
  listOutboxForUser,
  loadOfflineSnapshot,
  saveOfflineSnapshot,
} from "@/lib/offline/offline-db";
import { type WorkspaceBundle } from "@/lib/offline/offline-prefetch";
import type {
  AcademicClass,
  AttendanceRecord,
  ClassSession,
  ExcuseRequest,
  GradeItem,
  JoinRequest,
  RosterStudent,
  StudentGrade,
  ClassNote,
} from "@/types";
import { formatTime12Hour } from "@/lib/schedule/timetable-engine";
import { listRoster, listJoinRequests } from "@/lib/data/roster";
import { listAttendance, listSessions, listExcuses } from "@/lib/data/attendance";
import { listGradeItems, listStudentGrades } from "@/lib/data/grades";
import {
  listClassNotes,
  createClassNote,
  updateClassNote,
  deleteClassNote,
} from "@/lib/data/notes";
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
  BookOpen,
  Pin,
  Plus,
  Pencil,
  X,
  WifiOff,
  RefreshCw,
} from "lucide-react";
import { DeleteClassModal } from "./delete-class-modal";
import { DeleteClassNoteModal } from "./delete-class-note-modal";
import { KoalifyAccountsTab } from "./koalify-accounts-tab";
import { getClassPolicy, type ClassPolicyConfig } from "@/lib/data/classes";
import type { WorkspaceTab } from "@/lib/routing/routes";

export type { WorkspaceTab };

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
  const userId = currentUser?.id ?? null;
  const loadSeqRef = React.useRef(0);
  const {
    isOnline,
    outboxItems,
    queueMutation,
    checkConnectionNow,
    isCheckingNetwork,
  } = useOffline();
  const outboxRef = React.useRef(outboxItems);
  useEffect(() => {
    outboxRef.current = outboxItems;
  }, [outboxItems]);
  const [copiedCode, setCopiedCode] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isOfflineUncached, setIsOfflineUncached] = useState(false);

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
  const [classPolicy, setClassPolicy] = useState<ClassPolicyConfig>({
    lateToAbsentRatio: 3,
    maxAbsenceThreshold: 4,
    fdaEnabled: true,
  });

  // Class Notes state
  const [classNotes, setClassNotes] = useState<ClassNote[]>([]);
  const [isLoadingNotes, setIsLoadingNotes] = useState(false);
  const [isNoteModalOpen, setIsNoteModalOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<ClassNote | null>(null);
  const [noteTitle, setNoteTitle] = useState("");
  const [noteContent, setNoteContent] = useState("");
  const [noteIsPinned, setNoteIsPinned] = useState(false);
  const [noteSaving, setNoteSaving] = useState(false);
  const [notePendingDelete, setNotePendingDelete] = useState<ClassNote | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const loadNotes = useCallback(async () => {
    if (!supabase || !academicClass.id) return;
    const notesCacheKey = `class_notes_${academicClass.id}`;
    const latestOutbox = userId
      ? await listOutboxForUser(userId)
      : outboxRef.current;
    if (!isOnline && userId) {
      const snap = await loadOfflineSnapshot<ClassNote[]>(
        userId,
        notesCacheKey
      );
      if (snap) {
        setClassNotes(
          applyOutboxToNotes(snap.data, latestOutbox, academicClass.id)
        );
      }
      setIsLoadingNotes(false);
      return;
    }
    setIsLoadingNotes(true);
    try {
      const notes = await listClassNotes(supabase, academicClass.id);
      if (userId) {
        void saveOfflineSnapshot(userId, notesCacheKey, notes);
      }
      setClassNotes(applyOutboxToNotes(notes, latestOutbox, academicClass.id));
    } catch (e) {
      console.warn("Failed to load notes:", e);
      if (userId) {
        const snap = await loadOfflineSnapshot<ClassNote[]>(
          userId,
          notesCacheKey
        );
        if (snap) {
          setClassNotes(
            applyOutboxToNotes(snap.data, latestOutbox, academicClass.id)
          );
        }
      }
    } finally {
      setIsLoadingNotes(false);
    }
  }, [supabase, academicClass.id, isOnline, userId]);

  useEffect(() => {
    if (activeTab === "notes") {
      queueMicrotask(() => {
        void loadNotes();
      });
    }
  }, [activeTab, loadNotes]);

  const handleOpenCreateNote = () => {
    setEditingNote(null);
    setNoteTitle("");
    setNoteContent("");
    setNoteIsPinned(false);
    setIsNoteModalOpen(true);
  };

  const handleOpenEditNote = (note: ClassNote) => {
    setEditingNote(note);
    setNoteTitle(note.title);
    setNoteContent(note.content);
    setNoteIsPinned(note.isPinned);
    setIsNoteModalOpen(true);
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !currentUser || !noteTitle.trim() || !noteContent.trim()) return;
    setNoteSaving(true);
    const trimmedTitle = noteTitle.trim();
    const trimmedContent = noteContent.trim();

    const queueOfflineNoteSave = async () => {
      const notesCacheKey = `class_notes_${academicClass.id}`;
      if (editingNote) {
        const baseSnap = {
          title: editingNote.title,
          content: editingNote.content,
          isPinned: editingNote.isPinned,
        };
        const localSnap = {
          title: trimmedTitle,
          content: trimmedContent,
          isPinned: noteIsPinned,
        };
        await queueMutation({
          kind: "note_update",
          entityKey: `note::${editingNote.id}`,
          label: `Update Note "${trimmedTitle}"`,
          classId: academicClass.id,
          baseValue: baseSnap,
          localValue: localSnap,
          payload: {
            noteId: editingNote.id,
            classId: academicClass.id,
            title: trimmedTitle,
            content: trimmedContent,
            isPinned: noteIsPinned,
          },
        });
        const nextNotes = classNotes.map((n) =>
          n.id === editingNote.id
            ? {
                ...n,
                title: trimmedTitle,
                content: trimmedContent,
                isPinned: noteIsPinned,
                updatedAt: new Date().toISOString(),
              }
            : n
        );
        setClassNotes(nextNotes);
        void saveOfflineSnapshot(currentUser.id, notesCacheKey, nextNotes);
        showToast("Note update saved offline — will sync when online.");
      } else {
        const tempId = `offline_note_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const localSnap = {
          title: trimmedTitle,
          content: trimmedContent,
          isPinned: noteIsPinned,
        };
        await queueMutation({
          kind: "note_create",
          entityKey: `note::${tempId}`,
          label: `New Note "${trimmedTitle}"`,
          classId: academicClass.id,
          baseValue: null,
          localValue: localSnap,
          payload: {
            tempId,
            classId: academicClass.id,
            authorId: currentUser.id,
            title: trimmedTitle,
            content: trimmedContent,
            isPinned: noteIsPinned,
          },
        });
        const newNote: ClassNote = {
          id: tempId,
          classId: academicClass.id,
          authorId: currentUser.id,
          title: trimmedTitle,
          content: trimmedContent,
          isPinned: noteIsPinned,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        const nextNotes = [newNote, ...classNotes];
        setClassNotes(nextNotes);
        void saveOfflineSnapshot(currentUser.id, notesCacheKey, nextNotes);
        showToast("Class note saved offline — will sync when online.");
      }
      setIsNoteModalOpen(false);
    };

    try {
      if (!isOnline) {
        await queueOfflineNoteSave();
        return;
      }
      if (editingNote) {
        await updateClassNote(supabase, editingNote.id, academicClass.id, {
          title: trimmedTitle,
          content: trimmedContent,
          isPinned: noteIsPinned,
        });
        showToast("Class note updated successfully.");
      } else {
        await createClassNote(supabase, {
          classId: academicClass.id,
          authorId: currentUser.id,
          title: trimmedTitle,
          content: trimmedContent,
          isPinned: noteIsPinned,
        });
        showToast("Class note published and students notified.");
      }
      setIsNoteModalOpen(false);
      await loadNotes();
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        await queueOfflineNoteSave();
      } else {
        showToast(err instanceof Error ? err.message : "Failed to save class note.");
      }
    } finally {
      setNoteSaving(false);
    }
  };

  const handleConfirmDeleteNote = async () => {
    if (!supabase || !notePendingDelete) return;
    const queueOfflineDelete = async () => {
      if (!currentUser) return;
      await queueMutation({
        kind: "note_delete",
        entityKey: `note::${notePendingDelete.id}`,
        label: `Delete Note "${notePendingDelete.title}"`,
        classId: academicClass.id,
        baseValue: {
          title: notePendingDelete.title,
          content: notePendingDelete.content,
          isPinned: notePendingDelete.isPinned,
        },
        localValue: null,
        payload: {
          noteId: notePendingDelete.id,
          classId: academicClass.id,
        },
      });
      const nextNotes = classNotes.filter((n) => n.id !== notePendingDelete.id);
      setClassNotes(nextNotes);
      void saveOfflineSnapshot(
        currentUser.id,
        `class_notes_${academicClass.id}`,
        nextNotes
      );
      setNotePendingDelete(null);
      showToast("Note removal saved offline — will sync when online.");
    };

    try {
      if (!isOnline) {
        await queueOfflineDelete();
        return;
      }
      await deleteClassNote(supabase, notePendingDelete.id, academicClass.id);
      showToast("Class note removed.");
      setNotePendingDelete(null);
      await loadNotes();
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        await queueOfflineDelete();
      } else {
        showToast(err instanceof Error ? err.message : "Failed to delete note.");
      }
    }
  };

  const handleTogglePin = async (note: ClassNote) => {
    if (!supabase) return;
    const queueOfflinePin = async () => {
      if (!currentUser) return;
      await queueMutation({
        kind: "note_update",
        entityKey: `note::${note.id}`,
        label: `${note.isPinned ? "Unpin" : "Pin"} Note "${note.title}"`,
        classId: academicClass.id,
        baseValue: {
          title: note.title,
          content: note.content,
          isPinned: note.isPinned,
        },
        localValue: {
          title: note.title,
          content: note.content,
          isPinned: !note.isPinned,
        },
        payload: {
          noteId: note.id,
          classId: academicClass.id,
          isPinned: !note.isPinned,
        },
      });
      const nextNotes = classNotes.map((n) =>
        n.id === note.id ? { ...n, isPinned: !note.isPinned } : n
      );
      setClassNotes(nextNotes);
      void saveOfflineSnapshot(
        currentUser.id,
        `class_notes_${academicClass.id}`,
        nextNotes
      );
      showToast("Pin status saved offline — will sync when online.");
    };

    try {
      if (!isOnline) {
        await queueOfflinePin();
        return;
      }
      await updateClassNote(supabase, note.id, academicClass.id, {
        isPinned: !note.isPinned,
      });
      showToast(note.isPinned ? "Note unpinned." : "Note pinned to top.");
      await loadNotes();
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        await queueOfflinePin();
      } else {
        showToast(err instanceof Error ? err.message : "Failed to update pin.");
      }
    }
  };

  const today = isMounted ? new Date() : null;
  const todayIso = today ? toLocalISODate(today) : "";

  // Load all class data from Supabase (with IndexedDB offline fallback + pending outbox overlay)
  const loadWorkspaceBundle = useCallback(async () => {
    if (!supabase || !academicClass.id || !userId) return;

    const seq = ++loadSeqRef.current;
    const cacheKey = `workspace_bundle_${academicClass.id}`;
    const latestOutbox = await listOutboxForUser(userId);
    if (seq !== loadSeqRef.current) return;

    const applyBundle = (bundle: WorkspaceBundle) => {
      setStudents(bundle.students);
      setJoinRequests(bundle.joinRequests);
      setAttendanceRecords(
        applyOutboxToAttendance(
          bundle.attendanceRecords,
          latestOutbox,
          academicClass.id
        )
      );
      setSessions(bundle.sessions);
      setGradeItems(
        applyOutboxToGradeItems(
          bundle.gradeItems,
          latestOutbox,
          academicClass.id
        )
      );
      setStudentGrades(
        applyOutboxToGrades(
          bundle.studentGrades,
          latestOutbox,
          academicClass.id
        )
      );
      setExcuseRequests(bundle.excuseRequests);
      if (bundle.classPolicy) setClassPolicy(bundle.classPolicy);
    };

    const cached = appCache.get<WorkspaceBundle>(cacheKey);
    let hasFallbackData = false;

    if (cached) {
      applyBundle(cached);
      setIsOfflineUncached(false);
      hasFallbackData = true;
      setIsLoading(false);
    } else {
      const offlineSnap = await loadOfflineSnapshot<WorkspaceBundle>(
        userId,
        cacheKey
      );
      if (seq !== loadSeqRef.current) return;
      if (offlineSnap) {
        applyBundle(offlineSnap.data);
        setIsOfflineUncached(false);
        hasFallbackData = true;
        setIsLoading(false);
      } else {
        setIsLoading(true);
      }
    }

    setError(null);
    if (!isOnline) {
      if (!hasFallbackData) {
        setStudents([]);
        setJoinRequests([]);
        setAttendanceRecords([]);
        setSessions([]);
        setGradeItems([]);
        setStudentGrades([]);
        setExcuseRequests([]);
        setIsOfflineUncached(true);
      }
      setIsLoading(false);
      return;
    }

    const fetchFreshBundle = async (): Promise<WorkspaceBundle> => {
      const [
        rosterData,
        requestsData,
        attendanceData,
        sessionsData,
        gradesItemsData,
        gradesData,
        excusesData,
        policyData,
      ] = await Promise.all([
        listRoster(supabase, academicClass.id),
        listJoinRequests(supabase, academicClass.id),
        listAttendance(supabase, academicClass.id),
        listSessions(supabase, academicClass.id),
        listGradeItems(supabase, academicClass.id),
        listStudentGrades(supabase, academicClass.id),
        listExcuses(supabase, academicClass.id),
        getClassPolicy(supabase, academicClass.id),
      ]);

      return {
        students: rosterData,
        joinRequests: requestsData,
        attendanceRecords: attendanceData,
        sessions: sessionsData,
        gradeItems: gradesItemsData,
        studentGrades: gradesData,
        excuseRequests: excusesData,
        classPolicy: policyData,
      };
    };

    try {
      const hasSession = await ensureFreshSupabaseSession(supabase);
      if (seq !== loadSeqRef.current) return;
      if (!hasSession) {
        if (!hasFallbackData) {
          setIsOfflineUncached(true);
        }
        return;
      }

      let freshBundle = await fetchFreshBundle();
      if (seq !== loadSeqRef.current) return;

      // RLS silently returns [] when JWT is expired or refreshing mid-flight;
      // verify active session before letting empty rows clear state or poison caches.
      if (freshBundle.students.length === 0) {
        const verification = await verifyActiveSessionOnEmptyRead(supabase);
        if (seq !== loadSeqRef.current) return;
        if (verification === "retry") {
          freshBundle = await fetchFreshBundle();
          if (seq !== loadSeqRef.current) return;
          if (freshBundle.students.length === 0) {
            const secondCheck = await verifyActiveSessionOnEmptyRead(supabase);
            if (seq !== loadSeqRef.current) return;
            if (secondCheck !== "confirmed_empty") {
              return;
            }
          }
        } else if (verification === "invalid") {
          return;
        }
      }

      applyBundle(freshBundle);
      setIsOfflineUncached(false);
      appCache.set(
        cacheKey,
        freshBundle,
        60_000,
        [`class-${academicClass.id}`, "grades", "attendance", "roster"]
      );
      void saveOfflineSnapshot(userId, cacheKey, freshBundle);
    } catch (err) {
      if (seq !== loadSeqRef.current) return;
      if (!hasFallbackData) {
        if (!isOnline || isLikelyNetworkError(err)) {
          setIsOfflineUncached(true);
        } else {
          setError(err instanceof Error ? err.message : "Failed to load class data");
        }
      }
    } finally {
      if (seq === loadSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [supabase, academicClass.id, userId, isOnline]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadWorkspaceBundle();
    });
  }, [loadWorkspaceBundle]);

  useEffect(() => {
    const onSyncComplete = () => {
      void loadWorkspaceBundle();
      if (activeTab === "notes") {
        void loadNotes();
      }
    };
    window.addEventListener("koalify:sync-complete", onSyncComplete);
    return () => window.removeEventListener("koalify:sync-complete", onSyncComplete);
  }, [loadWorkspaceBundle, loadNotes, activeTab]);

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
        {isOfflineUncached ? (
          <div className="flex flex-col items-center justify-center text-center py-14 px-6 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200/80 text-amber-700 flex items-center justify-center shadow-xs">
              <WifiOff className="w-5 h-5" />
            </div>
            <div className="space-y-1.5 max-w-md">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-50 text-amber-800 border border-amber-200/80">
                Offline Mode
              </span>
              <h3 className="text-base font-bold text-zinc-950 tracking-tight">
                Class not cached for offline use yet
              </h3>
              <p className="text-xs text-zinc-500 leading-relaxed">
                You are currently offline and this class&apos;s roster, attendance, and grades haven&apos;t been downloaded to this device yet. Connect to the internet briefly so Koalify can cache it automatically for offline work.
              </p>
            </div>
            <button
              type="button"
              disabled={isCheckingNetwork}
              onClick={() => void checkConnectionNow()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-zinc-200 hover:bg-zinc-50 text-xs font-semibold text-zinc-700 shadow-xs transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#7C1D26] ${
                  isCheckingNetwork ? "animate-spin" : ""
                }`}
              />
              <span>
                {isCheckingNetwork ? "Checking…" : "Check Connection"}
              </span>
            </button>
          </div>
        ) : (
        <div>
          {activeTab === "roster" && (
            <ClassRosterTable
              classId={academicClass.id}
              courseCode={academicClass.courseCode}
              courseTitle={academicClass.courseTitle}
              sharedStudents={students}
              onStudentsChange={setStudents}
              sharedRequests={joinRequests}
              onRequestsChange={setJoinRequests}
              sessions={sessions}
              attendanceRecords={attendanceRecords}
              onAttendanceChange={setAttendanceRecords}
              gradeItems={gradeItems}
              studentGrades={studentGrades}
              onGradesChange={setStudentGrades}
              classPolicy={classPolicy}
              isRestricted={Boolean(currentUser?.isSuspended)}
            />
          )}

          {activeTab === "accounts" && (
            <KoalifyAccountsTab
              classId={academicClass.id}
              students={students}
              onStudentsChange={setStudents}
              joinRequests={joinRequests}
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
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-base font-bold text-zinc-900 tracking-tight flex items-center gap-2">
                    <BookOpen className="w-5 h-5 text-[#7C1D26]" />
                    <span>Class Notes &amp; Announcements</span>
                  </h3>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Post study guides, syllabus notices, and assignments. Enrolled students are notified immediately.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleOpenCreateNote}
                  disabled={Boolean(currentUser?.isSuspended)}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[#7C1D26] hover:bg-[#5E141B] disabled:opacity-50 text-white text-xs font-bold transition cursor-pointer shadow-md shadow-[#7C1D26]/20 self-start sm:self-auto"
                >
                  <Plus className="w-4 h-4" />
                  <span>Post New Note</span>
                </button>
              </div>

              {isLoadingNotes ? (
                <div className="py-16 flex flex-col items-center justify-center gap-3 text-zinc-400">
                  <div className="w-6 h-6 rounded-full border-2 border-zinc-300 border-t-[#7C1D26] animate-spin" />
                  <p className="text-xs font-semibold">Loading class notes…</p>
                </div>
              ) : classNotes.length === 0 ? (
                <div className="p-12 rounded-3xl border border-dashed border-zinc-200 bg-zinc-50/50 flex flex-col items-center justify-center text-center">
                  <div className="w-12 h-12 rounded-2xl bg-zinc-100 flex items-center justify-center text-zinc-400 mb-3">
                    <BookOpen className="w-6 h-6" />
                  </div>
                  <h4 className="text-sm font-bold text-zinc-900">No notes posted yet</h4>
                  <p className="text-xs text-zinc-500 max-w-sm mt-1">
                    Keep your enrolled students aligned by posting announcements, weekly lesson outlines, or important deadlines.
                  </p>
                  <button
                    type="button"
                    onClick={handleOpenCreateNote}
                    disabled={Boolean(currentUser?.isSuspended)}
                    className="mt-4 px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-bold transition cursor-pointer"
                  >
                    Post First Note
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {classNotes.map((note) => (
                    <div
                      key={note.id}
                      className={`p-5 rounded-3xl border transition shadow-xs ${
                        note.isPinned
                          ? "bg-amber-50/40 border-amber-200/90"
                          : "bg-white border-zinc-200/80"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="text-sm font-bold text-zinc-950">
                              {note.title}
                            </h4>
                            {note.isPinned && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 flex items-center gap-1">
                                <Pin className="w-3 h-3" />
                                Pinned Note
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-400">
                            Posted {new Date(note.createdAt).toLocaleString(undefined, {
                              dateStyle: "medium",
                              timeStyle: "short",
                            })}
                          </p>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleTogglePin(note)}
                            title={note.isPinned ? "Unpin note" : "Pin to top"}
                            className={`p-2 rounded-xl transition cursor-pointer ${
                              note.isPinned
                                ? "bg-amber-100 text-amber-800 hover:bg-amber-200"
                                : "hover:bg-zinc-100 text-zinc-400 hover:text-zinc-700"
                            }`}
                          >
                            <Pin className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEditNote(note)}
                            className="p-2 rounded-xl hover:bg-zinc-100 text-zinc-400 hover:text-zinc-700 transition cursor-pointer"
                            title="Edit note"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setNotePendingDelete(note)}
                            className="p-2 rounded-xl hover:bg-rose-50 text-zinc-400 hover:text-rose-600 transition cursor-pointer"
                            title="Delete note"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-3 pt-3 border-t border-zinc-100 text-xs text-zinc-700 whitespace-pre-wrap leading-relaxed">
                        {note.content}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
        )}
      </div>

      {/* Note Creation / Editing Modal */}
      {isNoteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-md animate-in fade-in">
          <div className="w-full max-w-lg bg-white rounded-3xl p-6 shadow-2xl border border-zinc-200 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-[#7C1D26]/10 text-[#7C1D26] flex items-center justify-center">
                  <BookOpen className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold text-zinc-950">
                  {editingNote ? "Edit Class Note" : "Post New Class Note"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsNoteModalOpen(false)}
                className="p-1.5 rounded-xl hover:bg-zinc-100 text-zinc-400 hover:text-zinc-700 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNote} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">
                  Note Title *
                </label>
                <input
                  type="text"
                  required
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  placeholder="e.g. Midterm Coverage & Schedule"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-xs text-zinc-900 bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">
                  Content & Details *
                </label>
                <textarea
                  required
                  rows={6}
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  placeholder="Write instructions, lecture notes, syllabus pointers..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-xs text-zinc-900 bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26] resize-none"
                />
              </div>

              <label className="flex items-center gap-2.5 text-xs font-semibold text-zinc-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={noteIsPinned}
                  onChange={(e) => setNoteIsPinned(e.target.checked)}
                  className="rounded border-zinc-300 text-[#7C1D26] focus:ring-[#7C1D26]/40 cursor-pointer"
                />
                <span className="flex items-center gap-1.5">
                  <Pin className="w-3.5 h-3.5 text-amber-600" />
                  Pin this note to the top of the feed
                </span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-100">
                <button
                  type="button"
                  onClick={() => setIsNoteModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-zinc-600 hover:bg-zinc-100 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={noteSaving || !noteTitle.trim() || !noteContent.trim()}
                  className="px-5 py-2 rounded-xl bg-[#7C1D26] hover:bg-[#5E141B] disabled:opacity-50 text-white text-xs font-bold transition cursor-pointer flex items-center gap-2"
                >
                  {noteSaving ? (
                    <>
                      <div className="w-3.5 h-3.5 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                      <span>Saving…</span>
                    </>
                  ) : (
                    <span>{editingNote ? "Update Note" : "Publish Note"}</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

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

      {/* Delete Class Note Confirmation Modal */}
      <DeleteClassNoteModal
        isOpen={Boolean(notePendingDelete)}
        onClose={() => setNotePendingDelete(null)}
        note={notePendingDelete}
        onConfirm={handleConfirmDeleteNote}
      />
    </div>
  );
}
