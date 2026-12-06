"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { useAuth } from "@/features/auth/auth-context";
import { useOffline } from "@/features/offline/offline-context";
import { ensureFreshSupabaseSession } from "@/lib/supabase/session-guard";
import {
  applyOutboxToExcuses,
  applyOutboxToNotifications,
} from "@/lib/offline/conflict-engine";
import {
  isLikelyNetworkError,
  listOutboxForUser,
  loadOfflineSnapshot,
  saveOfflineSnapshot,
} from "@/lib/offline/offline-db";
import { prefetchStudentClassNotesOffline } from "@/lib/offline/offline-prefetch";
import type {
  AcademicClass,
  AttendanceRecord,
  ExcuseRequest,
  GradeItem,
  JoinRequest,
  Notification,
  RosterStudent,
  StudentGrade,
} from "@/types";
import {
  computeStudentPersonalSummary,
  mergeStudentTimetable,
  formatJoinRequestSummary,
  formatExcuseRequestSummary,
  type ExternalSubject,
} from "@/lib/student/student-portal-engine";
import { formatTime12Hour, WEEKDAYS } from "@/lib/schedule/timetable-engine";
import { listVisibleClasses } from "@/lib/data/classes";
import { listMyJoinRequests, listMyRosterEntries } from "@/lib/data/roster";
import {
  listAttendanceForClasses,
  listExcusesForClasses,
  submitExcuse,
  updateExcuse,
  cancelExcuse,
} from "@/lib/data/attendance";
import {
  listGradeItemsForClasses,
  listStudentGradesForClasses,
} from "@/lib/data/grades";
import { appCache } from "@/lib/cache/data-cache";
import {
  listNotifications,
  markNotificationRead,
  subscribeToNotifications,
} from "@/lib/data/notifications";
import { EmptyState } from "./empty-state";
import { StudentClassDetailModal } from "./student-class-detail-modal";
import { StudentJoinClassModal } from "./student-join-class-modal";
import { StudentExternalClassModal } from "./student-external-class-modal";
import { StudentProfileMediaModal } from "./student-profile-media-modal";
import { CancelExcuseModal } from "./cancel-excuse-modal";
import { parseDepartment } from "@/lib/auth/auth-engine";
import {
  GraduationCap,
  KeyRound,
  Calendar,
  Clock,
  MapPin,
  CheckCircle2,
  Bell,
  Plus,
  ArrowRight,
  ChevronRight,
  ShieldCheck,
  CreditCard,
  FileText,
  X,
  XCircle,
  AlertTriangle,
  BookOpen,
} from "lucide-react";

export type StudentTab = "today" | "classes" | "timetable" | "requests";

export interface StudentHubProps {
  activeTab?: StudentTab;
}

const emptySubscribe = () => () => {};

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

