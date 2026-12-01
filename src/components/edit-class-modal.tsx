"use client";

import React, { useState, useEffect } from "react";
import { useAuth } from "@/features/auth/auth-context";
import { fetchSystemPolicy } from "@/lib/data/admin";
import type { AcademicClass, ClassType, ScheduleBlock } from "@/types";
import type { UpdateClassInput } from "@/lib/data/classes";
import { WEEKDAYS, DayOfWeek } from "@/lib/schedule/timetable-engine";
import { X, Plus, Trash2, Pencil } from "lucide-react";

interface EditClassModalProps {
  isOpen: boolean;
  academicClass: AcademicClass;
  onClose: () => void;
  onSave: (input: UpdateClassInput) => Promise<void>;
}

export function EditClassModal({
  isOpen,
  academicClass,
  onClose,
  onSave,
}: EditClassModalProps) {
  const { supabase } = useAuth();
  const [courseCode, setCourseCode] = useState(academicClass.courseCode);
  const [courseTitle, setCourseTitle] = useState(academicClass.courseTitle);
  const [section, setSection] = useState(academicClass.section);
  const [classType, setClassType] = useState<ClassType>(academicClass.classType);
  const [units, setUnits] = useState(academicClass.units);
  const [term, setTerm] = useState(academicClass.term);
  const [miniTerm, setMiniTerm] = useState(academicClass.miniTerm || "");
  const [scheduleBlocks, setScheduleBlocks] = useState<ScheduleBlock[]>(
    academicClass.schedule.length > 0
      ? academicClass.schedule
      : [{ dayOfWeek: "Monday", startTime: "09:00", endTime: "10:30", room: "TBA" }]
  );
  const [availableTerms, setAvailableTerms] = useState<string[]>([
    academicClass.term,
    "1st Semester 2026-2027",
    "2nd Semester 2026-2027",
    "Summer 2027",
  ]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) return;
    void fetchSystemPolicy(supabase).then((policy) => {
      if (policy?.academicTerms && policy.academicTerms.length > 0) {
        const merged = Array.from(new Set([academicClass.term, ...policy.academicTerms]));
        setAvailableTerms(merged);
      }
    });
  }, [supabase, academicClass.term]);

  if (!isOpen) return null;

  const handleBlockChange = (
    index: number,
    field: keyof ScheduleBlock,
    value: string
  ) => {
    setScheduleBlocks((prev) =>
      prev.map((block, i) => (i === index ? { ...block, [field]: value } : block))
    );
  };

  const addBlock = () => {
    const unusedDay: DayOfWeek =
      WEEKDAYS.find((d) => !scheduleBlocks.some((b) => b.dayOfWeek === d)) || "Friday";
    setScheduleBlocks((prev) => [
      ...prev,
      { dayOfWeek: unusedDay, startTime: "09:00", endTime: "10:30", room: "TBA" },
    ]);
  };

  const removeBlock = (index: number) => {
    if (scheduleBlocks.length <= 1) return;
    setScheduleBlocks((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!courseCode.trim() || !courseTitle.trim() || !section.trim()) {
      setError("Course code, title, and section are required.");
      return;
    }
    setIsSubmitting(true);
    try {
      await onSave({
        courseCode: courseCode.trim().toUpperCase(),
        courseTitle: courseTitle.trim(),
        section: section.trim().toUpperCase(),
        classType,
        units: Number(units),
        term,
        miniTerm: miniTerm.trim() || null,
        schedule: scheduleBlocks,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update class.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-md animate-in fade-in duration-150">
      <div className="w-full max-w-2xl bg-white rounded-3xl border border-zinc-200 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-100 bg-zinc-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-[#7C1D26]/10 text-[#7C1D26] flex items-center justify-center">
              <Pencil className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-zinc-950">Edit Class Details</h3>
              <p className="text-[11px] text-zinc-500">
                Update course metadata, units, term, and weekly schedule.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-zinc-200/60 text-zinc-400 hover:text-zinc-700 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto">
          {error && (
            <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-zinc-700 mb-1">
                Course Code *
              </label>
              <input
                type="text"
                required
                value={courseCode}
                onChange={(e) => setCourseCode(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-xs font-mono font-bold bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-700 mb-1">
                Section *
              </label>
              <input
                type="text"
                required
                value={section}
                onChange={(e) => setSection(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-xs font-mono font-bold bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-700 mb-1">
                Class Type
              </label>
              <select
                value={classType}
                onChange={(e) => setClassType(e.target.value as ClassType)}
                className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-xs font-semibold bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26]"
              >
                <option value="Lecture">Lecture</option>
                <option value="Laboratory">Laboratory</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-zinc-700 mb-1">
              Course Title *
            </label>
            <input
              type="text"
              required
              value={courseTitle}
              onChange={(e) => setCourseTitle(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-xs bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-zinc-700 mb-1">
                Units
              </label>
              <input
                type="number"
                min={1}
                max={12}
                value={units}
                onChange={(e) => setUnits(Number(e.target.value))}
                className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-xs font-mono bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-700 mb-1">
                Academic Term
              </label>
              <select
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-xs bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26]"
              >
                {availableTerms.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-700 mb-1">
                Mini-Term (optional)
              </label>
              <input
                type="text"
                value={miniTerm}
                onChange={(e) => setMiniTerm(e.target.value)}
                placeholder="e.g. 1st Term"
                className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-xs bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26]"
              />
            </div>
          </div>

          {/* Schedule Blocks */}
          <div className="space-y-2.5 pt-2 border-t border-zinc-100">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-zinc-800">
                Weekly Schedule Blocks
              </span>
              <button
                type="button"
                onClick={addBlock}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-[11px] font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#7C1D26]" />
                <span>Add Day</span>
              </button>
            </div>

            <div className="space-y-2">
              {scheduleBlocks.map((block, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 gap-2 items-center p-2.5 rounded-2xl bg-zinc-50 border border-zinc-200/80"
                >
                  <select
                    value={block.dayOfWeek}
                    onChange={(e) => handleBlockChange(idx, "dayOfWeek", e.target.value)}
                    className="col-span-4 px-2.5 py-1.5 rounded-xl border border-zinc-200 bg-white text-xs font-medium"
                  >
                    {WEEKDAYS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  <input
                    type="time"
                    value={block.startTime}
                    onChange={(e) => handleBlockChange(idx, "startTime", e.target.value)}
                    className="col-span-3 px-2 py-1.5 rounded-xl border border-zinc-200 bg-white text-xs font-mono"
                  />
                  <input
                    type="time"
                    value={block.endTime}
                    onChange={(e) => handleBlockChange(idx, "endTime", e.target.value)}
                    className="col-span-3 px-2 py-1.5 rounded-xl border border-zinc-200 bg-white text-xs font-mono"
                  />
                  <div className="col-span-2 flex items-center gap-1">
                    <input
                      type="text"
                      value={block.room}
                      onChange={(e) => handleBlockChange(idx, "room", e.target.value)}
                      placeholder="Room"
                      className="w-full px-2 py-1.5 rounded-xl border border-zinc-200 bg-white text-xs"
                    />
                    {scheduleBlocks.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeBlock(idx)}
                        className="p-1 text-zinc-400 hover:text-rose-600 cursor-pointer shrink-0"
                        title="Remove day"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-zinc-600 hover:bg-zinc-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 rounded-xl bg-[#7C1D26] hover:bg-[#5E141B] text-white text-xs font-bold shadow-sm disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
