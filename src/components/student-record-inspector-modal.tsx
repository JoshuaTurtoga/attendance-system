"use client";

import React, { useMemo, useState } from "react";
import { useAuth } from "@/features/auth/auth-context";
import type {
  AttendanceRecord,
  AttendanceStatus,
  ClassSession,
  GradeItem,
  RosterStudent,
  StudentGrade,
} from "@/types";
import { saveAttendance, listAttendance } from "@/lib/data/attendance";
import { saveGrades, listStudentGrades } from "@/lib/data/grades";
import { calculateAttendanceMetrics } from "@/lib/attendance/attendance-engine";
import { calculateStudentStanding } from "@/lib/grades/gradebook-engine";
import { X, Calendar, Award, Save, AlertTriangle, Lock } from "lucide-react";

interface StudentRecordInspectorModalProps {
  classId: string;
  courseCode: string;
  student: RosterStudent | null;
  sessions: ClassSession[];
  attendanceRecords: AttendanceRecord[];
  gradeItems: GradeItem[];
  studentGrades: StudentGrade[];
  ubIdUrl?: string;
  isRestricted?: boolean;
  onClose: () => void;
  onAttendanceUpdated: (records: AttendanceRecord[]) => void;
  onGradesUpdated: (grades: StudentGrade[]) => void;
}

const STATUS_OPTIONS: AttendanceStatus[] = ["P", "L", "E", "A"];