/** Local-time ISO date (YYYY-MM-DD) so "today" matches the user's calendar. */
function toLocalISODate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Human-readable relative time for a notification timestamp. */
function formatRelativeTime(iso: string): string {
  const timestamp = new Date(iso).getTime();
  if (Number.isNaN(timestamp)) return "";
  const minutes = Math.floor((Date.now() - timestamp) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} ${days === 1 ? "day" : "days"} ago`;
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** Reads the four attendance statuses without inventing new ones. */
function attendanceStatusLabel(status: AttendanceRecord["status"]): string {
  if (status === "P") return "Present (P)";
  if (status === "L") return "Late (L)";
  if (status === "E") return "Excused (E)";
  return "Absent (A)";
}

function getNotificationIcon(kind: string, title?: string | null) {
  const t = (title ?? "").toLowerCase();
  if (kind === "class_note" || t.includes("class note")) {
    return (
      <div className="w-7 h-7 rounded-xl bg-blue-50 text-blue-700 border border-blue-100 flex items-center justify-center shrink-0">
        <BookOpen className="w-3.5 h-3.5" />
      </div>
    );
  }
  if (kind === "grade" || t.includes("grade")) {
    return (
      <div className="w-7 h-7 rounded-xl bg-purple-50 text-purple-700 border border-purple-100 flex items-center justify-center shrink-0">
        <GraduationCap className="w-3.5 h-3.5" />
      </div>
    );
  }
  if (kind === "join_approved" || t.includes("join request approved")) {
    return (
      <div className="w-7 h-7 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-100 flex items-center justify-center shrink-0">
        <CheckCircle2 className="w-3.5 h-3.5" />
      </div>
    );
  }
  if (kind === "join_declined" || t.includes("join request declined")) {
    return (
      <div className="w-7 h-7 rounded-xl bg-rose-50 text-rose-700 border border-rose-100 flex items-center justify-center shrink-0">
        <XCircle className="w-3.5 h-3.5" />
      </div>
    );
  }
  if (kind === "excuse_approved" || t.includes("excuse slip approved")) {
    return (
      <div className="w-7 h-7 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-100 flex items-center justify-center shrink-0">
        <ShieldCheck className="w-3.5 h-3.5" />
      </div>
    );
  }
  if (kind === "excuse_declined" || t.includes("excuse slip declined")) {
    return (
      <div className="w-7 h-7 rounded-xl bg-rose-50 text-rose-700 border border-rose-100 flex items-center justify-center shrink-0">
        <XCircle className="w-3.5 h-3.5" />
      </div>
    );
  }
  if (kind === "class_removed" || t.includes("class removed")) {
    return (
      <div className="w-7 h-7 rounded-xl bg-amber-50 text-amber-700 border border-amber-100 flex items-center justify-center shrink-0">
        <AlertTriangle className="w-3.5 h-3.5" />
      </div>
    );
  }
  if (kind === "attendance" || t.includes("attendance")) {
    if (t.includes("absent")) {
      return (
        <div className="w-7 h-7 rounded-xl bg-rose-50 text-rose-700 border border-rose-100 flex items-center justify-center shrink-0">
          <XCircle className="w-3.5 h-3.5" />
        </div>
      );
    }
    if (t.includes("late")) {
      return (
        <div className="w-7 h-7 rounded-xl bg-amber-50 text-amber-700 border border-amber-100 flex items-center justify-center shrink-0">
          <Clock className="w-3.5 h-3.5" />
        </div>
      );
    }
    if (t.includes("excused")) {
      return (
        <div className="w-7 h-7 rounded-xl bg-blue-50 text-blue-700 border border-blue-100 flex items-center justify-center shrink-0">
          <ShieldCheck className="w-3.5 h-3.5" />
        </div>
      );
    }
    return (
      <div className="w-7 h-7 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-100 flex items-center justify-center shrink-0">
        <CheckCircle2 className="w-3.5 h-3.5" />
      </div>
    );
  }
  return (
    <div className="w-7 h-7 rounded-xl bg-zinc-100 text-zinc-600 border border-zinc-200 flex items-center justify-center shrink-0">
      <Bell className="w-3.5 h-3.5" />
    </div>
  );
}

export function StudentHub({ activeTab = "today" }: StudentHubProps = {}) {
  const { currentUser, supabase } = useAuth();
  const { isOnline, outboxItems, queueMutation, showOnlineOnlyAlert } =
    useOffline();
  const outboxRef = React.useRef(outboxItems);
  useEffect(() => {
    outboxRef.current = outboxItems;
  }, [outboxItems]);

  const isMounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const [enrolledClasses, setEnrolledClasses] = useState<AcademicClass[]>([]);
  const [rosterEntries, setRosterEntries] = useState<RosterStudent[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [gradeItems, setGradeItems] = useState<GradeItem[]>([]);
  const [studentGrades, setStudentGrades] = useState<StudentGrade[]>([]);
  const [excuseRequests, setExcuseRequests] = useState<ExcuseRequest[]>([]);
  const [joinRequests, setJoinRequests] = useState<JoinRequest[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // External subjects are local-only (no table) and never seeded with samples.
  const [externalSubjects, setExternalSubjects] = useState<ExternalSubject[]>([]);

  // Modals state
  const [selectedClassForDetail, setSelectedClassForDetail] = useState<AcademicClass | null>(null);
  const [detailModalDefaultTab, setDetailModalDefaultTab] = useState<"attendance" | "grades" | "notes">("attendance");

  const handleNotificationClick = (n: Notification) => {
    if (n.classId) {
      const cls = enrolledClasses.find((c) => c.id === n.classId);
      if (cls) {
        const lowerTitle = (n.title ?? "").toLowerCase();
        if (n.kind === "class_note" || lowerTitle.includes("class note")) {
          setDetailModalDefaultTab("notes");
        } else if (n.kind === "grade" || lowerTitle.includes("grade")) {
          setDetailModalDefaultTab("grades");
        } else {
          setDetailModalDefaultTab("attendance");
        }
        setSelectedClassForDetail(cls);
        setIsNotificationOpen(false);
      }
    }
  };
  const [isJoinModalOpen, setIsJoinModalOpen] = useState(false);
  const [isExternalModalOpen, setIsExternalModalOpen] = useState(false);
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);
  const [isProfileMediaOpen, setIsProfileMediaOpen] = useState(false);
  const [localAvatarUrl, setLocalAvatarUrl] = useState<string | undefined>(undefined);
  const [localUbIdUrl, setLocalUbIdUrl] = useState<string | undefined>(undefined);
  const [joinSuccessBanner, setJoinSuccessBanner] = useState<string | null>(null);
  const [pendingCancelExcuse, setPendingCancelExcuse] = useState<{
    id: string;
    date: string;
    reason?: string;
    documentUrl?: string;
    courseCode?: string;
    courseTitle?: string;
  } | null>(null);

  // In-page modal preview for excuse document
  const [viewingExcuseDoc, setViewingExcuseDoc] = useState<{
    url: string;
    title: string;
    subtitle?: string;
    reason?: string;
  } | null>(null);
  const [docPreviewError, setDocPreviewError] = useState(false);

  // The student's roster row per class carries the real identity used by
  // attendance and grade records (the roster row id is the `studentId`).
  const rosterByClass = useMemo(() => {
    const map = new Map<string, RosterStudent>();
    for (const entry of rosterEntries) map.set(entry.classId, entry);
    return map;
  }, [rosterEntries]);

  const rosterIdForClass = (classId: string) => rosterByClass.get(classId)?.id ?? "";

  const studentName =
    `${currentUser?.firstName ?? ""} ${currentUser?.lastName ?? ""}`.trim();
  const primaryRoster = rosterEntries[0];
  const studentNumber =
    primaryRoster?.studentNumber ?? currentUser?.studentNumber ?? "";
  const program = primaryRoster?.program ?? currentUser?.department ?? "";
  const academicLevel = primaryRoster?.academicLevel ?? "";

  // Load the whole portal from Supabase (with IndexedDB offline snapshot fallback + outbox overlay)
  const loadStudentPortal = useCallback(async () => {
    if (!supabase || !currentUser) return;

    const cacheKey = `student_portal_bundle_${currentUser.id}`;
    const latestOutbox = await listOutboxForUser(currentUser.id);
    type StudentBundle = {
      classes: AcademicClass[];
      roster: RosterStudent[];
      attendance: AttendanceRecord[];
      items: GradeItem[];
      grades: StudentGrade[];
      excuses: ExcuseRequest[];
      requests: JoinRequest[];
    };

    const applyStudentBundle = (bundle: StudentBundle) => {
      setEnrolledClasses(bundle.classes);
      setRosterEntries(bundle.roster);
      setAttendanceRecords(bundle.attendance);
      setGradeItems(bundle.items);
      setStudentGrades(bundle.grades);
      setExcuseRequests(
        applyOutboxToExcuses(bundle.excuses, latestOutbox)
      );
      setJoinRequests(bundle.requests);
    };

    const cached = appCache.get<StudentBundle>(cacheKey);
    let hasFallback = false;

    if (cached) {
      applyStudentBundle(cached);
      hasFallback = true;
      setIsLoading(false);
    } else {
      const offlineSnap = await loadOfflineSnapshot<StudentBundle>(
        currentUser.id,
        cacheKey
      );
      if (offlineSnap) {
        applyStudentBundle(offlineSnap.data);
        hasFallback = true;
        setIsLoading(false);
      } else {
        setIsLoading(true);
      }
    }

    setErrorMessage(null);
    if (!isOnline) {
      setIsLoading(false);
      return;
    }

    try {
      const hasSession = await ensureFreshSupabaseSession(supabase);
      if (!hasSession) {
        return;
      }

      const classes = await listVisibleClasses(supabase);
      const roster = await listMyRosterEntries(supabase, currentUser.id);
      const classIds = classes.map((c) => c.id);

      // Single-round batch queries replacing the 4 * N per-class waterfall
      const [attendance, items, grades, excuses, requests] = await Promise.all([
        listAttendanceForClasses(supabase, classIds),
        listGradeItemsForClasses(supabase, classIds),
        listStudentGradesForClasses(supabase, classIds),
        listExcusesForClasses(supabase, classIds),
        listMyJoinRequests(supabase, currentUser.id),
      ]);

      const freshBundle: StudentBundle = {
        classes,
        roster,
        attendance,
        items,
        grades,
        excuses,
        requests,
      };
      applyStudentBundle(freshBundle);

      appCache.set(cacheKey, freshBundle, 30_000, [
        `student-${currentUser.id}`,
      ]);
      void saveOfflineSnapshot(currentUser.id, cacheKey, freshBundle);
      void prefetchStudentClassNotesOffline(supabase, currentUser.id, classes);
    } catch (err) {
      if (!hasFallback) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Unable to load your student portal."
        );
      }
    } finally {
      setIsLoading(false);
    }
  }, [supabase, currentUser, isOnline]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadStudentPortal();
    });
  }, [loadStudentPortal]);

  useEffect(() => {
    const onSyncComplete = () => {
      void loadStudentPortal();
    };
    window.addEventListener("koalify:sync-complete", onSyncComplete);
    return () => window.removeEventListener("koalify:sync-complete", onSyncComplete);
  }, [loadStudentPortal]);

  // Live notifications: initial load + offline fallback + realtime INSERT stream.
  useEffect(() => {
    if (!supabase || !currentUser) return;
    let cancelled = false;
    const notifCacheKey = `notifications_${currentUser.id}`;

    void (async () => {
      const latestOutbox = await listOutboxForUser(currentUser.id);
      if (!isOnline) {
        const snap = await loadOfflineSnapshot<Notification[]>(
          currentUser.id,
          notifCacheKey
        );
        if (!cancelled && snap) {
          setNotifications(
            applyOutboxToNotifications(snap.data, latestOutbox)
          );
        }
        return;
      }
      try {
        const items = await listNotifications(supabase, currentUser.id);
        if (!cancelled) {
          setNotifications(
            applyOutboxToNotifications(items, latestOutbox)
          );
          void saveOfflineSnapshot(currentUser.id, notifCacheKey, items);
        }
      } catch {
        const snap = await loadOfflineSnapshot<Notification[]>(
          currentUser.id,
          notifCacheKey
        );
        if (!cancelled && snap) {
          setNotifications(
            applyOutboxToNotifications(snap.data, latestOutbox)
          );
        }
      }
    })();

    const unsubscribe = isOnline
      ? subscribeToNotifications(supabase, currentUser.id, (notification) =>
          setNotifications((prev) => [notification, ...prev])
        )
      : () => {};

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [supabase, currentUser, isOnline]);

  const reloadJoinRequests = useCallback(async () => {
    if (!supabase || !currentUser) return;
    try {
      setJoinRequests(await listMyJoinRequests(supabase, currentUser.id));
    } catch {
      // Keep the existing list on a transient failure.
    }
  }, [supabase, currentUser]);

  const today = isMounted ? new Date() : null;
  const todayWeekday = today ? WEEKDAY_NAMES[today.getDay()] : "";
  const todayISO = today ? toLocalISODate(today) : "";
  const todayLabel = today
    ? today.toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : "";

  const unifiedTimetable = mergeStudentTimetable(enrolledClasses, externalSubjects);

  const todayClasses = today
    ? enrolledClasses.filter((cls) =>
        (cls.schedule ?? []).some((block) => block.dayOfWeek === todayWeekday)
      )
    : [];

  const hasUnreadNotifications = notifications.some((n) => !n.isRead);

  const handleToggleNotifications = () => {
    const nextOpen = !isNotificationOpen;
    setIsNotificationOpen(nextOpen);
    if (nextOpen && supabase && currentUser) {
      const unread = notifications.filter((n) => !n.isRead);
      if (unread.length > 0) {
        setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
        const queueReadsOffline = async () => {
          for (const n of unread) {
            await queueMutation({
              kind: "notification_read",
              entityKey: `notif::${n.id}`,
              label: `Mark Notification Read`,
              baseValue: { isRead: false },
              localValue: { isRead: true },
              payload: { notificationId: n.id },
            });
          }
        };

        if (!isOnline) {
          void queueReadsOffline();
          return;
        }

        void Promise.all(
          unread.map((n) =>
            markNotificationRead(supabase, n.id).catch(async (err) => {
              if (isLikelyNetworkError(err)) {
                await queueMutation({
                  kind: "notification_read",
                  entityKey: `notif::${n.id}`,
                  label: `Mark Notification Read`,
                  baseValue: { isRead: false },
                  localValue: { isRead: true },
                  payload: { notificationId: n.id },
                });
              }
            })
          )
        );
      }
    }
  };

  const handleJoinSubmitted = (courseName: string) => {
    if (currentUser) appCache.invalidateTag(`student-${currentUser.id}`);
    setJoinSuccessBanner(
      `Application sent to join "${courseName}". Your instructor will review and approve your enrolment.`
    );
    setTimeout(() => setJoinSuccessBanner(null), 6000);
    void reloadJoinRequests();
  };

  const handleFileExcuseRequest = (request: ExcuseRequest) => {
    if (currentUser?.isSuspended) {
      setJoinSuccessBanner(
        "Restricted Account: Suspended accounts are in read-only mode and cannot file excuse slips."
      );
      setTimeout(() => setJoinSuccessBanner(null), 5000);
      return;
    }
    if (currentUser) appCache.invalidateTag(`student-${currentUser.id}`);
    setExcuseRequests((prev) => [request, ...prev]);
    if (!supabase || !currentUser) return;

    const queueExcuseOffline = async () => {
      const tempId =
        request.id ||
        `offline_excuse_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await queueMutation({
        kind: "excuse_submit",
        entityKey: `excuse::${tempId}`,
        label: `Excuse Slip (${request.date})`,
        classId: request.classId,
        baseValue: null,
        localValue: {
          date: request.date,
          reason: request.reason,
        },
        payload: {
          tempId,
          classId: request.classId,
          studentId: request.studentId,
          submittedBy: currentUser.id,
          studentName: request.studentName,
          studentNumber: request.studentNumber,
          date: request.date,
          reason: request.reason,
          documentUrl: request.documentUrl,
        },
      });
      setJoinSuccessBanner(
        `Excuse slip for ${request.date} saved offline — it will submit automatically when internet returns.`
      );
      setTimeout(() => setJoinSuccessBanner(null), 5000);
    };

    if (!isOnline) {
      void queueExcuseOffline();
      return;
    }

    void submitExcuse(supabase, {
      classId: request.classId,
      studentId: request.studentId,
      submittedBy: currentUser.id,
      studentName: request.studentName,
      studentNumber: request.studentNumber,
      date: request.date,
      reason: request.reason,
      documentUrl: request.documentUrl,
    }).catch((err) => {
      if (isLikelyNetworkError(err)) {
        void queueExcuseOffline();
      }
    });
  };

  const handleUpdateExcuseRequest = (
    requestId: string,
    updated: { date: string; reason: string; documentUrl?: string; oldDocumentUrl?: string }
  ) => {
    if (currentUser?.isSuspended) {
      setJoinSuccessBanner(
        "Restricted Account: Suspended accounts are in read-only mode and cannot edit excuse slips."
      );
      setTimeout(() => setJoinSuccessBanner(null), 5000);
      return;
    }
    if (!isOnline) {
      showOnlineOnlyAlert("Editing excuse slips");
      return;
    }
    const target = excuseRequests.find((e) => e.id === requestId);
    if (!target || !supabase) return;
    const previousExcuses = excuseRequests;
    if (currentUser) appCache.invalidateTag(`student-${currentUser.id}`);
    setExcuseRequests((prev) =>
      prev.map((e) =>
        e.id === requestId
          ? {
              ...e,
              date: updated.date,
              reason: updated.reason,
              documentUrl: updated.documentUrl,
            }
          : e
      )
    );
    void updateExcuse(supabase, {
      requestId,
      classId: target.classId,
      date: updated.date,
      reason: updated.reason,
      documentUrl: updated.documentUrl,
      oldDocumentUrl: updated.oldDocumentUrl,
    }).catch((err) => {
      setExcuseRequests(previousExcuses);
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to update excuse slip."
      );
    });
  };

  const handleCancelExcuseRequest = (requestId: string, documentUrl?: string) => {
    if (currentUser?.isSuspended) {
      setJoinSuccessBanner(
        "Restricted Account: Suspended accounts are in read-only mode and cannot cancel excuse slips."
      );
      setTimeout(() => setJoinSuccessBanner(null), 5000);
      return;
    }
    if (!isOnline) {
      showOnlineOnlyAlert("Cancelling excuse slips");
      return;
    }
    const target = excuseRequests.find((e) => e.id === requestId);
    if (!supabase || !target) return;
    const previousExcuses = excuseRequests;
    if (currentUser) appCache.invalidateTag(`student-${currentUser.id}`);
    setExcuseRequests((prev) => prev.filter((e) => e.id !== requestId));
    void cancelExcuse(supabase, requestId, target.classId, documentUrl).catch(
      (err) => {
        setExcuseRequests(previousExcuses);
        setErrorMessage(
          err instanceof Error ? err.message : "Failed to cancel excuse slip."
        );
      }
    );
  };

  const openJoinModal = () => {
    if (currentUser?.isSuspended) {
      setJoinSuccessBanner(
        "Restricted Account: Suspended accounts are in read-only mode and cannot join new classes."
      );
      setTimeout(() => setJoinSuccessBanner(null), 5000);
      return;
    }
    if (!isOnline) {
      showOnlineOnlyAlert("Joining a class by code");
      return;
    }
    setIsJoinModalOpen(true);
  };

  const joinClassEmptyState = (
    <EmptyState
      icon={<GraduationCap className="w-6 h-6" />}
      title="No classes joined yet"
      description="Join your first class with the join code from your instructor to unlock attendance, grades, and your personal timetable."
      action={
        <button
          type="button"
          onClick={openJoinModal}
          className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[#7C1D26] text-white text-xs font-semibold shadow-md shadow-[#7C1D26]/20 hover:bg-[#5E141B] transition cursor-pointer whitespace-nowrap"
        >
          <KeyRound className="w-4 h-4 shrink-0" />
          <span>Join a Class</span>
        </button>
      }
    />
  );

  const loadingState = (
    <div className="flex items-center justify-center gap-2 py-12 text-xs font-semibold text-zinc-500">
      <span className="w-3.5 h-3.5 rounded-full border-2 border-zinc-300 border-t-[#7C1D26] animate-spin" />
      Loading your portal…
    </div>
  );

  const deptParsed = parseDepartment(program);
  const desktopProgramLabel = deptParsed.name
    ? (academicLevel ? `${deptParsed.name} (${academicLevel})` : deptParsed.name)
    : (academicLevel ? `${program} (${academicLevel})` : program);
  const mobileProgramLabel = deptParsed.code
    ? (academicLevel ? `${deptParsed.code} (${academicLevel})` : deptParsed.code)
    : (academicLevel ? `${program} (${academicLevel})` : program);

  const desktopMetaParts = [
    studentNumber ? `Student Number: ${studentNumber}` : null,
    desktopProgramLabel || null,
    currentUser?.email ?? null,
  ].filter(Boolean) as string[];

  const mobileMetaParts = [
    studentNumber ? `ID: ${studentNumber}` : null,
    mobileProgramLabel || null,
  ].filter(Boolean) as string[];

  return (
    <div className="space-y-8">
      {/* Toast Notification */}
      {joinSuccessBanner && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold shadow-xs animate-in slide-in-from-top-2">
          <div className="flex items-start sm:items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5 sm:mt-0" />
            <span className="min-w-0 break-words">{joinSuccessBanner}</span>
          </div>
        </div>
      )}

      {/* Top Banner */}
      <div
        className="stagger-block relative z-30 flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 rounded-3xl glass-card border-l-4 border-l-[#7C1D26]"
        style={{ "--i": 0 } as React.CSSProperties}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#7C1D26]">
            <GraduationCap className="w-4 h-4 shrink-0" />
            <span className="min-w-0 truncate">Official University Student Portal</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-bold text-zinc-950 mt-1 tracking-tight truncate">
            Welcome{studentName ? `, ${studentName}` : ""}
          </h1>
          {(desktopMetaParts.length > 0 || mobileMetaParts.length > 0) && (
            <p className="text-xs text-zinc-500 mt-1 font-mono truncate">
              <span className="hidden sm:inline">{desktopMetaParts.join(" • ")}</span>
              <span className="sm:hidden">{mobileMetaParts.join(" • ")}</span>
            </p>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {/* Notification Bell */}
          <div className="relative">
            <button
              onClick={handleToggleNotifications}
              className="p-2.5 rounded-2xl bg-white border border-zinc-200 hover:bg-zinc-50 text-zinc-700 transition shadow-xs cursor-pointer relative"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
              {hasUnreadNotifications && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#7C1D26]" />
              )}
            </button>

            {isNotificationOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setIsNotificationOpen(false)}
                  aria-hidden="true"
                />
                <div className="fixed inset-x-4 top-20 sm:absolute sm:inset-auto sm:right-0 sm:mt-2 sm:w-92 bg-white rounded-2xl shadow-2xl border border-zinc-200 p-4 z-50 space-y-3 animate-in fade-in">
                  <div className="flex items-center justify-between pb-2 border-b border-zinc-100">
                    <span className="text-xs font-bold text-zinc-900">Notifications</span>
                    <span className="text-[10px] text-zinc-400 font-mono whitespace-nowrap">
                      Real-Time Alerts
                    </span>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="py-6 text-center text-[11px] text-zinc-400">
                      No notifications yet
                    </p>
                  ) : (
                    <div className="divide-y divide-zinc-100 max-h-80 overflow-y-auto space-y-2.5">
                      {notifications.map((n) => (
                        <div
                          key={n.id}
                          onClick={() => handleNotificationClick(n)}
                          className="p-2 rounded-xl flex items-start gap-2.5 hover:bg-zinc-50 transition cursor-pointer"
                        >
                          {getNotificationIcon(n.kind, n.title)}
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-zinc-900 leading-snug">
                              {n.title}
                            </p>
                            {n.body && (
                              <p className="text-zinc-600 text-[11px] mt-0.5 leading-relaxed">
                                {n.body}
                              </p>
                            )}
                            <span className="text-[10px] text-zinc-400 font-mono mt-1 block whitespace-nowrap">
                              {formatRelativeTime(n.createdAt)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Profile & UB ID Upload Button */}
          <button
            type="button"
            onClick={() => {
              if (!isOnline) {
                showOnlineOnlyAlert("Uploading Profile Picture & UB ID");
                return;
              }
              setIsProfileMediaOpen(true);
            }}
            className="flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-white border border-zinc-200 hover:bg-zinc-50 text-zinc-800 text-xs font-bold shadow-xs transition cursor-pointer whitespace-nowrap"
            title="Upload Profile Picture & UB ID"
          >
            {(localAvatarUrl || currentUser?.avatarUrl) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={localAvatarUrl || currentUser?.avatarUrl}
                alt="Profile"
                className="w-5 h-5 rounded-full object-cover border border-zinc-200 shrink-0"
              />
            ) : (
              <CreditCard className="w-4 h-4 text-[#7C1D26] shrink-0" />
            )}
            <span className="hidden sm:inline">Profile &amp; UB ID</span>
          </button>

          {/* Join Class Launcher Button */}
          <button
            onClick={openJoinModal}
            className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[#7C1D26] hover:bg-[#5E141B] text-white text-xs font-bold shadow-md shadow-[#7C1D26]/20 transition cursor-pointer whitespace-nowrap"
          >
            <KeyRound className="w-4 h-4 shrink-0" />
            <span>Join a Class</span>
          </button>
        </div>
      </div>

      {/* Load error banner */}
      {errorMessage && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
          {errorMessage}
        </div>
      )}

      {/* ======================================================= */}
      {/* TAB 1: TODAY'S DASHBOARD (DOCUMENTATION.md § 4.C.2)     */}
      {/* ======================================================= */}
      {activeTab === "today" && (
        <div className="space-y-6">
          <div
            className="stagger-block flex items-center justify-between"
            style={{ "--i": 2 } as React.CSSProperties}
          >
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-zinc-950 tracking-tight">
                Today&apos;s Scheduled Classes &amp; Real-Time Standing
              </h2>
              <p className="text-xs text-zinc-500 truncate">
                {todayLabel ? `${todayLabel} • ` : ""}Live attendance status &amp; daily
                assessment results
              </p>
            </div>
          </div>

          {isLoading ? (
            loadingState
          ) : enrolledClasses.length === 0 ? (
            joinClassEmptyState
          ) : todayClasses.length === 0 ? (
            <EmptyState
              icon={<Calendar className="w-6 h-6" />}
              title="No classes scheduled today"
              description="You have no classes on your timetable for today. Check the Classes and Timetable tabs for the rest of your week."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {todayClasses.map((cls, idx) => {
                const studentId = rosterIdForClass(cls.id);
                const summary = computeStudentPersonalSummary({
                  studentId,
                  classId: cls.id,
                  attendanceRecords,
                  gradeItems,
                  studentGrades,
                });

                const todayBlock = cls.schedule.find(
                  (block) => block.dayOfWeek === todayWeekday
                );

                const todayRecord = attendanceRecords.find(
                  (a) =>
                    a.classId === cls.id &&
                    a.studentId === studentId &&
                    a.date === todayISO
                );

                const todayGradesList = gradeItems
                  .filter((g) => g.classId === cls.id && g.date === todayISO)
                  .map((g) => {
                    const scoreObj = studentGrades.find(
                      (sg) => sg.gradeItemId === g.id && sg.studentId === studentId
                    );
                    return {
                      id: g.id,
                      title: g.title,
                      maxScore: g.maxScore,
                      score: scoreObj?.score,
                    };
                  });

                return (
                  <div
                    key={cls.id}
                    onClick={() => setSelectedClassForDetail(cls)}
                    className="stagger-block p-6 rounded-3xl bg-white border border-zinc-200/90 shadow-sm hover:shadow-md hover:border-[#7C1D26]/40 transition space-y-5 cursor-pointer group"
                    style={{ "--i": 3 + idx } as React.CSSProperties}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-mono font-bold text-[#7C1D26] bg-[#7C1D26]/5 px-2.5 py-0.5 rounded border border-[#7C1D26]/20 whitespace-nowrap">
                            {cls.courseCode} • {cls.section}
                          </span>
                          <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-600 border border-zinc-200 whitespace-nowrap">
                            {cls.classType}
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-zinc-950 mt-2 group-hover:text-[#7C1D26] transition truncate">
                          {cls.courseTitle}
                        </h3>
                        <p className="text-xs text-zinc-500 mt-0.5 flex items-center gap-2">
                          <span className="truncate">{todayBlock?.room ?? "TBA"}</span>
                          <span>•</span>
                          <span className="whitespace-nowrap">
                            {todayBlock
                              ? `${formatTime12Hour(todayBlock.startTime)} - ${formatTime12Hour(todayBlock.endTime)}`
                              : "Schedule TBA"}
                          </span>
                        </p>
                      </div>

                      <span className="p-2 rounded-xl bg-zinc-50 text-zinc-400 group-hover:text-[#7C1D26] group-hover:bg-[#7C1D26]/10 transition">
                        <ChevronRight className="w-5 h-5" />
                      </span>
                    </div>

                    {/* Today's Live Status Indicators */}
                    <div className="p-4 rounded-2xl bg-zinc-50/80 border border-zinc-200/80 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-zinc-600">
                          Today&apos;s Roll-Call Status:
                        </span>
                        {todayRecord ? (
                          <span
                            className={`font-bold px-2.5 py-0.5 rounded-full text-xs border whitespace-nowrap ${
                              todayRecord.status === "P"
                                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                : todayRecord.status === "L"
                                ? "bg-amber-50 text-amber-800 border-amber-200"
                                : todayRecord.status === "E"
                                ? "bg-blue-50 text-blue-800 border-blue-200"
                                : "bg-rose-50 text-rose-800 border-rose-200"
                            }`}
                          >
                            {attendanceStatusLabel(todayRecord.status)}
                          </span>
                        ) : (
                          <span className="text-zinc-400 font-mono text-[11px] italic whitespace-nowrap">
                            Roll-call in progress
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-zinc-600">Assessments Today:</span>
                        {todayGradesList.length > 0 ? (
                          <div className="text-right">
                            {todayGradesList.map((tg) => (
                              <span
                                key={tg.id}
                                className="font-mono font-bold text-zinc-900 block whitespace-nowrap"
                              >
                                {tg.score !== null && tg.score !== undefined
                                  ? `${tg.score}/${tg.maxScore} pts`
                                  : "Unrecorded"}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-zinc-400 text-[11px] whitespace-nowrap">
                            No assessments dated today
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Overall Standing Footer */}
                    <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-xs border-t border-zinc-100">
                      <span className="text-zinc-500 truncate">
                        Overall Standing:{" "}
                        <strong className="text-zinc-900">
                          {summary.grades.finalGrade !== null
                            ? `${summary.grades.finalGrade}%`
                            : "--"}
                        </strong>{" "}
                        ({summary.grades.letterGrade})
                      </span>
                      <span className="text-[#7C1D26] font-bold text-[11px] flex items-center gap-1 whitespace-nowrap">
                        <span>View My Records</span>
                        <ArrowRight className="w-3 h-3" />
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ======================================================= */}
      {/* TAB 2: MY ENROLLED CLASSES (PERSONAL ACADEMIC RECORDS)   */}
      {/* ======================================================= */}
      {activeTab === "classes" && (
        <div className="space-y-6">
          <div
            className="stagger-block flex items-center justify-between"
            style={{ "--i": 2 } as React.CSSProperties}
          >
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-zinc-950 tracking-tight">
                My Enrolled Classes &amp; Academic Performance
              </h2>
              <p className="text-xs text-zinc-500">
                Click any class card to view your complete personal attendance history,
                excused slips, and grade breakdown.
              </p>
            </div>
          </div>

          {isLoading ? (
            loadingState
          ) : enrolledClasses.length === 0 ? (
            joinClassEmptyState
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {enrolledClasses.map((cls, idx) => {
                const studentId = rosterIdForClass(cls.id);
                const summary = computeStudentPersonalSummary({
                  studentId,
                  classId: cls.id,
                  attendanceRecords,
                  gradeItems,
                  studentGrades,
                });

                return (
                  <div
                    key={cls.id}
                    onClick={() => setSelectedClassForDetail(cls)}
                    className="stagger-block p-6 rounded-3xl bg-white border border-zinc-200/90 shadow-sm hover:shadow-md hover:border-[#7C1D26]/40 transition space-y-4 cursor-pointer group"
                    style={{ "--i": 3 + idx } as React.CSSProperties}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-mono font-bold text-[#7C1D26] bg-[#7C1D26]/5 px-2.5 py-0.5 rounded border border-[#7C1D26]/20 whitespace-nowrap">
                            {cls.courseCode} • {cls.section}
                          </span>
                          <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-600 border border-zinc-200 whitespace-nowrap">
                            {cls.classType}
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-zinc-950 mt-1.5 group-hover:text-[#7C1D26] transition truncate">
                          {cls.courseTitle}
                        </h3>
                        <p className="text-xs text-zinc-500 mt-0.5 truncate">
                          {cls.units} Units • {cls.term}
                        </p>
                      </div>

                      <span
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-full border whitespace-nowrap shrink-0 ${
                          summary.attendance.fdaStanding === "SAFE"
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                            : summary.attendance.fdaStanding === "WARNING"
                            ? "bg-amber-50 text-amber-800 border-amber-200"
                            : "bg-rose-50 text-rose-800 border-rose-200"
                        }`}
                      >
                        {summary.attendance.fdaStanding === "SAFE"
                          ? "Good Standing"
                          : summary.attendance.fdaStanding === "WARNING"
                          ? "Near Cut Limit"
                          : "FDA Risk"}
                      </span>
                    </div>

                    {/* Attendance & Grade Metrics Bar */}
                    <div className="grid grid-cols-3 gap-2 p-3 rounded-2xl bg-zinc-50/80 border border-zinc-200/60 text-center">
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase text-zinc-400 truncate">
                          Attendance
                        </p>
                        <p className="text-sm font-bold font-mono text-zinc-950 mt-0.5">
                          {summary.attendance.attendanceRate}%
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase text-zinc-400 truncate">
                          Current Standing
                        </p>
                        <p className="text-sm font-bold font-mono text-zinc-950 mt-0.5">
                          {summary.grades.finalGrade !== null
                            ? `${summary.grades.finalGrade}%`
                            : "--"}
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase text-zinc-400 truncate">
                          PH University Mark
                        </p>
                        <p className="text-sm font-black font-mono text-[#7C1D26] mt-0.5">
                          {summary.grades.letterGrade}
                        </p>
                      </div>
                    </div>

                    <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
                      <span className="truncate">
                        {summary.attendance.effectiveAbsences} effective absences recorded
                      </span>
                      <span className="text-[#7C1D26] font-bold text-xs flex items-center gap-1 whitespace-nowrap">
                        <span>Full Record</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ======================================================= */}
      {/* TAB 3: INTERACTIVE VISUAL TIMETABLE (DOCUMENTATION §4.C) */}
      {/* ======================================================= */}
      {activeTab === "timetable" && (
        <div className="space-y-6">
          <div
            className="stagger-block flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-3xl bg-zinc-50 border border-zinc-200/80"
            style={{ "--i": 2 } as React.CSSProperties}
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[#7C1D26] whitespace-nowrap">
                  Personal College Timetable
                </span>
                <span className="text-[10px] font-mono bg-zinc-200 text-zinc-700 px-2 py-0.5 rounded font-semibold whitespace-nowrap">
                  Unified Schedule
                </span>
                {todayLabel && (
                  <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#7C1D26]/5 border border-[#7C1D26]/20 text-[#7C1D26] text-xs font-semibold whitespace-nowrap">
                    <span>{todayLabel}</span>
                  </span>
                )}
              </div>
              <h2 className="text-lg font-bold text-zinc-950 mt-0.5">
                Weekly Class &amp; Subject Schedule
              </h2>
              <p className="text-xs text-zinc-500">
                Plots all enrolled courses and manual external subjects. Click any enrolled
                subject block to open your personal class view.
              </p>
            </div>

            <button
              onClick={() => setIsExternalModalOpen(true)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-white border border-zinc-200 hover:border-[#7C1D26]/40 hover:bg-zinc-50 text-zinc-800 text-xs font-bold shadow-xs transition cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-[#7C1D26] shrink-0" />
              <span>Add External Subject</span>
            </button>
          </div>

          {isLoading ? (
            loadingState
          ) : unifiedTimetable.length === 0 ? (
            <EmptyState
              icon={<Calendar className="w-6 h-6" />}
              title="Your timetable is empty"
              description="Join a class to see its weekly schedule here. You can also add external subjects for courses outside the platform."
              action={
                <button
                  type="button"
                  onClick={() => setIsExternalModalOpen(true)}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[#7C1D26] text-white text-xs font-semibold shadow-md shadow-[#7C1D26]/20 hover:bg-[#5E141B] transition cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>Add External Subject</span>
                </button>
              }
            />
          ) : (
            <div
              className="stagger-block overflow-x-auto rounded-3xl border border-zinc-200/90 bg-white shadow-sm p-3 sm:p-4"
              style={{ "--i": 3 } as React.CSSProperties}
            >
              <div className="grid grid-cols-1 md:grid-cols-6 gap-3 md:min-w-[760px]">
                {WEEKDAYS.map((day) => {
                  const scheduledItems = unifiedTimetable.filter((item) => item.dayOfWeek === day);
                  const isToday = day === todayWeekday;

                  return (
                    <div
                      key={day}
                      className={`flex flex-col rounded-2xl p-3 min-h-[110px] md:min-h-[360px] transition-all duration-200 ${
                        isToday
                          ? "bg-[#7C1D26]/[0.03] border-2 border-[#7C1D26]/40 shadow-xs"
                          : "bg-zinc-50/70 border border-zinc-200/70"
                      }`}
                    >
                      {/* Day Header */}
                      <div
                        className={`pb-2.5 mb-2.5 border-b flex items-center justify-between ${
                          isToday ? "border-[#7C1D26]/20" : "border-zinc-200/80"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`text-xs font-bold tracking-tight ${
                              isToday ? "text-[#7C1D26]" : "text-zinc-800"
                            }`}
                          >
                            {day}
                          </span>
                        </div>
                        <span
                          className={`text-[10px] font-mono font-medium px-1.5 py-0.5 rounded-full ${
                            isToday
                              ? "bg-[#7C1D26]/10 text-[#7C1D26] font-bold"
                              : "bg-zinc-200/60 text-zinc-600"
                          }`}
                        >
                          {scheduledItems.length}
                        </span>
                      </div>

                      {/* Day's Subject Blocks */}
                      <div className="flex-1 space-y-2.5">
                        {scheduledItems.length === 0 ? (
                          <div className="h-full flex items-center justify-center text-center p-4">
                            <p className="text-[11px] text-zinc-400 font-medium">
                              No classes scheduled
                            </p>
                          </div>
                        ) : (
                          scheduledItems.map((item) => {
                            const isExternal = item.isExternal;
                            const targetClass = !isExternal && item.classId
                              ? enrolledClasses.find((c) => c.id === item.classId)
                              : null;

                            return (
                              <button
                                key={item.id}
                                type="button"
                                disabled={isExternal}
                                onClick={() => {
                                  if (targetClass) {
                                    setSelectedClassForDetail(targetClass);
                                  }
                                }}
                                className={`group w-full text-left p-3 rounded-xl bg-white border shadow-xs transition-all duration-200 border-l-4 ${
                                  isExternal
                                    ? "border-zinc-200/80 border-l-emerald-600 cursor-default"
                                    : "border-zinc-200/80 border-l-[#7C1D26] hover:border-[#7C1D26]/40 hover:shadow-md hover:-translate-y-0.5 cursor-pointer"
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  {isExternal ? (
                                    <span className="text-xs font-mono font-bold text-emerald-800">
                                      EXTERNAL
                                    </span>
                                  ) : (
                                    <span className="text-xs font-mono font-bold text-[#7C1D26]">
                                      {item.code}
                                    </span>
                                  )}
                                  <span
                                    className={`text-[9px] font-semibold uppercase px-1.5 py-0.2 rounded ${
                                      isExternal
                                        ? "bg-emerald-50 text-emerald-700"
                                        : "bg-zinc-100 text-zinc-600"
                                    }`}
                                  >
                                    {isExternal ? "Manual" : item.section || "Class"}
                                  </span>
                                </div>

                                <p
                                  className={`text-xs font-semibold text-zinc-900 mt-1 line-clamp-1 transition ${
                                    !isExternal ? "group-hover:text-[#7C1D26]" : ""
                                  }`}
                                >
                                  {item.title}
                                </p>

                                <div className="mt-2.5 space-y-1 text-[11px] text-zinc-500">
                                  <div className="flex items-center gap-1.5">
                                    <Clock className="w-3 h-3 text-zinc-400 shrink-0" />
                                    <span className="truncate">
                                      {formatTime12Hour(item.startTime)} - {formatTime12Hour(item.endTime)}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    <MapPin className="w-3 h-3 text-zinc-400 shrink-0" />
                                    <span className="truncate font-medium text-zinc-700">
                                      {item.room}
                                    </span>
                                  </div>
                                </div>

                                {!isExternal ? (
                                  <div className="mt-2 pt-2 border-t border-zinc-100 flex items-center justify-between text-[10px] text-[#7C1D26] font-semibold opacity-0 group-hover:opacity-100 transition-opacity">
                                    <span>View Records</span>
                                    <ArrowRight className="w-3 h-3" />
                                  </div>
                                ) : (
                                  <div className="mt-2 pt-2 border-t border-zinc-100 flex items-center justify-between text-[10px] text-emerald-700 font-medium">
                                    <span>Personal Subject</span>
                                  </div>
                                )}
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ======================================================= */}
      {/* TAB 4: JOIN REQUESTS & EXCUSES TRACKER                  */}
      {/* ======================================================= */}
      {activeTab === "requests" && (
        <div className="space-y-6">
          <div className="stagger-block" style={{ "--i": 2 } as React.CSSProperties}>
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-zinc-950 tracking-tight">
                Class Join Applications &amp; Excuse Slip Resolutions
              </h2>
              <p className="text-xs text-zinc-500">
                Track status of sent class requests and view instructor feedback or decline
                remarks.
              </p>
            </div>
          </div>

          {isLoading ? (
            loadingState
          ) : joinRequests.length === 0 && excuseRequests.length === 0 ? (
            <EmptyState
              icon={<KeyRound className="w-6 h-6" />}
              title="No requests or excuse slips yet"
              description="Applications you send to join a class and submitted absence excuse slips will appear here with instructor resolutions."
            />
          ) : (
            <div className="space-y-6">
              {/* 1. Submitted Class Join Applications */}
              {joinRequests.length > 0 && (
                <div
                  className="stagger-block space-y-3"
                  style={{ "--i": 3 } as React.CSSProperties}
                >
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-[#7C1D26]" />
                    <h3 className="text-xs font-bold text-zinc-900 uppercase tracking-wider">
                      Class Join Applications ({joinRequests.length})
                    </h3>
                  </div>
                  <div className="divide-y divide-zinc-100 bg-white rounded-2xl border border-zinc-200 shadow-xs overflow-hidden">
                    {joinRequests.map((req) => {
                      const targetClass = enrolledClasses.find((c) => c.id === req.classId);
                      const summary = formatJoinRequestSummary(req, targetClass);

                      return (
                        <div key={req.id} className="p-4 sm:p-5 space-y-3 hover:bg-zinc-50/50 transition">
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                            <div className="space-y-1 min-w-0">
                              <h4 className="font-bold text-sm text-zinc-950 tracking-tight">
                                {summary.title}
                              </h4>
                              <p className="text-xs text-zinc-500 font-medium">
                                {summary.subtitle}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span
                                className={`inline-flex items-center text-xs font-semibold px-2.5 py-1 rounded-full whitespace-nowrap ${
                                  req.status === "approved"
                                    ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                    : req.status === "declined"
                                    ? "bg-rose-50 text-rose-800 border border-rose-200"
                                    : "bg-amber-50 text-amber-800 border border-amber-200"
                                }`}
                              >
                                {summary.statusLabel}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-100 text-xs text-zinc-400">
                            <span>Submitted {formatRelativeTime(req.submittedAt)}</span>
                            {req.status === "approved" && (
                              <span className="text-emerald-700 font-medium flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Enrolled
                              </span>
                            )}
                          </div>

                          {req.rejectionReason && (
                            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-1">
                              <span className="font-bold uppercase tracking-wider text-[10px] text-rose-700 block">
                                Instructor Remarks
                              </span>
                              <p className="leading-relaxed">{req.rejectionReason}</p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 2. Absence Excuse Slip Resolutions */}
              {excuseRequests.length > 0 && (
                <div
                  className="stagger-block space-y-3"
                  style={{ "--i": 4 } as React.CSSProperties}
                >
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#7C1D26]" />
                    <h3 className="text-xs font-bold text-zinc-900 uppercase tracking-wider">
                      Absence Excuse Slip Resolutions ({excuseRequests.length})
                    </h3>
                  </div>
                  <div className="divide-y divide-zinc-100 bg-white rounded-2xl border border-zinc-200 shadow-xs overflow-hidden">
                    {excuseRequests.map((exc) => {
                      const targetClass = enrolledClasses.find((c) => c.id === exc.classId);
                      const summary = formatExcuseRequestSummary(exc, targetClass);

                      return (
                        <div key={exc.id} className="p-4 sm:p-5 space-y-3 hover:bg-zinc-50/50 transition">
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                            <div className="space-y-1 min-w-0">
                              <h4 className="font-bold text-sm text-zinc-950 tracking-tight">
                                {summary.title}
                              </h4>
                              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-600">
                                <span className="font-semibold text-zinc-900 px-2 py-0.5 rounded bg-zinc-100 border border-zinc-200">
                                  {summary.sessionDateLabel}
                                </span>
                                <span className="truncate">Reason: {exc.reason}</span>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span
                                className={`inline-flex items-center text-xs font-semibold px-2.5 py-1 rounded-full whitespace-nowrap ${
                                  exc.status === "approved"
                                    ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                    : exc.status === "declined"
                                    ? "bg-rose-50 text-rose-800 border border-rose-200"
                                    : "bg-amber-50 text-amber-800 border border-amber-200"
                                }`}
                              >
                                {summary.statusLabel}
                              </span>
                              {exc.status === "pending" && !currentUser?.isSuspended && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!isOnline) {
                                      showOnlineOnlyAlert("Cancelling excuse slips");
                                      return;
                                    }
                                    setPendingCancelExcuse({
                                      id: exc.id,
                                      date: exc.date,
                                      reason: exc.reason,
                                      documentUrl: exc.documentUrl,
                                      courseCode: targetClass?.courseCode,
                                      courseTitle: targetClass?.courseTitle,
                                    });
                                  }}
                                  className="px-2.5 py-1 rounded-full text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition cursor-pointer"
                                >
                                  Cancel
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-100 text-xs text-zinc-400">
                            <span>Submitted {formatRelativeTime(exc.submittedAt)}</span>
                            {exc.documentUrl && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDocPreviewError(false);
                                  setViewingExcuseDoc({
                                    url: exc.documentUrl!,
                                    title: `${targetClass?.courseCode || "Class"} - Excuse Documentation`,
                                    subtitle: `Date: ${exc.date} • Status: ${summary.statusLabel}`,
                                    reason: exc.reason,
                                  });
                                }}
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7C1D26] hover:text-[#5E141B] hover:underline transition cursor-pointer"
                              >
                                <FileText className="w-3.5 h-3.5" />
                                <span>View Attached Documentation</span>
                              </button>
                            )}
                          </div>

                          {exc.rejectionReason && (
                            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-1">
                              <span className="font-bold uppercase tracking-wider text-[10px] text-rose-700 block">
                                Instructor Remarks
                              </span>
                              <p className="leading-relaxed">{exc.rejectionReason}</p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Class Personal Record Detail Modal */}
      {selectedClassForDetail && (
        <StudentClassDetailModal
          isOpen={true}
          onClose={() => setSelectedClassForDetail(null)}
          academicClass={selectedClassForDetail}
          defaultTab={detailModalDefaultTab}
          studentId={rosterIdForClass(selectedClassForDetail.id)}
          studentName={studentName}
          studentNumber={studentNumber}
          attendanceRecords={attendanceRecords}
          gradeItems={gradeItems}
          studentGrades={studentGrades}
          excuseRequests={excuseRequests}
          onFileExcuseRequest={handleFileExcuseRequest}
          onUpdateExcuseRequest={handleUpdateExcuseRequest}
          onCancelExcuseRequest={handleCancelExcuseRequest}
        />
      )}

      {/* Join Class Modal */}
      <StudentJoinClassModal
        isOpen={isJoinModalOpen}
        onClose={() => setIsJoinModalOpen(false)}
        availableClasses={enrolledClasses}
        studentNumber={studentNumber}
        studentName={studentName}
        program={program}
        academicLevel={academicLevel}
        onJoinSubmitted={handleJoinSubmitted}
      />

      {/* External Manual Subject Modal */}
      <StudentExternalClassModal
        isOpen={isExternalModalOpen}
        onClose={() => setIsExternalModalOpen(false)}
        onAddExternalSubject={(subj) => setExternalSubjects((prev) => [...prev, subj])}
      />

      {/* Cancel Excuse Slip Confirmation Modal */}
      <CancelExcuseModal
        isOpen={Boolean(pendingCancelExcuse)}
        onClose={() => setPendingCancelExcuse(null)}
        excuseInfo={pendingCancelExcuse}
        onConfirm={async () => {
          if (pendingCancelExcuse) {
            await handleCancelExcuseRequest(
              pendingCancelExcuse.id,
              pendingCancelExcuse.documentUrl
            );
          }
        }}
      />

      {/* In-page Excuse Document Preview Modal */}
      {viewingExcuseDoc && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-6 bg-zinc-950/80 backdrop-blur-md animate-in fade-in">
          <div className="w-full max-w-xl bg-white rounded-3xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#7C1D26]" />
                  <span>{viewingExcuseDoc.title}</span>
                </h3>
                {viewingExcuseDoc.subtitle && (
                  <p className="text-xs text-zinc-500 mt-0.5">{viewingExcuseDoc.subtitle}</p>
                )}
              </div>
              <button
                onClick={() => {
                  setViewingExcuseDoc(null);
                  setDocPreviewError(false);
                }}
                className="p-1 rounded-lg hover:bg-zinc-100 text-zinc-500 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {viewingExcuseDoc.reason && (
              <div className="p-3 bg-zinc-50 rounded-xl border border-zinc-200 text-xs text-zinc-700">
                <span className="font-semibold text-zinc-900">Reason:</span> {viewingExcuseDoc.reason}
              </div>
            )}

            <div className="rounded-2xl overflow-hidden border border-zinc-200 bg-zinc-100 min-h-[250px] max-h-[60vh] flex items-center justify-center p-2">
              {docPreviewError ? (
                <div className="flex flex-col items-center justify-center py-10 px-4 text-center">
                  <div className="w-12 h-12 rounded-full bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 mb-3">
                    <FileText className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-semibold text-zinc-800">Unable to load document</p>
                  <p className="text-xs text-zinc-500 mt-1 max-w-xs">
                    The document file could not be retrieved from storage or is no longer available.
                  </p>
                </div>
              ) : viewingExcuseDoc.url.toLowerCase().endsWith(".pdf") ||
                  viewingExcuseDoc.url.includes("application/pdf") ||
                  viewingExcuseDoc.url.startsWith("data:application/pdf") ? (
                <iframe
                  src={viewingExcuseDoc.url}
                  title="Attached Excuse Document"
                  className="w-full h-[60vh] border-0 rounded-2xl"
                  onError={() => setDocPreviewError(true)}
                />
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={viewingExcuseDoc.url}
                  alt="Attached Excuse Document"
                  className="w-full h-auto max-h-[60vh] object-contain rounded-xl"
                  onError={() => setDocPreviewError(true)}
                />
              )}
            </div>

            <div className="flex items-center justify-end pt-2">
              <button
                onClick={() => {
                  setViewingExcuseDoc(null);
                  setDocPreviewError(false);
                }}
                className="px-5 py-2.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition cursor-pointer"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}
      <StudentProfileMediaModal
        isOpen={isProfileMediaOpen}
        onClose={() => setIsProfileMediaOpen(false)}
        initialAvatarUrl={localAvatarUrl || currentUser?.avatarUrl}
        initialUbIdUrl={localUbIdUrl || currentUser?.ubIdUrl}
        onSaved={(updates) => {
          if (updates.avatarUrl !== undefined) setLocalAvatarUrl(updates.avatarUrl);
          if (updates.ubIdUrl !== undefined) setLocalUbIdUrl(updates.ubIdUrl);
        }}
      />
    </div>
  );
}
