"use client";

import { ClientPortal } from "./client-portal";
import React, { useState } from "react";
import { useAuth } from "@/features/auth/auth-context";
import { useOffline } from "@/features/offline/offline-context";
import { generateOfflineGradeItemId } from "@/lib/offline/conflict-engine";
import { isLikelyNetworkError } from "@/lib/offline/offline-db";
import { createGradeItem } from "@/lib/data/grades";
import type { GradeCategory, GradeItem } from "@/types";
import {
  TrendingUp,
  X,
  Calendar,
  Sparkles,
  Award,
  Layers,
  Loader2,
  WifiOff,
} from "lucide-react";

interface CreateGradeItemModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (newItem: GradeItem, startGradingNow: boolean) => void | Promise<void>;
  classId: string;
}

export function CreateGradeItemModal({
  isOpen,
  onClose,
  onSave,
  classId,
}: CreateGradeItemModalProps) {
  const { supabase } = useAuth();
  const { isOnline, queueMutation } = useOffline();
  const [category, setCategory] = useState<GradeCategory>("quiz");
  const [title, setTitle] = useState("");
  const [maxScore, setMaxScore] = useState<number>(20);
  const [weightPercentage, setWeightPercentage] = useState<number>(25);
  const [date, setDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleCategoryChange = (cat: GradeCategory) => {
    setCategory(cat);
    if (cat === "quiz") {
      setMaxScore(20);
      setWeightPercentage(25);
    } else if (cat === "exam") {
      setMaxScore(100);
      setWeightPercentage(30);
    } else if (cat === "performance_task") {
      setMaxScore(50);
      setWeightPercentage(45);
    }
  };

  const handleSetToday = () => {
    setDate(new Date().toISOString().split("T")[0]);
  };

  const handleSubmit = async (startGradingNow: boolean) => {
    if (!title.trim()) {
      setError("Please provide an assessment activity title.");
      return;
    }

    if (maxScore <= 0 || isNaN(maxScore)) {
      setError("Max score must be a positive number.");
      return;
    }

    setIsSubmitting(true);
    setError(null);

    const trimmedTitle = title.trim();
    const numericMax = Number(maxScore);
    const numericWeight = Number(weightPercentage) || 25;

    const createOfflineItem = async () => {
      const tempId = generateOfflineGradeItemId();
      const offlineItem: GradeItem = {
        id: tempId,
        classId,
        category,
        title: trimmedTitle,
        maxScore: numericMax,
        weightPercentage: numericWeight,
        date,
      };
      await queueMutation({
        kind: "grade_item_create",
        entityKey: `grade_item::${tempId}`,
        label: `New Assessment: ${trimmedTitle}`,
        classId,
        baseValue: null,
        localValue: {
          category,
          title: trimmedTitle,
          maxScore: numericMax,
          weightPercentage: numericWeight,
          date,
        },
        payload: {
          tempId,
          classId,
          category,
          title: trimmedTitle,
          maxScore: numericMax,
          weightPercentage: numericWeight,
          date,
        },
      });
      await onSave(offlineItem, startGradingNow);
      onClose();
    };

    try {
      if (!isOnline) {
        await createOfflineItem();
        return;
      }

      let createdItem: GradeItem;

      if (supabase) {
        createdItem = await createGradeItem(supabase, classId, {
          category,
          title: trimmedTitle,
          maxScore: numericMax,
          weightPercentage: numericWeight,
          date,
        });
      } else {
        createdItem = {
          id:
            typeof crypto !== "undefined" && crypto.randomUUID
              ? crypto.randomUUID()
              : `gi_${Date.now()}`,
          classId,
          category,
          title: trimmedTitle,
          maxScore: numericMax,
          weightPercentage: numericWeight,
          date,
        };
      }

      await onSave(createdItem, startGradingNow);
      onClose();
    } catch (err: unknown) {
      if (isLikelyNetworkError(err)) {
        await createOfflineItem();
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : "Failed to create assessment item. Please try again."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ClientPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-grade-item-title"
        className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-zinc-950/65 backdrop-blur-sm animate-in fade-in duration-150"
        onClick={() => {
          if (!isSubmitting) onClose();
        }}
      >
        <div
          className="w-full max-w-lg max-h-[88dvh] flex flex-col bg-white rounded-3xl shadow-2xl border border-zinc-200/80 overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Pinned Header */}
          <div className="px-5 py-3.5 sm:px-6 sm:py-4 border-b border-zinc-100 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-2xl bg-[#7C1D26]/10 text-[#7C1D26] flex items-center justify-center shrink-0">
                <TrendingUp className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2
                  id="create-grade-item-title"
                  className="text-base font-bold text-zinc-950 tracking-tight truncate"
                >
                  Add a Grade to Record
                </h2>
                <p className="text-[11px] text-zinc-500 truncate">
                  Create a quiz, exam, or performance task
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              aria-label="Close modal"
              className="p-1.5 rounded-xl text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition cursor-pointer shrink-0 disabled:opacity-50"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Scrollable Form Body */}
          <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6 sm:py-5 space-y-3.5">
            {error && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                {error}
              </div>
            )}

            {!isOnline && (
              <div className="p-2.5 rounded-xl bg-amber-50/90 border border-amber-200/80 text-amber-900 text-[11px] leading-relaxed flex items-start gap-2">
                <WifiOff className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                <span>
                  <strong>Offline Mode:</strong> Saved locally and synced automatically once internet returns.
                </span>
              </div>
            )}

            {/* Category Selector */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-zinc-700 uppercase tracking-wider">
                Assessment Category
              </label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => handleCategoryChange("quiz")}
                  className={`p-2 sm:p-2.5 rounded-2xl border text-center transition cursor-pointer ${
                    category === "quiz"
                      ? "border-[#7C1D26] bg-[#7C1D26]/5 text-[#7C1D26] font-bold shadow-xs"
                      : "border-zinc-200 hover:bg-zinc-50 text-zinc-600 font-medium"
                  }`}
                >
                  <Award className="w-4 h-4 mx-auto mb-1 opacity-75" />
                  <span className="text-[11px] sm:text-xs block leading-tight">
                    Quizzes (25%)
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleCategoryChange("performance_task")}
                  className={`p-2 sm:p-2.5 rounded-2xl border text-center transition cursor-pointer ${
                    category === "performance_task"
                      ? "border-[#7C1D26] bg-[#7C1D26]/5 text-[#7C1D26] font-bold shadow-xs"
                      : "border-zinc-200 hover:bg-zinc-50 text-zinc-600 font-medium"
                  }`}
                >
                  <Layers className="w-4 h-4 mx-auto mb-1 opacity-75" />
                  <span className="text-[11px] sm:text-xs block leading-tight">
                    PTs (45%)
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleCategoryChange("exam")}
                  className={`p-2 sm:p-2.5 rounded-2xl border text-center transition cursor-pointer ${
                    category === "exam"
                      ? "border-[#7C1D26] bg-[#7C1D26]/5 text-[#7C1D26] font-bold shadow-xs"
                      : "border-zinc-200 hover:bg-zinc-50 text-zinc-600 font-medium"
                  }`}
                >
                  <Sparkles className="w-4 h-4 mx-auto mb-1 opacity-75" />
                  <span className="text-[11px] sm:text-xs block leading-tight">
                    Exam (30%)
                  </span>
                </button>
              </div>
            </div>

            {/* Title Input */}
            <div className="space-y-1">
              <label className="text-xs font-bold text-zinc-700">
                Assessment Title / Name
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setError(null);
                }}
                placeholder="e.g. Quiz 3: Normalization & Functional Dependency"
                className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-xs text-zinc-900 bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26] transition"
              />
            </div>

            {/* Max Score & Date */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-bold text-zinc-700 block truncate">
                  Total Score (TPS)
                </label>
                <input
                  type="number"
                  min="1"
                  value={maxScore}
                  onChange={(e) => setMaxScore(Number(e.target.value))}
                  className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-xs font-mono font-bold text-zinc-900 bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26] transition"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1">
                  <label className="text-xs font-bold text-zinc-700">Date</label>
                  <button
                    type="button"
                    onClick={handleSetToday}
                    className="text-[10px] font-bold text-[#7C1D26] hover:underline cursor-pointer"
                  >
                    Today
                  </button>
                </div>
                <div className="relative">
                  <Calendar className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full pl-8 pr-2.5 py-2 rounded-xl border border-zinc-200 text-xs font-mono text-zinc-800 bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26] transition"
                  />
                </div>
              </div>
            </div>

            {/* Optional Notes */}
            <div className="space-y-1">
              <label className="text-xs font-bold text-zinc-700">
                Optional Notes
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Instructions or remarks for this activity..."
                className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-xs text-zinc-900 bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26] transition min-h-[56px] resize-none"
              />
            </div>
          </div>

          {/* Pinned Footer */}
          <div className="px-5 py-3 sm:px-6 sm:py-3.5 bg-zinc-50/70 border-t border-zinc-100 shrink-0">
            <div className="flex flex-col gap-2 sm:flex-row-reverse sm:items-center sm:justify-start">
              <button
                type="button"
                onClick={() => void handleSubmit(true)}
                disabled={isSubmitting}
                className="w-full sm:w-auto flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#7C1D26] hover:bg-[#5E141B] disabled:opacity-60 text-white text-xs font-bold shadow-sm shadow-[#7C1D26]/20 transition cursor-pointer whitespace-nowrap"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Save & Record Grades Now</span>
                  </>
                )}
              </button>

              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-row sm:items-center sm:gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="px-3.5 py-2.5 rounded-xl border border-zinc-200 bg-white text-xs font-semibold text-zinc-600 hover:bg-zinc-50 disabled:opacity-50 transition cursor-pointer whitespace-nowrap"
                >
                  Cancel
                </button>

                <button
                  type="button"
                  onClick={() => void handleSubmit(false)}
                  disabled={isSubmitting}
                  className="px-3.5 py-2.5 rounded-xl border border-zinc-200 bg-white text-xs font-bold text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 transition cursor-pointer whitespace-nowrap"
                >
                  {isSubmitting ? (
                    <span className="inline-flex items-center justify-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving...</span>
                    </span>
                  ) : (
                    "Save Activity Only"
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </ClientPortal>
  );
}
