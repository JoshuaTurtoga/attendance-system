"use client";

import { ClientPortal } from "./client-portal";
import React, { useEffect } from "react";
import type { GradeCategory, GradeItem, RosterStudent, StudentGrade } from "@/types";
import {
  Sparkles,
  X,
  CheckCircle2,
  ChevronRight,
  Plus,
} from "lucide-react";

interface SelectAssessmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (item: GradeItem) => void;
  onCreateNew: () => void;
  gradeItems: GradeItem[];
  students: RosterStudent[];
  studentGrades: StudentGrade[];
}

export function SelectAssessmentModal({
  isOpen,
  onClose,
  onSelect,
  onCreateNew,
  gradeItems,
  students,
  studentGrades,
}: SelectAssessmentModalProps) {
  // Keyboard Escape listener
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  // Compute grading status for each assessment
  const totalStudents = students.length;
  const itemsWithStats = gradeItems.map((item) => {
    const gradedCount = students.filter((s) => {
      const g = studentGrades.find(
        (gr) => gr.gradeItemId === item.id && gr.studentId === s.id
      );
      return g?.score !== null && g?.score !== undefined;
    }).length;
    const pendingCount = Math.max(0, totalStudents - gradedCount);
    const isCompleted = totalStudents > 0 && pendingCount === 0;
    const progressPct =
      totalStudents > 0 ? Math.round((gradedCount / totalStudents) * 100) : 0;

    return {
      item,
      gradedCount,
      pendingCount,
      isCompleted,
      progressPct,
    };
  });

  // Filter out assessments where all students from roster have recorded grades
  const pendingItems = itemsWithStats.filter((i) => !i.isCompleted);

  // Category badge formatting
  const getCategoryBadge = (cat: GradeCategory) => {
    switch (cat) {
      case "quiz":
        return {
          label: "Quiz (25%)",
          className: "bg-purple-100 text-purple-800 border-purple-200",
        };
      case "performance_task":
        return {
          label: "Performance Task (45%)",
          className: "bg-blue-100 text-blue-800 border-blue-200",
        };
      case "exam":
        return {
          label: "Major Exam (30%)",
          className: "bg-amber-100 text-amber-800 border-amber-200",
        };
      default:
        return {
          label: cat,
          className: "bg-zinc-100 text-zinc-800 border-zinc-200",
        };
    }
  };

  return (
    <ClientPortal>
      <div
        className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-zinc-950/70 backdrop-blur-md animate-in fade-in duration-200"
        onClick={onClose}
      >
        <div
          className="w-full max-w-lg bg-white rounded-3xl p-6 md:p-8 shadow-2xl border border-zinc-200 space-y-6 max-h-[90vh] flex flex-col"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-zinc-100 pb-4 shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#7C1D26]/10 text-[#7C1D26] flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-black text-zinc-950 tracking-tight">
                  Launch Rapid Grading
                </h2>
                <p className="text-xs text-zinc-500">
                  Select which assessment column to record grades for
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition cursor-pointer"
              title="Close (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body List */}
          <div className="space-y-4 overflow-y-auto flex-1 pr-1">
            {/* If all assessments are completed */}
            {pendingItems.length === 0 ? (
              <div className="text-center py-6 px-4 rounded-2xl bg-zinc-50 border border-zinc-200 space-y-4">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border border-emerald-200">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-zinc-900">
                    All Assessments Completed
                  </h4>
                  <p className="text-xs text-zinc-500 mt-1 max-w-xs mx-auto">
                    All existing assessments already have grades recorded for all {totalStudents} students on the roster.
                  </p>
                </div>
                <div className="pt-2 flex items-center justify-center">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onCreateNew();
                    }}
                    className="flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#7C1D26] text-white text-xs font-bold hover:bg-[#5E141B] transition cursor-pointer shadow-sm shadow-[#7C1D26]/20"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create New Assessment</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider px-1">
                  Assessments Needing Grades ({pendingItems.length})
                </div>
                <div className="space-y-2">
                  {pendingItems.map(({ item, pendingCount, progressPct }) => {
                    const badge = getCategoryBadge(item.category);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelect(item);
                        }}
                        className="w-full text-left p-4 rounded-2xl border border-zinc-200 hover:border-[#7C1D26]/40 hover:bg-[#7C1D26]/[0.02] bg-white transition group shadow-xs cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 mb-1">
                              <span
                                className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                              <span className="text-[10px] font-mono text-zinc-400">
                                {item.date}
                              </span>
                            </div>
                            <h3 className="text-sm font-bold text-zinc-900 group-hover:text-[#7C1D26] transition-colors truncate">
                              {item.title}
                            </h3>
                            <div className="flex items-center gap-3 text-xs text-zinc-500 mt-1">
                              <span className="font-semibold text-zinc-700">
                                Max {item.maxScore} pts
                              </span>
                              <span>·</span>
                              <span className="text-amber-700 font-semibold bg-amber-50 px-2 py-0.5 rounded border border-amber-200/80">
                                {pendingCount} pending {pendingCount === 1 ? "student" : "students"}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 self-center shrink-0">
                            <div className="text-right">
                              <span className="text-xs font-bold text-zinc-800 font-mono">
                                {progressPct}%
                              </span>
                              <div className="w-16 h-1.5 bg-zinc-100 rounded-full overflow-hidden mt-1">
                                <div
                                  className="h-full bg-[#7C1D26] rounded-full transition-all"
                                  style={{ width: `${progressPct}%` }}
                                />
                              </div>
                            </div>
                            <ChevronRight className="w-4 h-4 text-zinc-400 group-hover:text-[#7C1D26] group-hover:translate-x-0.5 transition" />
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Option to create a new assessment item instead of picking an existing pending one */}
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onCreateNew();
                    }}
                    className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-2xl border border-dashed border-zinc-300 hover:border-[#7C1D26]/50 hover:bg-[#7C1D26]/[0.03] text-xs font-bold text-zinc-700 hover:text-[#7C1D26] transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#7C1D26]" />
                    <span>Create New Assessment Column</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </ClientPortal>
  );
}
