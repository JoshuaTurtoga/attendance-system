"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, Trash2, X, Calendar, FileText, Loader2 } from "lucide-react";

export interface CancelExcuseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
  excuseInfo?: {
    id: string;
    date: string;
    reason?: string;
    documentUrl?: string;
    courseCode?: string;
    courseTitle?: string;
  } | null;
}

export function CancelExcuseModal({
  isOpen,
  onClose,
  onConfirm,
  excuseInfo,
}: CancelExcuseModalProps) {
  const [isDeleting, setIsDeleting] = useState(false);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isDeleting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isDeleting, onClose]);

  if (!isOpen || !excuseInfo) return null;

  const handleConfirm = async () => {
    try {
      setIsDeleting(true);
      await onConfirm();
      onClose();
    } catch {
      // Handled by caller
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-excuse-title"
      className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-md animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isDeleting) onClose();
      }}
    >
      <div className="w-full max-w-md bg-white rounded-3xl p-6 shadow-2xl border border-zinc-200 space-y-5 animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0 shadow-xs">
              <Trash2 className="w-5 h-5" />
            </div>
            <div>
              <h3 id="cancel-excuse-title" className="text-base font-bold text-zinc-950">
                Cancel Excuse Slip
              </h3>
              <p className="text-xs text-zinc-400">Permanently remove submitted request</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isDeleting}
            className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 transition cursor-pointer disabled:opacity-50"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Excuse Details Summary Card */}
        <div className="rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-3.5 space-y-2 text-xs">
          {(excuseInfo.courseCode || excuseInfo.courseTitle) && (
            <div className="flex items-center justify-between text-zinc-700 font-semibold">
              <span className="text-zinc-500 font-medium">Subject:</span>
              <span className="truncate max-w-[240px] text-zinc-900">
                {excuseInfo.courseCode ? `${excuseInfo.courseCode} — ` : ""}
                {excuseInfo.courseTitle || ""}
              </span>
            </div>
          )}

          <div className="flex items-center justify-between text-zinc-700">
            <span className="flex items-center gap-1.5 text-zinc-500 font-medium">
              <Calendar className="w-3.5 h-3.5 text-[#7C1D26]" />
              Absence Session:
            </span>
            <span className="font-semibold text-zinc-900">{excuseInfo.date}</span>
          </div>

          {excuseInfo.reason && (
            <div className="pt-1.5 border-t border-zinc-200/60">
              <span className="block text-[11px] font-medium text-zinc-500 mb-0.5">Reason:</span>
              <p className="text-xs text-zinc-800 italic line-clamp-2">
                &ldquo;{excuseInfo.reason}&rdquo;
              </p>
            </div>
          )}

          {excuseInfo.documentUrl && (
            <div className="pt-1.5 border-t border-zinc-200/60 flex items-center gap-1.5 text-[11px] text-zinc-600">
              <FileText className="w-3.5 h-3.5 text-rose-600 shrink-0" />
              <span>Attached document will be deleted to free storage.</span>
            </div>
          )}
        </div>

        {/* Warning Alert Callout */}
        <div className="p-3 rounded-2xl bg-rose-50/80 border border-rose-200/80 text-rose-900 text-xs flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Are you sure you want to cancel this pending excuse slip? This action cannot be undone
            and your instructor will no longer see this request.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-100">
          <button
            type="button"
            onClick={onClose}
            disabled={isDeleting}
            className="px-4 py-2 rounded-xl border border-zinc-200 text-xs font-semibold text-zinc-600 hover:bg-zinc-50 transition cursor-pointer disabled:opacity-50"
          >
            Keep Slip
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isDeleting}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-sm transition cursor-pointer disabled:opacity-50"
          >
            {isDeleting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Cancelling...</span>
              </>
            ) : (
              <>
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Excuse Slip</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