export function StudentRecordInspectorModal({
  classId,
  courseCode,
  student,
  sessions,
  attendanceRecords,
  gradeItems,
  studentGrades,
  ubIdUrl,
  isRestricted = false,
  onClose,
  onAttendanceUpdated,
  onGradesUpdated,
}: StudentRecordInspectorModalProps) {
  const { supabase } = useAuth();
  const [activeTab, setActiveTab] = useState<"attendance" | "grades">("attendance");
  const [draftAttendance, setDraftAttendance] = useState<Record<string, AttendanceStatus>>({});
  const [draftScores, setDraftScores] = useState<Record<string, string>>({});
  const [isConfirmingSave, setIsConfirmingSave] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const studentAttendanceMap = useMemo(() => {
    const map: Record<string, AttendanceStatus> = {};
    if (!student) return map;
    for (const r of attendanceRecords) {
      if (r.studentId === student.id) map[r.date] = r.status;
    }
    return map;
  }, [attendanceRecords, student]);

  const studentGradeMap = useMemo(() => {
    const map: Record<string, number | null> = {};
    if (!student) return map;
    for (const g of studentGrades) {
      if (g.studentId === student.id) map[g.gradeItemId] = g.score;
    }
    return map;
  }, [studentGrades, student]);

  const allDates = useMemo(() => {
    const set = new Set<string>();
    for (const s of sessions) set.add(s.date);
    if (student) {
      for (const r of attendanceRecords) {
        if (r.studentId === student.id) set.add(r.date);
      }
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [sessions, attendanceRecords, student]);

  if (!student) return null;

  const isLocked = isRestricted || Boolean(student.isDropped);

  const mergedStatuses: AttendanceStatus[] = allDates
    .map((d) => draftAttendance[d] ?? studentAttendanceMap[d])
    .filter((s): s is AttendanceStatus => Boolean(s));
  const attendanceStats = calculateAttendanceMetrics(mergedStatuses);

  const mergedGradesForStanding: StudentGrade[] = gradeItems.map((item) => {
    const draftVal = draftScores[item.id];
    const score =
      draftVal !== undefined
        ? draftVal.trim() === ""
          ? null
          : Number(draftVal)
        : (studentGradeMap[item.id] ?? null);
    return {
      id: `preview_${item.id}`,
      gradeItemId: item.id,
      studentId: student.id,
      score: score !== null && Number.isFinite(score) ? score : null,
    };
  });
  const gradeStanding = calculateStudentStanding(
    gradeItems,
    mergedGradesForStanding,
    student.id
  );

  const hasAttendanceEdits = Object.keys(draftAttendance).length > 0;
  const hasGradeEdits = Object.keys(draftScores).length > 0;
  const hasChanges = hasAttendanceEdits || hasGradeEdits;

  const handleConfirmSave = async () => {
    if (!supabase || isLocked || !hasChanges || isSaving) return;
    setIsSaving(true);
    try {
      if (hasAttendanceEdits) {
        const upserts = Object.entries(draftAttendance).map(([date, status]) => ({
          studentId: student.id,
          date,
          status,
        }));
        await saveAttendance(supabase, classId, upserts);
        const refreshedAttendance = await listAttendance(supabase, classId);
        onAttendanceUpdated(refreshedAttendance);
      }

      if (hasGradeEdits) {
        const gradeUpserts = Object.entries(draftScores).map(([gradeItemId, raw]) => {
          const trimmed = raw.trim();
          const parsed = trimmed === "" ? null : Number(trimmed);
          return {
            gradeItemId,
            studentId: student.id,
            score: parsed !== null && Number.isFinite(parsed) ? parsed : null,
          };
        });
        await saveGrades(supabase, gradeUpserts, classId);
        const refreshedGrades = await listStudentGrades(supabase, classId);
        onGradesUpdated(refreshedGrades);
      }

      setDraftAttendance({});
      setDraftScores({});
      setIsConfirmingSave(false);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to save student record edits.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white rounded-3xl border border-zinc-200 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-5 border-b border-zinc-100 flex items-start justify-between gap-4 bg-zinc-50/70">
          <div className="flex items-center gap-3 min-w-0">
            {student.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={student.avatarUrl}
                alt={student.firstName}
                className="w-12 h-12 rounded-full object-cover border border-zinc-200 shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-full bg-[#7C1D26]/10 text-[#7C1D26] font-bold text-base flex items-center justify-center shrink-0">
                {student.lastName[0]}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-zinc-950 truncate">
                  {student.lastName}, {student.firstName}{" "}
                  {student.middleInitial ? `${student.middleInitial}` : ""}
                </h3>
                {student.isDropped && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                    Dropped
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-500 font-mono">
                {student.studentNumber} • {student.program} • {student.academicLevel} • {courseCode}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-zinc-200/70 text-zinc-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Dropped Banner */}
        {student.isDropped && (
          <div className="px-5 py-2.5 bg-rose-50 border-b border-rose-200 text-rose-800 text-xs flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>
              This student is dropped ({student.dropReason || "No reason specified"}). Grades and attendance are read-only.
            </span>
          </div>
        )}

        {/* Summary Strip + Tabs */}
        <div className="px-5 pt-3 pb-2 border-b border-zinc-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("attendance")}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                activeTab === "attendance"
                  ? "bg-[#7C1D26] text-white"
                  : "text-zinc-600 hover:bg-zinc-100"
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Attendance ({allDates.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("grades")}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                activeTab === "grades"
                  ? "bg-[#7C1D26] text-white"
                  : "text-zinc-600 hover:bg-zinc-100"
              }`}
            >
              <Award className="w-3.5 h-3.5" />
              <span>Grades ({gradeItems.length})</span>
            </button>
          </div>

          <div className="flex items-center gap-3 text-[11px] font-semibold text-zinc-600">
            <span>
              Eff. Absences:{" "}
              <strong className="text-zinc-900">{attendanceStats.effectiveAbsences}</strong>
            </span>
            <span>
              Standing:{" "}
              <strong className="text-[#7C1D26]">
                {gradeStanding.finalGrade !== null
                  ? `${gradeStanding.finalGrade.toFixed(1)}% (${gradeStanding.letterGrade})`
                  : "No grades"}
              </strong>
            </span>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-3">
          {ubIdUrl && (
            <div className="p-3 rounded-2xl bg-zinc-50 border border-zinc-200/80 flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-700">Linked Student UB ID</span>
              <a
                href={ubIdUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-bold text-[#7C1D26] hover:underline"
              >
                Open UB ID Picture
              </a>
            </div>
          )}

          {activeTab === "attendance" ? (
            allDates.length === 0 ? (
              <p className="text-xs text-zinc-500 text-center py-8">
                No attendance dates recorded for this class yet.
              </p>
            ) : (
              <div className="divide-y divide-zinc-100 border border-zinc-200 rounded-2xl overflow-hidden">
                {allDates.map((date) => {
                  const currentStatus = draftAttendance[date] ?? studentAttendanceMap[date];
                  return (
                    <div
                      key={date}
                      className="px-4 py-2.5 flex items-center justify-between gap-3 bg-white"
                    >
                      <span className="font-mono text-xs font-semibold text-zinc-800">{date}</span>
                      <div className="flex items-center gap-1.5">
                        {STATUS_OPTIONS.map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={isLocked}
                            onClick={() =>
                              setDraftAttendance((prev) => ({ ...prev, [date]: st }))
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                              currentStatus === st
                                ? "bg-[#7C1D26] text-white border-[#7C1D26]"
                                : "bg-zinc-50 text-zinc-600 border-zinc-200 hover:bg-zinc-100"
                            } ${isLocked ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : gradeItems.length === 0 ? (
            <p className="text-xs text-zinc-500 text-center py-8">
              No grade items created for this class yet.
            </p>
          ) : (
            <div className="divide-y divide-zinc-100 border border-zinc-200 rounded-2xl overflow-hidden">
              {gradeItems.map((item) => {
                const savedScore = studentGradeMap[item.id];
                const displayVal =
                  draftScores[item.id] !== undefined
                    ? draftScores[item.id]
                    : savedScore !== null && savedScore !== undefined
                    ? String(savedScore)
                    : "";

                return (
                  <div
                    key={item.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 bg-white"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-zinc-900 truncate">{item.title}</p>
                      <p className="text-[11px] text-zinc-500">
                        {item.category.replace("_", " ")} • TPS: {item.maxScore} • {item.date}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="number"
                        step="any"
                        min={0}
                        max={item.maxScore}
                        disabled={isLocked}
                        value={displayVal}
                        placeholder="—"
                        onChange={(e) =>
                          setDraftScores((prev) => ({
                            ...prev,
                            [item.id]: e.target.value,
                          }))
                        }
                        className="w-20 px-2.5 py-1 rounded-lg border border-zinc-200 text-xs font-mono text-right focus:outline-none focus:ring-2 focus:ring-[#7C1D26]/30 disabled:bg-zinc-100"
                      />
                      <span className="text-xs font-mono text-zinc-400">/ {item.maxScore}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer with Confirmation */}
        <div className="p-4 border-t border-zinc-100 bg-zinc-50/70 flex flex-wrap items-center justify-between gap-3">
          {isConfirmingSave ? (
            <div className="w-full flex flex-wrap items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2">
              <span className="text-xs font-semibold text-amber-900 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                Confirm saving changes to this student&apos;s records?
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsConfirmingSave(false)}
                  className="px-3 py-1 rounded-lg text-xs font-semibold text-zinc-600 hover:bg-zinc-200/70 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleConfirmSave}
                  className="px-3.5 py-1 rounded-lg bg-[#7C1D26] text-white text-xs font-bold hover:bg-[#5E141B] disabled:opacity-50 cursor-pointer"
                >
                  {isSaving ? "Saving..." : "Confirm Save"}
                </button>
              </div>
            </div>
          ) : (
            <>
              <span className="text-[11px] text-zinc-500">
                {hasChanges
                  ? "Unsaved edits pending confirmation."
                  : "All changes saved."}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-zinc-600 hover:bg-zinc-200/60 cursor-pointer"
                >
                  Close
                </button>
                {!isLocked && (
                  <button
                    type="button"
                    disabled={!hasChanges}
                    onClick={() => setIsConfirmingSave(true)}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#7C1D26] text-white text-xs font-bold hover:bg-[#5E141B] disabled:opacity-40 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save Changes</span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
