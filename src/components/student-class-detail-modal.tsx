"use client";

import React, { useState, useMemo, useEffect, useRef } from "react";
import type {
  AcademicClass,
  AttendanceRecord,
  ExcuseRequest,
  GradeItem,
  StudentGrade,
  ClassNote,
} from "@/types";
import {
  computeStudentPersonalSummary,
  validateExcuseSubmission,
  isPdfUrlOrFile,
} from "@/lib/student/student-portal-engine";
import { useAuth } from "@/features/auth/auth-context";
import { useOffline } from "@/features/offline/offline-context";
import {
  loadOfflineSnapshot,
  saveOfflineSnapshot,
} from "@/lib/offline/offline-db";
import { EmptyState } from "./empty-state";
import { CancelExcuseModal } from "@/components/cancel-excuse-modal";
import { listClassNotes } from "@/lib/data/notes";
import {
  X,
  Calendar,
  CheckCircle2,
  Clock,
  ShieldCheck,
  XCircle,
  TrendingUp,
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Pencil,
  Upload,
  Camera,
  Trash2,
  Loader2,
  FileText,
  Eye,
  BookOpen,
  Pin,
} from "lucide-react";
import {
  isNativePlatform,
  pickNativeImage,
  dataUrlToFile,
} from "@/lib/mobile/capacitor";

const DAY_MAP: Record<string, number> = {
  Sunday: 0,
  Monday: 1,
  Tuesday: 2,
  Wednesday: 3,
  Thursday: 4,
  Friday: 5,
  Saturday: 6,
};

const CALENDAR_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function toLocalISODate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

async function processImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.size > 10 * 1024 * 1024) {
      reject(new Error("File size should not exceed 10MB."));
      return;
    }

    if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Failed to read PDF file."));
      reader.onload = () => resolve(reader.result as string);
      reader.readAsDataURL(file);
      return;
    }

    if (!file.type.startsWith("image/")) {
      reject(new Error("Please upload a valid image file (PNG, JPG, JPEG, WebP) or PDF document."));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read image file."));
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = () => {
        // Resolve raw data URL if image parsing fails
        resolve(e.target?.result as string);
      };
      img.onload = () => {
        const MAX_DIM = 1200;
        let width = img.width;
        let height = img.height;

        if (width > MAX_DIM || height > MAX_DIM) {
          if (width > height) {
            height = Math.round((height * MAX_DIM) / width);
            width = MAX_DIM;
          } else {
            width = Math.round((width * MAX_DIM) / height);
            height = MAX_DIM;
          }
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(e.target?.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = e.target?.result as string;
    };
    reader.readAsDataURL(file);
  });
}

interface StudentClassDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  academicClass: AcademicClass;
  studentId: string;
  studentName: string;
  studentNumber: string;
  attendanceRecords: AttendanceRecord[];
  gradeItems: GradeItem[];
  studentGrades: StudentGrade[];
  excuseRequests: ExcuseRequest[];
  onFileExcuseRequest: (request: ExcuseRequest) => void;
  onUpdateExcuseRequest?: (
    requestId: string,
    updated: { date: string; reason: string; documentUrl?: string; oldDocumentUrl?: string }
  ) => void;
  onCancelExcuseRequest?: (requestId: string, documentUrl?: string) => void;
  defaultTab?: "attendance" | "grades" | "notes";
}

const emptySubscribe = () => () => {};

