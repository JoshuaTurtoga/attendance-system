"use client";

import React, { useEffect, useState } from "react";
import type { AcademicClass } from "@/types";
import { useAuth } from "@/features/auth/auth-context";
import { getClassStudentStats } from "@/lib/data/classes";
import {
  canDeleteClass,
  validateClassDeletionConfirmation,
  type ClassEnrolmentSummary,
} from "@/lib/classes/class-lifecycle-engine";
import {
  AlertTriangle,
  X,
  Trash2,
  ShieldAlert,
  CheckCircle2,
} from "lucide-react";

interface DeleteClassModalProps {
  isOpen: boolean;
  onClose: () => void;
  academicClass: AcademicClass | null;
  initialStats?: { enrolledCount: number; verifiedJoinedCount: number };
  onConfirmDelete: (classId: string) => Promise<void>;
}

interface ModalInnerProps {
  academicClass: AcademicClass;
  onClose: () => void;
  initialStats?: { enrolledCount: number; verifiedJoinedCount: number };
  onConfirmDelete: (classId: string) => Promise<void>;
}

function DeleteClassModalInner({
  academicClass,
  onClose,
  initialStats,
  onConfirmDelete,
}: ModalInnerProps) {
  const { supabase, currentUser } = useAuth();
  const [stats, setStats] = useState<ClassEnrolmentSummary>({
    enrolledCount: initialStats?.enrolledCount ?? 0,
    verifiedJoinedCount: initialStats?.verifiedJoinedCount ?? 0,
    hasStudents: (initialStats?.enrolledCount ?? 0) > 0,
  });
  const [isLoadingStats, setIsLoadingStats] = useState(!initialStats && Boolean(supabase));
  const [confirmationInput, setConfirmationInput] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (initialStats || !supabase) return;

    let isMounted = true;
    getClassStudentStats(supabase, academicClass.id)
      .then((res) => {
        if (!isMounted) return;
        setStats({
          enrolledCount: res.enrolledCount,
          verifiedJoinedCount: res.verifiedJoinedCount,
          hasStudents: res.enrolledCount > 0,
        });
      })
      .catch(() => {
        // Fallback: proceed with default stats
      })
      .finally(() => {
        if (isMounted) setIsLoadingStats(false);
      });

    return () => {
      isMounted = false;
    };
  }, [academicClass.id, initialStats, supabase]);

  // Permission pre-check
  if (currentUser) {
    const permission = canDeleteClass(academicClass, currentUser);
    if (!permission.allowed) {
      return (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-md animate-in fade-in duration-200">
          <div className="w-full max-w-md bg-white rounded-3xl p-6 md:p-8 shadow-2xl border border-zinc-200 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-zinc-950">Action Blocked</h3>
                <p className="text-xs text-zinc-400">Class deletion restricted</p>
              </div>
            </div>
            <p className="text-xs text-zinc-600 leading-relaxed">
              {permission.reason || "You are not authorized to delete this class."}
            </p>
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-semibold transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      );
    }
  }

  const validation = validateClassDeletionConfirmation({
    expectedCourseCode: academicClass.courseCode,
    confirmationText: confirmationInput,
    hasStudents: stats.hasStudents,
  });

  const handleDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!validation.valid) {
      setErrorMsg(validation.error || "Please verify confirmation input.");
      return;
    }

    setIsDeleting(true);
    try {
      await onConfirmDelete(academicClass.id);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to delete class.");
      setIsDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-md animate-in fade-in duration-200">
      <div className="w-full max-w-lg bg-white rounded-3xl p-6 md:p-8 shadow-2xl border border-zinc-200 space-y-6 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-zinc-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
              <Trash2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-zinc-950">Delete Academic Class</h3>
              <p className="text-[11px] text-zinc-400">Irreversible class removal</p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isDeleting}
            className="p-1.5 rounded-xl hover:bg-zinc-100 text-zinc-400 hover:text-zinc-700 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Error banner */}
        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2 animate-in fade-in">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleDelete} className="space-y-5">
          {/* Target class card */}
          <div className="p-4 rounded-2xl bg-zinc-50 border border-zinc-200 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-bold text-[#7C1D26] bg-[#7C1D26]/5 px-2 py-0.5 rounded border border-[#7C1D26]/20">
                {academicClass.courseCode} • {academicClass.section}
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-md bg-zinc-200 text-zinc-700 font-bold">
                Join Code: {academicClass.joinCode}
              </span>
            </div>
            <p className="text-sm font-bold text-zinc-950 pt-1">{academicClass.courseTitle}</p>
            <p className="text-xs text-zinc-500">
              {academicClass.units} Units • {academicClass.term}
            </p>
          </div>

          {/* Student warning notice */}
          {isLoadingStats ? (
            <div className="py-4 flex items-center justify-center gap-2 text-zinc-400 text-xs font-medium">
              <div className="w-4 h-4 rounded-full border-2 border-zinc-300 border-t-[#7C1D26] animate-spin" />
              <span>Checking class roster…</span>
            </div>
          ) : stats.hasStudents ? (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-950 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="text-xs space-y-1">
                  <p className="font-bold text-rose-900">
                    Active Roster Records Detected
                  </p>
                  <p className="text-rose-800/90 leading-relaxed text-[11px]">
                    This class currently has <strong>{stats.enrolledCount} enrolled student(s)</strong>
                    {stats.verifiedJoinedCount > 0 && (
                      <>, including <strong>{stats.verifiedJoinedCount} verified student account(s)</strong> who have joined</>
                    )}
                    .
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-white/80 border border-rose-200/80 text-[11px] text-rose-900 space-y-1">
                <p className="font-semibold text-rose-950">Permanent Deletion Scope:</p>
                <ul className="list-disc list-inside text-rose-800 space-y-0.5">
                  <li>Complete student roster and linked account associations</li>
                  <li>All daily roll-call sessions and attendance records (P/L/E/A)</li>
                  <li>All grade items, scoring categories, and recorded grades</li>
                  <li>Pending or resolved student excuse requests and slip attachments</li>
                </ul>
              </div>

              <div className="pt-1">
                <label className="block text-[11px] font-bold text-rose-950 mb-1.5">
                  To confirm, type the course code{" "}
                  <span className="font-mono underline uppercase font-black text-rose-700">
                    {academicClass.courseCode}
                  </span>{" "}
                  below:
                </label>
                <input
                  type="text"
                  required
                  value={confirmationInput}
                  onChange={(e) => setConfirmationInput(e.target.value)}
                  placeholder={`Type "${academicClass.courseCode}" to confirm`}
                  disabled={isDeleting}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-rose-300 text-xs font-mono font-bold text-zinc-900 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500 uppercase placeholder:normal-case placeholder:font-normal"
                />
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-2xl bg-zinc-50 border border-zinc-200 text-zinc-600 text-xs flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                No students are currently enrolled on this roster. Class can be safely deleted.
              </span>
            </div>
          )}

          {/* Footer Actions */}
          <div className="pt-2 flex items-center justify-end gap-2 border-t border-zinc-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isDeleting}
              className="px-4 py-2.5 rounded-xl border border-zinc-200 text-xs font-semibold text-zinc-600 hover:bg-zinc-50 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isDeleting || (stats.hasStudents && !validation.valid)}
              className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold shadow-md shadow-rose-600/20 transition cursor-pointer"
            >
              {isDeleting ? "Deleting Class…" : "Permanently Delete Class"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function DeleteClassModal(props: DeleteClassModalProps) {
  if (!props.isOpen || !props.academicClass) return null;
  return (
    <DeleteClassModalInner
      key={props.academicClass.id}
      {...props}
      academicClass={props.academicClass}
    />
  );
}
