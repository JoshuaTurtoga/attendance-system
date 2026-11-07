"use client";

import React, { useEffect, useMemo, useState } from "react";
import type { AcademicClass, ScheduleBlock } from "@/types";
import {
  validateAndComputeScheduleDates,
  computePresetDateRange,
} from "@/lib/attendance/session-engine";
import {
  CalendarDays,
  X,
  Clock,
  MapPin,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Calendar,
} from "lucide-react";

export interface GenerateSessionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  academicClass: AcademicClass;
  onGenerate: (dates: string[]) => Promise<void>;
}

export function GenerateSessionsModal({
  isOpen,
  onClose,
  academicClass,
  onGenerate,
}: GenerateSessionsModalProps) {
  // Default to a 16-18 week window starting from class term or current date
  const [startDate, setStartDate] = useState(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  });

  const [endDate, setEndDate] = useState(() => {
    const end = new Date();
    end.setDate(end.getDate() + 18 * 7 - 1);
    const y = end.getFullYear();
    const m = String(end.getMonth() + 1).padStart(2, "0");
    const d = String(end.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  });

  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isGenerating) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isGenerating, onClose]);

  const scheduleBlocks: ScheduleBlock[] = useMemo(
    () => academicClass.schedule || [],
    [academicClass.schedule]
  );

  // Live computation of matching dates
  const computation = useMemo(() => {
    return validateAndComputeScheduleDates(scheduleBlocks, startDate, endDate);
  }, [scheduleBlocks, startDate, endDate]);

  if (!isOpen) return null;

  const handleApplyPreset = (preset: "18weeks" | "9weeks" | "4weeks") => {
    const base = startDate || new Date().toISOString().split("T")[0];
    const range = computePresetDateRange(preset, base);
    setStartDate(range.startDate);
    setEndDate(range.endDate);
    setErrorMessage(null);
  };

  const handleConfirm = async () => {
    if (!computation.valid || computation.count === 0) {
      setErrorMessage(computation.error || "Please select a valid date range.");
      return;
    }

    setErrorMessage(null);
    setIsGenerating(true);
    try {
      await onGenerate(computation.dates);
      onClose();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to generate session dates.");
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="generate-dates-title"
      className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-md overflow-y-auto animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isGenerating) onClose();
      }}
    >
      <div className="w-full max-w-lg my-auto bg-white rounded-3xl p-6 md:p-7 shadow-2xl border border-zinc-200 space-y-5 animate-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#7C1D26]/10 text-[#7C1D26] flex items-center justify-center shrink-0 shadow-xs">
              <CalendarDays className="w-5 h-5" />
            </div>
            <div>
              <h3 id="generate-dates-title" className="text-base font-bold text-zinc-950">
                Generate Class Sessions
              </h3>
              <p className="text-xs text-zinc-400">
                {academicClass.courseCode} — {academicClass.courseTitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isGenerating}
            className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 transition cursor-pointer disabled:opacity-50"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Schedule Summary */}
        <div className="rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-3.5 space-y-2">
          <span className="text-[11px] font-bold text-zinc-500 uppercase tracking-wider block">
            Class Weekly Schedule
          </span>
          {scheduleBlocks.length === 0 ? (
            <div className="flex items-center gap-2 text-xs text-amber-700">
              <AlertTriangle className="w-4 h-4" />
              <span>No weekly schedule set for this class. Please configure days first.</span>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {scheduleBlocks.map((block, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white border border-zinc-200 text-xs text-zinc-700 shadow-2xs"
                >
                  <span className="font-bold text-[#7C1D26]">{block.dayOfWeek}</span>
                  <span className="text-zinc-400">•</span>
                  <Clock className="w-3 h-3 text-zinc-400" />
                  <span>
                    {block.startTime} – {block.endTime}
                  </span>
                  {block.room && (
                    <>
                      <span className="text-zinc-400">•</span>
                      <MapPin className="w-3 h-3 text-zinc-400" />
                      <span className="text-zinc-500">{block.room}</span>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Date Range Inputs */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-zinc-700">
              Semester Date Range:
            </label>
            {/* Quick Presets */}
            <div className="flex items-center gap-1 text-[11px]">
              <span className="text-zinc-400 mr-1">Presets:</span>
              <button
                type="button"
                onClick={() => handleApplyPreset("18weeks")}
                className="px-2 py-0.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-700 font-semibold transition cursor-pointer"
              >
                18 Wks
              </button>
              <button
                type="button"
                onClick={() => handleApplyPreset("9weeks")}
                className="px-2 py-0.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-700 font-semibold transition cursor-pointer"
              >
                9 Wks
              </button>
              <button
                type="button"
                onClick={() => handleApplyPreset("4weeks")}
                className="px-2 py-0.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-700 font-semibold transition cursor-pointer"
              >
                4 Wks
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <span className="block text-[11px] font-medium text-zinc-500 mb-1">
                Start Date:
              </span>
              <div className="relative">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    setErrorMessage(null);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 text-xs font-mono text-zinc-900 bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26] transition cursor-pointer"
                />
              </div>
            </div>
            <div>
              <span className="block text-[11px] font-medium text-zinc-500 mb-1">
                End Date:
              </span>
              <div className="relative">
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => {
                    setEndDate(e.target.value);
                    setErrorMessage(null);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 text-xs font-mono text-zinc-900 bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26] transition cursor-pointer"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Live Calculation Feedback */}
        {computation.valid ? (
          <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                Found {computation.count} matching class session{computation.count === 1 ? "" : "s"}
              </span>
            </div>
            {/* Preview Dates Chips */}
            <div className="flex flex-wrap gap-1 pt-1">
              {computation.dates.slice(0, 8).map((d) => (
                <span
                  key={d}
                  className="px-2 py-0.5 rounded-md bg-white border border-emerald-200 text-[10px] font-mono text-emerald-800"
                >
                  {d}
                </span>
              ))}
              {computation.count > 8 && (
                <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-[10px] font-semibold text-emerald-800">
                  +{computation.count - 8} more
                </span>
              )}
            </div>
            <p className="text-[11px] text-emerald-700 pt-0.5">
              Existing attendance entries and student marks on these dates will remain safe and untouched.
            </p>
          </div>
        ) : (
          <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{computation.error || "Please select valid start and end dates."}</span>
          </div>
        )}

        {errorMessage && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-100">
          <button
            type="button"
            onClick={onClose}
            disabled={isGenerating}
            className="px-4 py-2.5 rounded-xl border border-zinc-200 text-xs font-semibold text-zinc-600 hover:bg-zinc-50 transition cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!computation.valid || computation.count === 0 || isGenerating}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#7C1D26] hover:bg-[#5E141B] disabled:opacity-40 text-white text-xs font-bold shadow-sm transition cursor-pointer"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Generating Sessions...</span>
              </>
            ) : (
              <>
                <Calendar className="w-3.5 h-3.5" />
                <span>
                  {computation.count > 0
                    ? `Generate ${computation.count} Session${computation.count === 1 ? "" : "s"}`
                    : "Generate Sessions"}
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