export function StudentClassDetailModal({
  isOpen,
  onClose,
  academicClass,
  studentId,
  studentName,
  studentNumber,
  attendanceRecords,
  gradeItems,
  studentGrades,
  excuseRequests,
  onFileExcuseRequest,
  onUpdateExcuseRequest,
  onCancelExcuseRequest,
  defaultTab,
}: StudentClassDetailModalProps) {
  const { supabase, currentUser } = useAuth();
  const { isOnline, showOnlineOnlyAlert } = useOffline();
  const isSuspended = Boolean(currentUser?.isSuspended);
  const isMounted = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const todayISO = isMounted ? toLocalISODate(new Date()) : "";

  const [activeTab, setActiveTab] = useState<"attendance" | "grades" | "notes">(() => defaultTab || "attendance");
  const [classNotes, setClassNotes] = useState<ClassNote[]>([]);
  const [isLoadingNotes, setIsLoadingNotes] = useState(false);

  useEffect(() => {
    if (!isOpen || !academicClass || !supabase) return;
    let isCancelled = false;
    const notesCacheKey = `class_notes_${academicClass.id}`;

    void (async () => {
      let hasCachedNotes = false;
      if (currentUser) {
        const snap = await loadOfflineSnapshot<ClassNote[]>(
          currentUser.id,
          notesCacheKey
        );
        if (!isCancelled && snap) {
          setClassNotes(snap.data);
          hasCachedNotes = true;
          setIsLoadingNotes(false);
        }
      }

      if (!isOnline) {
        if (!isCancelled) setIsLoadingNotes(false);
        return;
      }

      if (!isCancelled && !hasCachedNotes) {
        setIsLoadingNotes(true);
      }

      try {
        const notes = await listClassNotes(supabase, academicClass.id);
        if (!isCancelled) {
          setClassNotes(notes);
          if (currentUser) {
            void saveOfflineSnapshot(currentUser.id, notesCacheKey, notes);
          }
        }
      } catch (err) {
        if (!hasCachedNotes) {
          console.warn("Failed to load class notes:", err);
        }
      } finally {
        if (!isCancelled) setIsLoadingNotes(false);
      }
    })();

    return () => {
      isCancelled = true;
    };
  }, [isOpen, academicClass, supabase, currentUser, isOnline]);
  const [isFilingExcuse, setIsFilingExcuse] = useState(false);
  const [editingExcuseId, setEditingExcuseId] = useState<string | null>(null);
  const [editingOldDocUrl, setEditingOldDocUrl] = useState<string | null>(null);
  const [isCalendarExpanded, setIsCalendarExpanded] = useState(false);
  const [excuseDate, setExcuseDate] = useState("");
  const [excuseReason, setExcuseReason] = useState("");
  const [excuseDocUrl, setExcuseDocUrl] = useState("");
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [calendarViewDate, setCalendarViewDate] = useState<Date>(() => new Date());
  const [formError, setFormError] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);
  const [pendingCancelExcuse, setPendingCancelExcuse] = useState<{
    id: string;
    date: string;
    reason?: string;
    documentUrl?: string;
  } | null>(null);

  // In-page modal preview for excuse document
  const [viewingDocModal, setViewingDocModal] = useState<{
    url: string;
    title: string;
    reason?: string;
  } | null>(null);
  const [docPreviewError, setDocPreviewError] = useState(false);

  const calendarContainerRef = useRef<HTMLDivElement>(null);

  // Close floating calendar dropdown on click outside
  useEffect(() => {
    if (!isCalendarExpanded) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        calendarContainerRef.current &&
        !calendarContainerRef.current.contains(e.target as Node)
      ) {
        setIsCalendarExpanded(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isCalendarExpanded]);

  // Close floating calendar dropdown on Escape key
  useEffect(() => {
    if (!isCalendarExpanded) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setIsCalendarExpanded(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isCalendarExpanded]);

  const classAttendance = useMemo(() => {
    return attendanceRecords
      .filter((a) => a.classId === academicClass.id && a.studentId === studentId)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [attendanceRecords, academicClass.id, studentId]);

  const studentClassExcuses = useMemo(() => {
    return excuseRequests.filter(
      (e) => e.classId === academicClass.id && e.studentId === studentId
    );
  }, [excuseRequests, academicClass.id, studentId]);

  const scheduledDaysSet = useMemo(() => {
    return new Set(academicClass.schedule.map((block) => DAY_MAP[block.dayOfWeek]));
  }, [academicClass.schedule]);

  const attendanceByDate = useMemo(() => {
    return new Map(classAttendance.map((a) => [a.date, a]));
  }, [classAttendance]);

  const excusesByDate = useMemo(() => {
    return new Set(studentClassExcuses.map((e) => e.date));
  }, [studentClassExcuses]);

  const calYear = calendarViewDate.getFullYear();
  const calMonth = calendarViewDate.getMonth();
  const firstDayWeekday = new Date(calYear, calMonth, 1).getDay();
  const totalDaysInCalMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const daysArray = Array.from({ length: totalDaysInCalMonth }, (_, i) => i + 1);

  const selectedAttendance = attendanceByDate.get(excuseDate);

  if (!isOpen) return null;

  const summary = computeStudentPersonalSummary({
    studentId,
    classId: academicClass.id,
    attendanceRecords,
    gradeItems,
    studentGrades,
  });

  const classGradeItems = gradeItems.filter((g) => g.classId === academicClass.id);
  const quizzes = classGradeItems.filter((g) => g.category === "quiz");
  const pts = classGradeItems.filter((g) => g.category === "performance_task");
  const exams = classGradeItems.filter((g) => g.category === "exam");

  const handleOpenExcuseForm = (targetDate?: string) => {
    if (isSuspended) {
      setFormError(
        "Restricted Account: Suspended accounts are in read-only mode and cannot file excuse slips."
      );
      return;
    }
    setEditingExcuseId(null);
    setEditingOldDocUrl(null);
    const defaultDate = targetDate || "";
    setExcuseDate(defaultDate);
    setExcuseReason("");
    setExcuseDocUrl("");
    setImagePreview(null);
    setSelectedFile(null);
    setShowUrlInput(false);
    setFormError(null);
    setIsCalendarExpanded(false);

    if (defaultDate) {
      const parts = defaultDate.split("-").map(Number);
      if (parts[0] && parts[1]) {
        setCalendarViewDate(new Date(parts[0], parts[1] - 1, 1));
      } else {
        setCalendarViewDate(new Date());
      }
    } else {
      setCalendarViewDate(new Date());
    }
    setIsFilingExcuse(true);
  };

  const handleOpenEditExcuse = (exc: ExcuseRequest) => {
    if (isSuspended) return;
    if (!isOnline) {
      showOnlineOnlyAlert("Editing excuse slips");
      return;
    }
    setEditingExcuseId(exc.id);
    setEditingOldDocUrl(exc.documentUrl || null);
    setExcuseDate(exc.date);
    setExcuseReason(exc.reason);
    setExcuseDocUrl(exc.documentUrl || "");
    setImagePreview(exc.documentUrl || null);
    setSelectedFile(null);
    setShowUrlInput(false);
    setFormError(null);
    setIsCalendarExpanded(false);

    if (exc.date) {
      const parts = exc.date.split("-").map(Number);
      if (parts[0] && parts[1]) {
        setCalendarViewDate(new Date(parts[0], parts[1] - 1, 1));
      }
    }
    setIsFilingExcuse(true);
  };

  const handleCancelExcuse = (exc: ExcuseRequest) => {
    if (isSuspended) return;
    if (!isOnline) {
      showOnlineOnlyAlert("Cancelling excuse slips");
      return;
    }
    setPendingCancelExcuse({
      id: exc.id,
      date: exc.date,
      reason: exc.reason,
      documentUrl: exc.documentUrl,
    });
  };

  const handleImageFile = async (file: File) => {
    try {
      setIsProcessingImage(true);
      setFormError(null);

      const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
      const isImg = file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif)$/i.test(file.name);

      if (!isPdf && !isImg) {
        throw new Error("Please upload a valid image file (PNG, JPG, WebP) or PDF document.");
      }
      if (file.size > 10 * 1024 * 1024) {
        throw new Error("File size should not exceed 10MB.");
      }

      // Fast, reliable native preview via object URL
      const objectUrl = URL.createObjectURL(file);
      setImagePreview(objectUrl);
      setSelectedFile(file);
      setExcuseDocUrl(objectUrl);
    } catch (err: unknown) {
      setFormError(
        err instanceof Error ? err.message : "Failed to process attached file."
      );
    } finally {
      setIsProcessingImage(false);
    }
  };

  const handleSubmitExcuse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!excuseDate) {
      setFormError("Please select an attendance session date.");
      return;
    }

    if (todayISO && excuseDate < todayISO) {
      setFormError("Cannot file an excuse slip for dates prior to the current date.");
      return;
    }

    let finalDocUrl = excuseDocUrl.trim();

    if (selectedFile) {
      setIsProcessingImage(true);
      try {
        if (isOnline && supabase) {
          const isPdf = selectedFile.type === "application/pdf" || selectedFile.name.toLowerCase().endsWith(".pdf");
          const defaultExt = isPdf ? "pdf" : "jpg";
          const ext = selectedFile.name.split(".").pop() || defaultExt;
          const path = `excuses/${academicClass.id}/${studentId}_${Date.now()}.${ext}`;
          const { error: uploadError } = await supabase.storage
            .from("excuse-documents")
            .upload(path, selectedFile, {
              upsert: true,
              contentType: selectedFile.type || (isPdf ? "application/pdf" : "image/jpeg"),
            });

          if (!uploadError) {
            const { data: publicData } = supabase.storage
              .from("excuse-documents")
              .getPublicUrl(path);
            if (publicData?.publicUrl) {
              finalDocUrl = publicData.publicUrl;
            } else {
              finalDocUrl = await processImageFile(selectedFile);
            }
          } else {
            finalDocUrl = await processImageFile(selectedFile);
          }
        } else {
          finalDocUrl = await processImageFile(selectedFile);
        }
      } catch (err: unknown) {
        setFormError(
          err instanceof Error
            ? err.message
            : "Unable to process attached document for submission."
        );
        return;
      } finally {
        setIsProcessingImage(false);
      }
    }

    if (!finalDocUrl) {
      setFormError("A medical certificate or excuse document image is required.");
      return;
    }

    const targetRecord = classAttendance.find((a) => a.date === excuseDate);
    const result = validateExcuseSubmission({
      studentId,
      studentName,
      studentNumber,
      classId: academicClass.id,
      date: excuseDate,
      reason: excuseReason,
      documentUrl: finalDocUrl,
      attendanceStatus: targetRecord?.status,
      currentDate: todayISO,
      requireDocument: true,
    });

    if (!result.valid || !result.request) {
      setFormError(result.error || "Failed to validate excuse slip.");
      return;
    }

    if (editingExcuseId) {
      if (onUpdateExcuseRequest) {
        onUpdateExcuseRequest(editingExcuseId, {
          date: excuseDate,
          reason: excuseReason,
          documentUrl: finalDocUrl,
          oldDocumentUrl: editingOldDocUrl || undefined,
        });
      }
      setSuccessToast(`Excuse slip updated for ${excuseDate}.`);
    } else {
      onFileExcuseRequest(result.request);
      setSuccessToast(`Excuse slip filed for ${excuseDate}. Waiting for instructor approval.`);
    }

    setIsFilingExcuse(false);
    setIsCalendarExpanded(false);
    setEditingExcuseId(null);
    setEditingOldDocUrl(null);
    setTimeout(() => setSuccessToast(null), 4000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-md animate-in fade-in duration-200">
      <div className="w-full max-w-4xl max-h-[90dvh] bg-white rounded-3xl shadow-2xl border border-zinc-200 flex flex-col overflow-hidden">
        {/* Header Banner */}
        <div className="p-6 border-b border-zinc-200/80 bg-zinc-50/70 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold text-[#7C1D26] bg-[#7C1D26]/5 px-2.5 py-0.5 rounded-lg border border-[#7C1D26]/20">
                {academicClass.courseCode} • {academicClass.section}
              </span>
              <span className="text-[11px] font-semibold uppercase px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-600 border border-zinc-200">
                {academicClass.classType} • {academicClass.units} Units
              </span>
            </div>
            <h2 className="text-xl md:text-2xl font-bold text-zinc-950 mt-1 tracking-tight">
              {academicClass.courseTitle}
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Term: {academicClass.term}
            </p>
          </div>

          <div className="flex items-center gap-3">
            {!isSuspended && (
              <button
                onClick={() => handleOpenExcuseForm()}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-white border border-zinc-200 hover:border-[#7C1D26]/40 hover:bg-zinc-50 text-zinc-800 text-xs font-bold shadow-xs transition cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-[#7C1D26]" />
                <span>File Excuse Slip</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="p-2 rounded-2xl hover:bg-zinc-200 text-zinc-400 hover:text-zinc-700 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Success Toast */}
        {successToast && (
          <div className="m-4 mb-0 flex items-center gap-2 p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successToast}</span>
          </div>
        )}

        {/* Standing Overview Cards */}
        <div className="p-6 pb-2 grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-2xl bg-zinc-50 border border-zinc-200/80">
            <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Attendance Standing
            </p>
            <div className="flex items-center gap-2 mt-1">
              <span
                className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                  summary.attendance.fdaStanding === "SAFE"
                    ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                    : summary.attendance.fdaStanding === "WARNING"
                    ? "bg-amber-50 text-amber-800 border border-amber-200"
                    : "bg-rose-50 text-rose-800 border border-rose-200"
                }`}
              >
                {summary.attendance.fdaStanding === "SAFE"
                  ? "Safe / Good"
                  : summary.attendance.fdaStanding === "WARNING"
                  ? "Near Cut Limit"
                  : "FDA Risk / Exceeded"}
              </span>
            </div>
            <p className="text-[11px] text-zinc-500 mt-1">
              {summary.attendance.effectiveAbsences} effective absences
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-zinc-50 border border-zinc-200/80">
            <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Attendance Rate
            </p>
            <p className="text-xl font-bold font-mono text-zinc-950 mt-0.5">
              {summary.attendance.attendanceRate}%
            </p>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              {summary.attendance.present} P · {summary.attendance.late} L · {summary.attendance.absent} A
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-zinc-50 border border-zinc-200/80">
            <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Weighted Standing
            </p>
            <p className="text-xl font-bold font-mono text-zinc-950 mt-0.5">
              {summary.grades.finalGrade !== null ? `${summary.grades.finalGrade}%` : "--"}
            </p>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              {summary.grades.isPassing ? "Passing (>= 75%)" : "Needs Improvement"}
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-zinc-50 border border-zinc-200/80">
            <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Philippine Grade Mark
            </p>
            <p className="text-xl font-black font-mono text-[#7C1D26] mt-0.5">
              {summary.grades.letterGrade}
            </p>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              Scale 1.00 (High) to 5.00
            </p>
          </div>
        </div>

        {/* Tab Selection */}
        <div className="flex items-center gap-2 px-4 sm:px-6 border-b border-zinc-200/80 pt-2 overflow-x-auto">
          <button
            onClick={() => setActiveTab("attendance")}
            className={`flex items-center gap-2 px-3 sm:px-4 py-2.5 text-xs font-semibold border-b-2 transition cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "attendance"
                ? "border-[#7C1D26] text-[#7C1D26] font-bold"
                : "border-transparent text-zinc-500 hover:text-zinc-800"
            }`}
          >
            <Calendar className="w-4 h-4 shrink-0" />
            <span>Attendance History ({classAttendance.length} logs)</span>
          </button>

          <button
            onClick={() => setActiveTab("grades")}
            className={`flex items-center gap-2 px-3 sm:px-4 py-2.5 text-xs font-semibold border-b-2 transition cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "grades"
                ? "border-[#7C1D26] text-[#7C1D26] font-bold"
                : "border-transparent text-zinc-500 hover:text-zinc-800"
            }`}
          >
            <TrendingUp className="w-4 h-4 shrink-0" />
            <span>Categorized Assessment Scores</span>
          </button>

          <button
            onClick={() => setActiveTab("notes")}
            className={`flex items-center gap-2 px-3 sm:px-4 py-2.5 text-xs font-semibold border-b-2 transition cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "notes"
                ? "border-[#7C1D26] text-[#7C1D26] font-bold"
                : "border-transparent text-zinc-500 hover:text-zinc-800"
            }`}
          >
            <BookOpen className="w-4 h-4 shrink-0" />
            <span>Class Notes &amp; Announcements{classNotes.length > 0 ? ` (${classNotes.length})` : ""}</span>
          </button>
        </div>

        {/* Tab Content Panes */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {activeTab === "attendance" && (
            <div className="space-y-4">
              {/* Excuse Slips Status Sub-Section */}
              {studentClassExcuses.length > 0 && (
                <div className="p-4 rounded-2xl bg-blue-50/70 border border-blue-200 space-y-2">
                  <span className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-blue-600" />
                    <span>My Submitted Excuse Slips ({studentClassExcuses.length})</span>
                  </span>
                  <div className="space-y-1.5">
                    {studentClassExcuses.map((exc) => (
                      <div
                        key={exc.id}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-white border border-blue-100 text-xs"
                      >
                        <div>
                          <span className="font-mono font-bold text-zinc-900 mr-2">{exc.date}</span>
                          <span className="text-zinc-600">{exc.reason}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-full font-bold text-[10px] uppercase ${
                              exc.status === "approved"
                                ? "bg-emerald-100 text-emerald-800"
                                : exc.status === "declined"
                                ? "bg-rose-100 text-rose-800"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {exc.status}
                          </span>
                          {exc.documentUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                setDocPreviewError(false);
                                setViewingDocModal({
                                  url: exc.documentUrl!,
                                  title: `Excuse Slip - ${exc.date}`,
                                  reason: exc.reason,
                                });
                              }}
                              className="p-1 rounded-md text-blue-600 hover:text-blue-800 hover:bg-blue-50 transition cursor-pointer"
                              title="View attached excuse slip"
                            >
                              <FileText className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {exc.status === "pending" && !isSuspended && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleOpenEditExcuse(exc)}
                                className="p-1 rounded-md text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition cursor-pointer"
                                title="Edit excuse slip"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCancelExcuse(exc)}
                                className="p-1 rounded-md text-rose-500 hover:text-rose-700 hover:bg-rose-50 transition cursor-pointer"
                                title="Cancel excuse slip"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Attendance Table */}
              {classAttendance.length === 0 ? (
                <EmptyState
                  icon={<Calendar className="w-6 h-6" />}
                  title="No attendance records"
                  description="Once your instructor records roll-call for this class, your attendance history will appear here."
                />
              ) : (
              <div className="overflow-x-auto rounded-2xl border border-zinc-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-50 border-b border-zinc-200 font-bold text-zinc-600">
                    <tr>
                      <th className="px-4 py-3">Session Date</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Remarks / Notes</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {classAttendance.map((rec) => {
                        const isAbsentOrLate = rec.status === "A" || rec.status === "L";
                        const hasPendingExcuse = studentClassExcuses.some(
                          (e) => e.date === rec.date && e.status === "pending"
                        );

                        return (
                          <tr key={rec.id} className="hover:bg-zinc-50/80 transition">
                            <td className="px-4 py-3 font-mono font-semibold text-zinc-800">
                              {rec.date}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${
                                  rec.status === "P"
                                    ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                    : rec.status === "L"
                                    ? "bg-amber-50 text-amber-800 border-amber-200"
                                    : rec.status === "E"
                                    ? "bg-blue-50 text-blue-800 border-blue-200"
                                    : "bg-rose-50 text-rose-800 border-rose-200"
                                }`}
                              >
                                {rec.status === "P" && <CheckCircle2 className="w-3.5 h-3.5" />}
                                {rec.status === "L" && <Clock className="w-3.5 h-3.5" />}
                                {rec.status === "E" && <ShieldCheck className="w-3.5 h-3.5" />}
                                {rec.status === "A" && <XCircle className="w-3.5 h-3.5" />}
                                <span>
                                  {rec.status === "P"
                                    ? "Present"
                                    : rec.status === "L"
                                    ? "Late"
                                    : rec.status === "E"
                                    ? "Excused"
                                    : "Absent"}
                                </span>
                              </span>
                            </td>
                            <td className="px-4 py-3 text-zinc-600">
                              {rec.note || "--"}
                            </td>
                            <td className="px-4 py-3 text-right">
                              {isAbsentOrLate && !hasPendingExcuse && !isSuspended && (
                                <button
                                  onClick={() => handleOpenExcuseForm(rec.date)}
                                  className="text-[11px] font-bold text-[#7C1D26] hover:underline cursor-pointer"
                                >
                                  File Excuse
                                </button>
                              )}
                              {hasPendingExcuse && (
                                <span className="text-[11px] text-amber-600 font-medium">
                                  Excuse Pending
                                </span>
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

          {activeTab === "grades" && (
            <div className="space-y-6">
              {classGradeItems.length === 0 ? (
                <EmptyState
                  icon={<TrendingUp className="w-6 h-6" />}
                  title="No grades recorded"
                  description="Your instructor has not published any assessments for this class yet. Your scores will appear here once graded."
                />
              ) : (
              <>
              {/* Category 1: Quizzes */}
              <div className="p-5 rounded-2xl bg-zinc-50/70 border border-zinc-200/80 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-bold text-zinc-900">Quizzes (Weight: 25%)</h4>
                    <p className="text-[11px] text-zinc-500">Short assessments and reading checks</p>
                  </div>
                  <span className="font-mono text-sm font-bold text-purple-900 bg-purple-50 px-2.5 py-1 rounded-xl border border-purple-200">
                    Subtotal: {summary.grades.quizScore.percentage !== null ? `${summary.grades.quizScore.percentage}%` : "--"}
                  </span>
                </div>
                <div className="divide-y divide-zinc-200/60 bg-white rounded-xl border border-zinc-200">
                  {quizzes.length === 0 ? (
                    <p className="p-4 text-xs text-zinc-400 text-center">No quizzes created yet.</p>
                  ) : (
                    quizzes.map((q) => {
                      const grade = studentGrades.find(
                        (g) => g.gradeItemId === q.id && g.studentId === studentId
                      );
                      const hasScore = grade && grade.score !== null && grade.score !== undefined;
                      const pct =
                        hasScore && q.maxScore > 0
                          ? Math.round(((grade.score as number) / q.maxScore) * 100)
                          : null;
                      return (
                        <div key={q.id} className="flex items-center justify-between gap-3 p-3.5 text-xs hover:bg-zinc-50/70 transition">
                          <div className="min-w-0">
                            <span className="font-bold text-zinc-900">{q.title}</span>
                            <span className="text-zinc-400 font-mono text-[11px] ml-2">Date: {q.date}</span>
                            {grade?.feedback && (
                              <p className="text-[11px] text-zinc-500 mt-0.5 italic">
                                Note: {grade.feedback}
                              </p>
                            )}
                          </div>
                          <div className="font-mono flex items-center gap-2 shrink-0">
                            <span className={`font-bold ${hasScore ? "text-zinc-900" : "text-zinc-400 italic"}`}>
                              {hasScore ? `${grade.score} / ${q.maxScore}` : "Unrecorded (--)"}
                            </span>
                            {pct !== null && (
                              <span className="px-2 py-0.5 rounded-lg bg-purple-50 text-purple-800 border border-purple-200 text-[10px] font-bold">
                                {pct}%
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Category 2: Performance Tasks */}
              <div className="p-5 rounded-2xl bg-zinc-50/70 border border-zinc-200/80 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-bold text-zinc-900">Performance Tasks (Weight: 45%)</h4>
                    <p className="text-[11px] text-zinc-500">Essays, laboratory experiments, and group outputs</p>
                  </div>
                  <span className="font-mono text-sm font-bold text-blue-900 bg-blue-50 px-2.5 py-1 rounded-xl border border-blue-200">
                    Subtotal: {summary.grades.ptScore.percentage !== null ? `${summary.grades.ptScore.percentage}%` : "--"}
                  </span>
                </div>
                <div className="divide-y divide-zinc-200/60 bg-white rounded-xl border border-zinc-200">
                  {pts.length === 0 ? (
                    <p className="p-4 text-xs text-zinc-400 text-center">No performance tasks created yet.</p>
                  ) : (
                    pts.map((pt) => {
                      const grade = studentGrades.find(
                        (g) => g.gradeItemId === pt.id && g.studentId === studentId
                      );
                      const hasScore = grade && grade.score !== null && grade.score !== undefined;
                      return (
                        <div key={pt.id} className="flex items-center justify-between p-3 text-xs">
                          <div>
                            <span className="font-bold text-zinc-900">{pt.title}</span>
                            <span className="text-zinc-400 font-mono text-[11px] ml-2">Date: {pt.date}</span>
                          </div>
                          <div className="font-mono">
                            <span className={`font-bold ${hasScore ? "text-zinc-900" : "text-zinc-400 italic"}`}>
                              {hasScore ? `${grade.score} / ${pt.maxScore}` : "Unrecorded (--)"}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Category 3: Major Exams */}
              <div className="p-5 rounded-2xl bg-zinc-50/70 border border-zinc-200/80 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-bold text-zinc-900">Major Examinations (Weight: 30%)</h4>
                    <p className="text-[11px] text-zinc-500">Midterm and Final Term summative examinations</p>
                  </div>
                  <span className="font-mono text-sm font-bold text-amber-900 bg-amber-50 px-2.5 py-1 rounded-xl border border-amber-200">
                    Subtotal: {summary.grades.examScore.percentage !== null ? `${summary.grades.examScore.percentage}%` : "--"}
                  </span>
                </div>
                <div className="divide-y divide-zinc-200/60 bg-white rounded-xl border border-zinc-200">
                  {exams.length === 0 ? (
                    <p className="p-4 text-xs text-zinc-400 text-center">No major exams recorded yet.</p>
                  ) : (
                    exams.map((ex) => {
                      const grade = studentGrades.find(
                        (g) => g.gradeItemId === ex.id && g.studentId === studentId
                      );
                      const hasScore = grade && grade.score !== null && grade.score !== undefined;
                      return (
                        <div key={ex.id} className="flex items-center justify-between p-3 text-xs">
                          <div>
                            <span className="font-bold text-zinc-900">{ex.title}</span>
                            <span className="text-zinc-400 font-mono text-[11px] ml-2">Date: {ex.date}</span>
                          </div>
                          <div className="font-mono">
                            <span className={`font-bold ${hasScore ? "text-zinc-900" : "text-zinc-400 italic"}`}>
                              {hasScore ? `${grade.score} / ${ex.maxScore}` : "Unrecorded (--)"}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
              </>
              )}
            </div>
          )}

          {activeTab === "notes" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-zinc-900">
                    Instructor Notes &amp; Announcements
                  </h4>
                  <p className="text-[11px] text-zinc-500">
                    Updates, reminders, and study materials posted by your course instructor
                  </p>
                </div>
                {classNotes.length > 0 && (
                  <span className="text-[11px] font-semibold text-zinc-500 bg-zinc-100 px-2.5 py-1 rounded-xl">
                    {classNotes.length} note{classNotes.length === 1 ? "" : "s"}
                  </span>
                )}
              </div>

              {isLoadingNotes ? (
                <div className="py-16 flex flex-col items-center justify-center gap-3 text-zinc-400">
                  <Loader2 className="w-6 h-6 animate-spin text-[#7C1D26]" />
                  <p className="text-xs font-semibold">Loading class notes…</p>
                </div>
              ) : classNotes.length === 0 ? (
                <EmptyState
                  icon={<BookOpen className="w-6 h-6" />}
                  title="No class notes yet"
                  description="Your instructor hasn't posted any notes or announcements for this course yet."
                />
              ) : (
                <div className="space-y-3.5">
                  {classNotes.map((note) => (
                    <div
                      key={note.id}
                      className={`p-5 rounded-2xl border transition shadow-xs ${
                        note.isPinned
                          ? "bg-amber-50/40 border-amber-200/90"
                          : "bg-white border-zinc-200/80"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h5 className="text-sm font-bold text-zinc-950">
                              {note.title}
                            </h5>
                            {note.isPinned && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 flex items-center gap-1">
                                <Pin className="w-3 h-3" />
                                Pinned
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

        {/* Excuse Slip Submitter Modal Sub-Overlay */}
        {isFilingExcuse && (
          <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-zinc-950/70 backdrop-blur-md overflow-y-auto animate-in fade-in duration-200">
            <div className="w-full max-w-lg my-auto bg-white rounded-3xl p-6 shadow-2xl border border-zinc-200 space-y-5 relative">
              <div className="flex items-center justify-between pb-1 border-b border-zinc-100">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#7C1D26]" />
                  <h3 className="text-base font-bold text-zinc-950">
                    {editingExcuseId ? "Edit Excuse Slip" : "File Excuse Slip"}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsFilingExcuse(false);
                    setIsCalendarExpanded(false);
                    setEditingExcuseId(null);
                    setEditingOldDocUrl(null);
                  }}
                  className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <form onSubmit={handleSubmitExcuse} className="space-y-4">
                {/* 1. Interactive Calendar Date Picker for Absence Session */}
                <div ref={calendarContainerRef} className="relative">
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-bold text-zinc-700">
                      Absence Session Date:
                    </label>
                    <span className="text-[11px] text-zinc-500 font-medium">
                      {excuseDate ? "Click to change date" : "Click to select date"}
                    </span>
                  </div>

                  {/* Trigger Button to Expand/Collapse Calendar */}
                  <button
                    type="button"
                    onClick={() => setIsCalendarExpanded(!isCalendarExpanded)}
                    aria-expanded={isCalendarExpanded}
                    aria-haspopup="dialog"
                    className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-zinc-200 bg-zinc-50 hover:bg-white text-xs font-semibold text-zinc-900 transition focus:outline-none focus:ring-2 focus:ring-[#7C1D26] cursor-pointer shadow-xs"
                  >
                    <div className="flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-[#7C1D26]" />
                      <span>{excuseDate ? `Selected: ${excuseDate}` : "Select absence session date..."}</span>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 text-zinc-500 transition-transform duration-200 ${
                        isCalendarExpanded ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {/* Floating Calendar Dropdown (does not push down form or expand dialogbox) */}
                  {isCalendarExpanded && (
                    <div className="absolute top-full left-0 right-0 mt-2 z-50 rounded-2xl border border-zinc-200 bg-white p-3.5 space-y-3 shadow-2xl ring-1 ring-black/10 animate-in fade-in zoom-in-95 duration-150">
                      {/* Month Header & Controls */}
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Calendar className="w-4 h-4 text-[#7C1D26]" />
                          <span className="text-xs font-bold text-zinc-900">
                            {calendarViewDate.toLocaleDateString("en-US", {
                              month: "long",
                              year: "numeric",
                            })}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setCalendarViewDate(
                                new Date(
                                  calendarViewDate.getFullYear(),
                                  calendarViewDate.getMonth() - 1,
                                  1
                                )
                              )
                            }
                            className="p-1 rounded-lg hover:bg-zinc-200 text-zinc-600 transition cursor-pointer"
                            aria-label="Previous month"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setCalendarViewDate(new Date())}
                            className="px-2 py-0.5 rounded-lg text-[10px] font-semibold text-zinc-600 hover:bg-zinc-200 transition cursor-pointer"
                          >
                            Current
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setCalendarViewDate(
                                new Date(
                                  calendarViewDate.getFullYear(),
                                  calendarViewDate.getMonth() + 1,
                                  1
                                )
                              )
                            }
                            className="p-1 rounded-lg hover:bg-zinc-200 text-zinc-600 transition cursor-pointer"
                            aria-label="Next month"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Weekday Headers */}
                      <div className="grid grid-cols-7 gap-1 text-center">
                        {CALENDAR_WEEKDAYS.map((w) => (
                          <div
                            key={w}
                            className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider py-1"
                          >
                            {w}
                          </div>
                        ))}
                      </div>

                      {/* Day Cells Grid */}
                      <div className="grid grid-cols-7 gap-1">
                        {Array.from({ length: firstDayWeekday }).map((_, i) => (
                          <div key={`empty-${i}`} className="h-9 rounded-xl" />
                        ))}

                        {daysArray.map((dayNum) => {
                          const dateStr = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(
                            dayNum
                          ).padStart(2, "0")}`;
                          const dayOfWeekIndex = new Date(calYear, calMonth, dayNum).getDay();
                          const isToday = dateStr === todayISO;
                          const isPastDate = Boolean(isMounted && todayISO && dateStr < todayISO);
                          const isClassDay =
                            scheduledDaysSet.has(dayOfWeekIndex) || attendanceByDate.has(dateStr);
                          const attendance = attendanceByDate.get(dateStr);
                          const isAbsent = attendance?.status === "A";
                          const isLate = attendance?.status === "L";
                          const isPresent = attendance?.status === "P";
                          const isExcused =
                            attendance?.status === "E" || excusesByDate.has(dateStr);
                          const isSelected = excuseDate === dateStr;

                          let cellClass =
                            "border border-zinc-200/80 bg-white text-zinc-700 hover:bg-zinc-100";
                          if (isSelected) {
                            cellClass =
                              "bg-[#7C1D26] text-white font-bold ring-2 ring-[#7C1D26] ring-offset-1 border-[#7C1D26] shadow-xs";
                          } else if (isPastDate) {
                            cellClass =
                              "opacity-35 bg-zinc-100 text-zinc-400 border border-zinc-200/60 cursor-not-allowed";
                          } else if (isAbsent) {
                            cellClass =
                              "bg-rose-100 text-rose-900 border-rose-300 font-bold hover:bg-rose-200";
                          } else if (isLate) {
                            cellClass =
                              "bg-amber-100 text-amber-900 border-amber-300 font-bold hover:bg-amber-200";
                          } else if (isExcused) {
                            cellClass =
                              "bg-emerald-50 text-emerald-900 border-emerald-300 font-semibold hover:bg-emerald-100";
                          } else if (isClassDay) {
                            cellClass =
                              "bg-[#7C1D26]/10 text-[#7C1D26] border-[#7C1D26]/20 font-semibold hover:bg-[#7C1D26]/20";
                          }

                          if (isToday && !isSelected && !isPastDate) {
                            cellClass += " ring-2 ring-sky-500 font-bold";
                          }

                          return (
                            <button
                              key={dateStr}
                              type="button"
                              disabled={isPastDate}
                              onClick={() => {
                                if (isPastDate) return;
                                setExcuseDate(dateStr);
                                setFormError(null);
                                setIsCalendarExpanded(false);
                              }}
                              className={`h-9 rounded-xl flex items-center justify-center text-xs transition cursor-pointer ${cellClass}`}
                              title={
                                isPastDate
                                  ? `${dateStr} (Past date — cannot be excused)`
                                  : `${dateStr}${
                                      isAbsent
                                        ? " (Marked Absent)"
                                        : isLate
                                        ? " (Marked Late)"
                                        : isPresent
                                        ? " (Marked Present)"
                                        : isExcused
                                        ? " (Excused)"
                                        : isClassDay
                                        ? " (Class Schedule)"
                                        : ""
                                    }`
                              }
                            >
                              <span className="leading-none">{dayNum}</span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Color Legends (clean color blocks, no bullet dots) */}
                      <div className="pt-2.5 border-t border-zinc-200/80 grid grid-cols-3 sm:grid-cols-6 gap-2 text-[10px] text-zinc-600">
                        <div className="flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded ring-2 ring-sky-500 bg-white shrink-0" />
                          <span className="truncate">Today</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded bg-[#7C1D26]/20 border border-[#7C1D26]/40 shrink-0" />
                          <span className="truncate">Class Day</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded bg-rose-500 shrink-0" />
                          <span className="truncate">Absent</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded bg-amber-500 shrink-0" />
                          <span className="truncate">Late</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded bg-emerald-500 shrink-0" />
                          <span className="truncate">Excused</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded bg-[#7C1D26] shrink-0" />
                          <span className="truncate">Selected</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Selected Date Status Pill */}
                  {excuseDate && (
                    <div
                      className={`mt-2 p-2.5 rounded-xl border text-xs flex items-center justify-between ${
                        selectedAttendance?.status === "A"
                          ? "bg-rose-50 border-rose-200 text-rose-800"
                          : selectedAttendance?.status === "L"
                          ? "bg-amber-50 border-amber-200 text-amber-800"
                          : selectedAttendance?.status === "P"
                          ? "bg-zinc-100 border-zinc-300 text-zinc-700"
                          : "bg-blue-50 border-blue-200 text-blue-900"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Calendar className="w-3.5 h-3.5 shrink-0" />
                        <span className="font-semibold truncate">
                          Selected: <span className="font-mono">{excuseDate}</span>
                          {selectedAttendance?.status === "A" && " • Marked Absent (Eligible)"}
                          {selectedAttendance?.status === "L" && " • Marked Late (Eligible)"}
                          {selectedAttendance?.status === "P" && " • Note: Marked Present"}
                          {!selectedAttendance && " • Class Session"}
                        </span>
                      </div>
                      {selectedAttendance?.status === "A" && (
                        <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-rose-200 text-rose-900 shrink-0">
                          Absent
                        </span>
                      )}
                      {selectedAttendance?.status === "L" && (
                        <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-200 text-amber-900 shrink-0">
                          Late
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* 2. Reason for Absence */}
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    Reason for Absence / Tardiness:
                  </label>
                  <textarea
                    rows={3}
                    value={excuseReason}
                    onChange={(e) => setExcuseReason(e.target.value)}
                    placeholder="Provide a detailed explanation (e.g. Medical emergency, collegiate representation)..."
                    className="w-full px-3 py-2 rounded-xl border border-zinc-200 text-xs text-zinc-900 bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26]"
                  />
                </div>

                {/* 3. Image Upload for Supporting Document */}
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1.5">
                    Medical Certificate / Supporting Document <span className="text-rose-600 font-bold">* (Required)</span>:
                  </label>

                  {imagePreview ? (
                    <div className="p-3 rounded-2xl border border-zinc-200 bg-zinc-50 space-y-2.5">
                      <div className="flex items-start gap-3">
                        {isPdfUrlOrFile(imagePreview, selectedFile) ? (
                          <div className="w-16 h-16 rounded-xl bg-rose-50 border border-rose-200 shrink-0 flex flex-col items-center justify-center text-rose-700">
                            <FileText className="w-6 h-6" />
                            <span className="text-[9px] font-bold uppercase mt-0.5 tracking-wider">PDF</span>
                          </div>
                        ) : (
                          <div className="w-16 h-16 rounded-xl overflow-hidden border border-zinc-200 bg-white shrink-0 flex items-center justify-center">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={imagePreview}
                              alt="Excuse Document Preview"
                              className="w-full h-full object-cover"
                            />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-zinc-900 truncate">
                            {selectedFile?.name || (isPdfUrlOrFile(imagePreview, selectedFile) ? "Medical Certificate (PDF)" : "Attached Document")}
                          </p>
                          <p className="text-[11px] text-zinc-500 mt-0.5">
                            {selectedFile
                              ? `${Math.round(selectedFile.size / 1024)} KB`
                              : isPdfUrlOrFile(imagePreview, selectedFile)
                              ? "PDF Document Attached"
                              : "Document Link Attached"}
                          </p>
                          <div className="flex items-center gap-3 mt-2">
                            <button
                              type="button"
                              onClick={() => {
                                setDocPreviewError(false);
                                setViewingDocModal({
                                  url: imagePreview,
                                  title: selectedFile?.name || `Excuse Document (${excuseDate || "Draft"})`,
                                  reason: excuseReason,
                                });
                              }}
                              className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-700 hover:text-zinc-900 cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              <span>View File</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setImagePreview(null);
                                setSelectedFile(null);
                                setExcuseDocUrl("");
                              }}
                              className="flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:text-rose-700 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Remove File</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label className="border-2 border-dashed border-zinc-300 hover:border-[#7C1D26]/50 hover:bg-[#7C1D26]/[0.02] rounded-2xl p-4 flex flex-col items-center justify-center text-center cursor-pointer transition">
                        <input
                          type="file"
                          accept="image/*,application/pdf"
                          className="hidden"
                          disabled={isProcessingImage}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void handleImageFile(file);
                          }}
                        />
                        {isProcessingImage ? (
                          <Loader2 className="w-6 h-6 text-[#7C1D26] animate-spin mb-1.5" />
                        ) : (
                          <Upload className="w-6 h-6 text-zinc-400 mb-1.5" />
                        )}
                        <span className="text-xs font-bold text-zinc-800">
                          {isProcessingImage ? "Processing file..." : "Click to upload document or drag and drop"}
                        </span>
                        <span className="text-[10px] text-zinc-400 mt-0.5">
                          PDF, PNG, JPG, JPEG or WebP (up to 10MB)
                        </span>
                      </label>

                      {isNativePlatform() && (
                        <button
                          type="button"
                          disabled={isProcessingImage}
                          onClick={async () => {
                            try {
                              const picked = await pickNativeImage("Excuse Slip Photo");
                              if (!picked) return;
                              const file = await dataUrlToFile(
                                picked.dataUrl,
                                `excuse-slip-${Date.now()}.${picked.format || "jpg"}`
                              );
                              await handleImageFile(file);
                            } catch (err) {
                              console.warn("Native excuse photo pick failed:", err);
                            }
                          }}
                          className="mt-2 w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-[#7C1D26]/5 hover:bg-[#7C1D26]/10 border border-[#7C1D26]/20 text-xs font-bold text-[#7C1D26] cursor-pointer disabled:opacity-50"
                        >
                          <Camera className="w-4 h-4" />
                          <span>Take Photo or Pick from Gallery</span>
                        </button>
                      )}

                      <div className="mt-1.5 flex items-center justify-between text-[11px]">
                        <span className="text-zinc-400">Attach doctor&apos;s note or excuse letter</span>
                        <button
                          type="button"
                          onClick={() => setShowUrlInput(!showUrlInput)}
                          className="text-[#7C1D26] hover:underline font-semibold cursor-pointer"
                        >
                          {showUrlInput ? "Hide URL input" : "Or use web link"}
                        </button>
                      </div>
                    </div>
                  )}

                  {showUrlInput && (
                    <div className="mt-2.5">
                      <input
                        type="url"
                        value={excuseDocUrl}
                        onChange={(e) => {
                          const val = e.target.value;
                          setExcuseDocUrl(val);
                          setImagePreview(val.trim() ? val.trim() : null);
                          setSelectedFile(null);
                        }}
                        placeholder="https://hospital.example.com/certificate.pdf"
                        className="w-full px-3 py-2 rounded-xl border border-zinc-200 text-xs text-zinc-900 bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26]"
                      />
                    </div>
                  )}
                </div>

                {/* Action Buttons */}
                <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-100">
                  <button
                    type="button"
                    onClick={() => {
                      setIsFilingExcuse(false);
                      setIsCalendarExpanded(false);
                      setEditingExcuseId(null);
                      setEditingOldDocUrl(null);
                    }}
                    className="px-4 py-2 rounded-xl border border-zinc-200 text-xs font-semibold text-zinc-600 hover:bg-zinc-50 transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isProcessingImage}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#7C1D26] hover:bg-[#5E141B] disabled:opacity-50 text-white text-xs font-bold shadow-sm transition cursor-pointer"
                  >
                    {isProcessingImage ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Check className="w-3.5 h-3.5" />
                    )}
                    <span>{editingExcuseId ? "Save Changes" : "Submit to Instructor"}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Cancel Excuse Slip Confirmation Modal */}
        <CancelExcuseModal
          isOpen={Boolean(pendingCancelExcuse)}
          onClose={() => setPendingCancelExcuse(null)}
          excuseInfo={
            pendingCancelExcuse
              ? {
                  ...pendingCancelExcuse,
                  courseCode: academicClass.courseCode,
                  courseTitle: academicClass.courseTitle,
                }
              : null
          }
          onConfirm={async () => {
            if (pendingCancelExcuse && onCancelExcuseRequest) {
              await onCancelExcuseRequest(
                pendingCancelExcuse.id,
                pendingCancelExcuse.documentUrl
              );
              setSuccessToast("Excuse slip cancelled.");
              setTimeout(() => setSuccessToast(null), 3000);
            }
          }}
        />

        {/* In-page Excuse Document Preview Modal */}
        {viewingDocModal && (
          <div className="fixed inset-0 z-80 flex items-center justify-center p-6 bg-zinc-950/80 backdrop-blur-md animate-in fade-in">
            <div className="w-full max-w-xl bg-white rounded-3xl p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#7C1D26]" />
                    <span>{viewingDocModal.title}</span>
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setViewingDocModal(null);
                    setDocPreviewError(false);
                  }}
                  className="p-1 rounded-lg hover:bg-zinc-100 text-zinc-500 transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {viewingDocModal.reason && (
                <div className="p-3 bg-zinc-50 rounded-xl border border-zinc-200 text-xs text-zinc-700">
                  <span className="font-semibold text-zinc-900">Reason:</span> {viewingDocModal.reason}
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
                ) : viewingDocModal.url.toLowerCase().endsWith(".pdf") ||
                    viewingDocModal.url.includes("application/pdf") ||
                    viewingDocModal.url.startsWith("data:application/pdf") ? (
                  <iframe
                    src={viewingDocModal.url}
                    title="Attached Excuse Document"
                    className="w-full h-[60vh] border-0 rounded-2xl"
                    onError={() => setDocPreviewError(true)}
                  />
                ) : (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={viewingDocModal.url}
                    alt="Attached Excuse Document"
                    className="w-full h-auto max-h-[60vh] object-contain rounded-xl"
                    onError={() => setDocPreviewError(true)}
                  />
                )}
              </div>

              <div className="flex items-center justify-end pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setViewingDocModal(null);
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
      </div>
    </div>
  );
}
