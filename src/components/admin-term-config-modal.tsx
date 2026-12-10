"use client";

import React, { useState } from "react";
import type { UserProfile } from "@/types";
import {
  type SystemPolicyConfig,
  validateSystemPolicyConfig,
  addDepartment,
  updateDepartment,
  deleteDepartment,
  countUsersInDepartment,
  addAcademicTerm,
  removeAcademicTerm,
  setActiveAcademicTerm,
  DEFAULT_SYSTEM_POLICY,
  parseMiniTermCycles,
} from "@/lib/admin/admin-portal-engine";
import {
  Settings,
  X,
  Plus,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  ShieldCheck,
  Building2,
  Calendar,
  Clock,
  Pencil,
  Users,
} from "lucide-react";
import { parseDepartment } from "@/lib/auth/auth-engine";

interface AdminTermConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialConfig: SystemPolicyConfig;
  onSaveConfig: (
    updatedConfig: SystemPolicyConfig,
    renames?: Array<{ oldDept: string; newDept: string }>,
    deletions?: string[]
  ) => void;
  existingUsers?: UserProfile[];
}

const SUB_CYCLE_PRESETS = [
  { label: "4 Cycles", value: "Prelim, Midterm, Semi-Final, Final" },
  { label: "3 Cycles", value: "Prelim, Midterm, Final" },
  { label: "2 Cycles", value: "Midterm, Final" },
];

function AdminTermConfigModalInner({
  onClose,
  initialConfig,
  onSaveConfig,
  existingUsers = [],
}: Omit<AdminTermConfigModalProps, "isOpen">) {
  const resolvedActive =
    initialConfig.activeTerm && initialConfig.activeTerm !== "No term configured"
      ? initialConfig.activeTerm
      : DEFAULT_SYSTEM_POLICY.activeTerm;

  const [activeTerm, setActiveTerm] = useState(resolvedActive);
  const [academicTerms, setAcademicTerms] = useState<string[]>(() => {
    if (
      initialConfig.academicTerms &&
      initialConfig.academicTerms.length > 0 &&
      initialConfig.academicTerms[0] !== "No term configured"
    ) {
      return initialConfig.academicTerms;
    }
    return DEFAULT_SYSTEM_POLICY.academicTerms || [resolvedActive];
  });

  const [newTermInput, setNewTermInput] = useState("");
  const [confirmTermChange, setConfirmTermChange] = useState<string | null>(null);
  const [confirmDeleteTerm, setConfirmDeleteTerm] = useState<string | null>(null);

  const [miniTerm, setMiniTerm] = useState(
    initialConfig.miniTerm?.trim() || DEFAULT_SYSTEM_POLICY.miniTerm || ""
  );
  const [confirmMiniTermChange, setConfirmMiniTermChange] = useState<string | null>(null);

  const [lateToAbsentRatio, setLateToAbsentRatio] = useState(
    initialConfig.lateToAbsentRatio && initialConfig.lateToAbsentRatio > 0
      ? initialConfig.lateToAbsentRatio
      : DEFAULT_SYSTEM_POLICY.lateToAbsentRatio
  );
  const [maxAbsenceThreshold, setMaxAbsenceThreshold] = useState(
    initialConfig.maxAbsenceThreshold && initialConfig.maxAbsenceThreshold > 0
      ? initialConfig.maxAbsenceThreshold
      : DEFAULT_SYSTEM_POLICY.maxAbsenceThreshold
  );

  const [departments, setDepartments] = useState<string[]>(() => {
    if (initialConfig.departments && initialConfig.departments.length > 0) {
      return [...initialConfig.departments];
    }
    return [...DEFAULT_SYSTEM_POLICY.departments];
  });

  const [newDeptName, setNewDeptName] = useState("");
  const [newDeptCode, setNewDeptCode] = useState("");
  const [editingDept, setEditingDept] = useState<string | null>(null);
  const [editDeptName, setEditDeptName] = useState("");
  const [editDeptCode, setEditDeptCode] = useState("");
  const [renames, setRenames] = useState<Array<{ oldDept: string; newDept: string }>>([]);
  const [deletions, setDeletions] = useState<string[]>([]);
  const [confirmDeleteDept, setConfirmDeleteDept] = useState<{
    dept: string;
    count: number;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const handleAddTerm = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const result = addAcademicTerm(academicTerms, newTermInput);
    if (!result.success) {
      setErrorMsg(result.error || "Failed to add academic term.");
      return;
    }
    setAcademicTerms(result.terms);
    setNewTermInput("");
    if (!activeTerm || activeTerm === "No term configured") {
      setActiveTerm(result.terms[0]);
    }
  };

  const handleRequestSetActiveTerm = (targetTerm: string) => {
    setErrorMsg(null);
    if (targetTerm === activeTerm) return;
    setConfirmTermChange(targetTerm);
  };

  const handleConfirmSetActiveTerm = () => {
    if (!confirmTermChange) return;
    const result = setActiveAcademicTerm(academicTerms, confirmTermChange);
    if (!result.success) {
      setErrorMsg(result.error || "Failed to set active term.");
      setConfirmTermChange(null);
      return;
    }
    setActiveTerm(result.activeTerm);
    setConfirmTermChange(null);
  };

  const handleRequestRemoveTerm = (termToRemove: string) => {
    setErrorMsg(null);
    if (termToRemove.trim().toLowerCase() === activeTerm.trim().toLowerCase()) {
      setErrorMsg("Cannot delete the currently active term. Set another term as active first.");
      return;
    }
    if (academicTerms.length <= 1) {
      setErrorMsg("The institution must maintain at least one academic term.");
      return;
    }
    setConfirmDeleteTerm(termToRemove);
  };

  const handleConfirmDeleteTerm = () => {
    if (!confirmDeleteTerm) return;
    const result = removeAcademicTerm(academicTerms, confirmDeleteTerm, activeTerm);
    if (!result.success) {
      setErrorMsg(result.error || "Failed to remove academic term.");
      setConfirmDeleteTerm(null);
      return;
    }
    setAcademicTerms(result.terms);
    setConfirmDeleteTerm(null);
  };

  const handleAddDepartment = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const result = addDepartment(departments, newDeptName, newDeptCode);
    if (!result.success) {
      setErrorMsg(result.error || "Failed to add department.");
      return;
    }
    setDepartments(result.departments);
    setNewDeptName("");
    setNewDeptCode("");
  };

  const handleStartEdit = (dept: string) => {
    const parsed = parseDepartment(dept);
    setEditingDept(dept);
    setEditDeptName(parsed.name);
    setEditDeptCode(parsed.code);
    setErrorMsg(null);
    setConfirmDeleteDept(null);
  };

  const handleCancelEdit = () => {
    setEditingDept(null);
    setEditDeptName("");
    setEditDeptCode("");
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDept) return;
    setErrorMsg(null);
    const result = updateDepartment(
      departments,
      editingDept,
      editDeptName,
      editDeptCode
    );
    if (!result.success) {
      setErrorMsg(result.error || "Failed to update department.");
      return;
    }
    setDepartments(result.departments);
    if (result.formatted && result.formatted !== editingDept) {
      setRenames((prev) => [
        ...prev.filter((r) => r.oldDept !== editingDept),
        { oldDept: editingDept, newDept: result.formatted! },
      ]);
    }
    setEditingDept(null);
    setEditDeptName("");
    setEditDeptCode("");
  };

  const handleRequestRemove = (deptToRemove: string) => {
    setErrorMsg(null);
    if (departments.length <= 1) {
      setErrorMsg("The institution must maintain at least one department.");
      return;
    }
    const count = countUsersInDepartment(existingUsers, deptToRemove);
    if (count > 0) {
      setConfirmDeleteDept({ dept: deptToRemove, count });
    } else {
      performDelete(deptToRemove);
    }
  };

  const performDelete = (dept: string) => {
    const result = deleteDepartment(departments, dept);
    if (!result.success) {
      setErrorMsg(result.error || "Failed to delete department.");
      return;
    }
    setDepartments(result.departments);
    setDeletions((prev) => [...prev, dept]);
    setConfirmDeleteDept(null);
    if (editingDept === dept) {
      setEditingDept(null);
    }
  };

  const executeSave = () => {
    const proposedConfig: SystemPolicyConfig = {
      activeTerm: activeTerm.trim(),
      academicTerms,
      miniTerm: miniTerm.trim() || undefined,
      lateToAbsentRatio,
      maxAbsenceThreshold,
      departments,
    };

    const validation = validateSystemPolicyConfig(proposedConfig);
    if (!validation.valid) {
      setErrorMsg(validation.error || "Invalid configuration.");
      return;
    }

    onSaveConfig(proposedConfig, renames, deletions);
    setSaveSuccess(true);
    setConfirmMiniTermChange(null);
    setTimeout(() => {
      setSaveSuccess(false);
      onClose();
    }, 900);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    // If the mini-term sub-cycles changed, prompt confirmation first
    const prevMini = (initialConfig.miniTerm || DEFAULT_SYSTEM_POLICY.miniTerm || "").trim();
    const currentMini = miniTerm.trim();

    if (currentMini !== prevMini && confirmMiniTermChange !== currentMini) {
      setConfirmMiniTermChange(currentMini);
      return;
    }

    executeSave();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-md animate-in fade-in duration-200">
      <div className="w-full max-w-xl bg-white rounded-3xl p-6 md:p-8 shadow-2xl border border-zinc-200 space-y-6 max-h-[90dvh] overflow-y-auto">
        <div className="flex items-center justify-between pb-4 border-b border-zinc-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#7C1D26]/10 text-[#7C1D26] flex items-center justify-center">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-zinc-950">
                Institutional Policy &amp; Term Settings
              </h3>
              <p className="text-[11px] text-zinc-400">
                Global attendance policies &amp; academic calendar
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-zinc-100 text-zinc-400 hover:text-zinc-700 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2 animate-in fade-in">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {saveSuccess && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2 animate-in fade-in">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Institutional policies updated successfully.</span>
          </div>
        )}

        {/* ACTIVE TERM SWITCH CONFIRMATION BANNER */}
        {confirmTermChange && (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-3 animate-in fade-in">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-950 space-y-1.5">
                <p className="font-bold text-sm text-amber-900">Switch Active Academic Term?</p>
                <p>
                  You are switching the active institutional term from{" "}
                  <strong>{activeTerm}</strong> to{" "}
                  <strong>{confirmTermChange}</strong>.
                </p>
                <div className="p-2.5 rounded-xl bg-white/80 border border-amber-200/80 text-[11px] text-amber-900 space-y-1">
                  <p className="font-semibold">What will happen:</p>
                  <ul className="list-disc pl-4 space-y-0.5 text-zinc-700">
                    <li>New classes created by faculty will automatically default to <strong>{confirmTermChange}</strong>.</li>
                    <li>Existing classes, enrolled students, and attendance records from previous terms remain safely preserved in the database.</li>
                    <li>You and instructors can still access and filter previous terms at any time.</li>
                  </ul>
                </div>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmTermChange(null)}
                className="px-3 py-1.5 text-xs font-semibold rounded-xl border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSetActiveTerm}
                className="px-3.5 py-1.5 text-xs font-bold rounded-xl bg-amber-600 text-white hover:bg-amber-700 transition cursor-pointer flex items-center gap-1.5 shadow-xs"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Confirm Switch
              </button>
            </div>
          </div>
        )}

        {/* TERM DELETION CONFIRMATION BANNER */}
        {confirmDeleteTerm && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 space-y-3 animate-in fade-in">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="text-xs text-rose-950 space-y-1.5">
                <p className="font-bold text-sm text-rose-900">Confirm Academic Term Deletion</p>
                <p>
                  Are you sure you want to delete <strong>{confirmDeleteTerm}</strong> from the institutional calendar?
                </p>
                <div className="p-2.5 rounded-xl bg-white/80 border border-rose-200/80 text-[11px] text-rose-900 space-y-1">
                  <p className="font-semibold">What will happen if deleting this term:</p>
                  <ul className="list-disc pl-4 space-y-0.5 text-zinc-700">
                    <li>This term will be permanently removed from institutional term selection dropdowns.</li>
                    <li>Faculty will no longer be able to select this term when creating new classes.</li>
                    <li>Any existing classes, schedules, and attendance records created under this term in the past will remain preserved in the database history.</li>
                    <li>You can re-add this term title in the future if needed.</li>
                  </ul>
                </div>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDeleteTerm(null)}
                className="px-3 py-1.5 text-xs font-semibold rounded-xl border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteTerm}
                className="px-3.5 py-1.5 text-xs font-bold rounded-xl bg-rose-600 text-white hover:bg-rose-700 transition cursor-pointer flex items-center gap-1.5 shadow-xs"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Yes, Delete Term
              </button>
            </div>
          </div>
        )}

        {/* SUB-CYCLES CHANGE CONFIRMATION BANNER */}
        {confirmMiniTermChange !== null && (
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-3 animate-in fade-in">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-950 space-y-1.5">
                <p className="font-bold text-sm text-amber-900">Confirm Term Sub-Cycles (Mini-terms) Update</p>
                <p>
                  You are updating the institutional Term Sub-Cycles from{" "}
                  <strong>&quot;{initialConfig.miniTerm || DEFAULT_SYSTEM_POLICY.miniTerm || "None"}&quot;</strong> to{" "}
                  <strong>&quot;{confirmMiniTermChange || "None"}&quot;</strong>.
                </p>
                <div className="p-2.5 rounded-xl bg-white/80 border border-amber-200/80 text-[11px] text-amber-900 space-y-1">
                  <p className="font-semibold">What will happen across the system:</p>
                  <ul className="list-disc pl-4 space-y-0.5 text-zinc-700">
                    <li>The updated grading cycles will automatically reflect across the entire university portal upon saving.</li>
                    <li>Faculty gradebooks and Rapid Grading dialogs will display these periods ({parseMiniTermCycles(confirmMiniTermChange).join(", ") || "None"}) for assessment categorization.</li>
                    <li>Existing assessment scores and student grades are preserved safely in the database and will align under the updated sequence.</li>
                  </ul>
                </div>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmMiniTermChange(null)}
                className="px-3 py-1.5 text-xs font-semibold rounded-xl border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={executeSave}
                className="px-3.5 py-1.5 text-xs font-bold rounded-xl bg-[#7C1D26] text-white hover:bg-[#5E141B] transition cursor-pointer flex items-center gap-1.5 shadow-xs"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Confirm &amp; Apply Update
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-6">
          {/* Academic Term Configuration */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#7C1D26]" />
                Institutional Academic Terms
              </h4>
              <span className="text-[11px] text-zinc-400 font-medium">
                Active term sets the default for new classes
              </span>
            </div>

            {/* List of Academic Terms */}
            <div className="space-y-2">
              {academicTerms.map((t) => {
                const isActive = t.trim().toLowerCase() === activeTerm.trim().toLowerCase();
                const isOnlyOne = academicTerms.length <= 1;
                return (
                  <div
                    key={t}
                    className={`flex items-center justify-between p-3 rounded-2xl border transition ${
                      isActive
                        ? "bg-[#7C1D26]/5 border-[#7C1D26]/30 shadow-xs"
                        : "bg-zinc-50/80 border-zinc-200/80"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Calendar className={`w-4 h-4 ${isActive ? "text-[#7C1D26]" : "text-zinc-400"}`} />
                      <span className={`text-xs font-semibold ${isActive ? "text-[#7C1D26] font-bold" : "text-zinc-800"}`}>
                        {t}
                      </span>
                      {isActive && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          Active
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => handleRequestSetActiveTerm(t)}
                          className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-100 hover:border-zinc-300 transition cursor-pointer"
                        >
                          Set as Active
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRequestRemoveTerm(t)}
                        disabled={isActive || isOnlyOne}
                        title={
                          isActive
                            ? "Active term cannot be deleted. Set another term as active first."
                            : isOnlyOne
                            ? "At least one academic term must be retained."
                            : `Delete term "${t}"`
                        }
                        className={`p-1.5 rounded-lg transition ${
                          isActive || isOnlyOne
                            ? "text-zinc-300 cursor-not-allowed opacity-40"
                            : "text-zinc-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Add Term Form */}
            <div className="flex items-center gap-2 pt-1">
              <input
                type="text"
                value={newTermInput}
                onChange={(e) => setNewTermInput(e.target.value)}
                placeholder="Add new term (e.g. 2nd Semester 2026-2027)"
                className="flex-1 px-3 py-2 text-xs rounded-xl border border-zinc-200 bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26]"
              />
              <button
                type="button"
                onClick={handleAddTerm}
                disabled={!newTermInput.trim()}
                className="px-3 py-2 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 disabled:opacity-50 transition flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Term</span>
              </button>
            </div>

            {/* Sub-cycles input */}
            <div className="pt-2 space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold text-zinc-700">
                  Term Sub-Cycles (Mini-terms):
                </label>
                <span className="text-[11px] text-zinc-400">
                  Grading periods &amp; assessment intervals
                </span>
              </div>
              <input
                type="text"
                value={miniTerm}
                onChange={(e) => setMiniTerm(e.target.value)}
                placeholder="e.g. Prelim, Midterm, Semi-Final, Final"
                className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-xs text-zinc-900 bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26]"
              />
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[10px] text-zinc-400 font-medium mr-1">Presets:</span>
                {SUB_CYCLE_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setMiniTerm(preset.value)}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold border transition cursor-pointer ${
                      miniTerm.trim() === preset.value
                        ? "bg-[#7C1D26]/10 text-[#7C1D26] border-[#7C1D26]/30 font-bold"
                        : "bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50"
                    }`}
                  >
                    {preset.label}: {preset.value}
                  </button>
                ))}
              </div>
              {miniTerm.trim() && (
                <div className="flex items-center gap-1.5 pt-1 flex-wrap">
                  <span className="text-[10px] text-zinc-400 font-medium">Active Sequence:</span>
                  {parseMiniTermCycles(miniTerm).map((cycle, i) => (
                    <span
                      key={cycle + i}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-100 border border-zinc-200 text-[10px] font-bold text-zinc-700"
                    >
                      <span className="text-zinc-400 font-normal">{i + 1}.</span> {cycle}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Attendance Rules (DOCUMENTATION.md § 4.A) */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#7C1D26]" />
              University Attendance Rules &amp; FDA
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-4 rounded-2xl bg-zinc-50 border border-zinc-200 space-y-2">
                <label className="block text-xs font-bold text-zinc-800">
                  Late-to-Absent Ratio (L : A)
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={lateToAbsentRatio}
                    onChange={(e) =>
                      setLateToAbsentRatio(parseInt(e.target.value, 10) || 1)
                    }
                    className="w-20 px-3 py-1.5 rounded-xl border border-zinc-200 text-center text-sm font-bold text-[#7C1D26] bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26]"
                  />
                  <span className="text-xs text-zinc-500">
                    Lates = 1 Absent
                  </span>
                </div>
                <p className="text-[10px] text-zinc-400">
                  Default: 3 Lates count as 1 Absent toward FDA cut-limits.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-zinc-50 border border-zinc-200 space-y-2">
                <label className="block text-xs font-bold text-zinc-800">
                  Maximum Absence Cut-Limit (FDA)
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="number"
                    min={2}
                    max={10}
                    value={maxAbsenceThreshold}
                    onChange={(e) =>
                      setMaxAbsenceThreshold(parseInt(e.target.value, 10) || 2)
                    }
                    className="w-20 px-3 py-1.5 rounded-xl border border-zinc-200 text-center text-sm font-bold text-rose-700 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                  <span className="text-xs text-zinc-500">
                    Absences = FDA
                  </span>
                </div>
                <p className="text-[10px] text-zinc-400">
                  Students crossing this limit trigger Failure Due to Absences.
                </p>
              </div>
            </div>
          </div>

          {/* Academic Departments */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-[#7C1D26]" />
              Academic Departments ({departments.length})
            </h4>

            {/* Inline Editor for Active Editing */}
            {editingDept ? (
              <div className="p-3.5 rounded-2xl bg-amber-50/80 border border-amber-200/90 space-y-2 animate-in fade-in">
                <div className="flex items-center justify-between text-xs font-bold text-amber-900">
                  <span className="flex items-center gap-1.5">
                    <Pencil className="w-3.5 h-3.5 text-amber-700" />
                    Editing Department
                  </span>
                  <button
                    type="button"
                    onClick={handleCancelEdit}
                    className="p-1 rounded-lg text-zinc-400 hover:text-zinc-600 transition cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={editDeptName}
                    onChange={(e) => setEditDeptName(e.target.value)}
                    placeholder="Department Name"
                    className="sm:col-span-2 px-3 py-2 rounded-xl border border-zinc-200 text-xs text-zinc-900 bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26]"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={editDeptCode}
                      onChange={(e) => setEditDeptCode(e.target.value.toUpperCase())}
                      placeholder="Code"
                      className="w-24 px-3 py-2 rounded-xl border border-zinc-200 text-xs text-zinc-900 bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26] uppercase font-mono"
                    />
                    <button
                      type="button"
                      onClick={handleSaveEdit}
                      className="flex-1 px-3 py-2 rounded-xl bg-[#7C1D26] hover:bg-[#5E141B] text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap"
                    >
                      Save
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              /* Add Department Input */
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  value={newDeptName}
                  onChange={(e) => setNewDeptName(e.target.value)}
                  placeholder="Department Name (e.g. College of Pharmacy)"
                  className="sm:col-span-2 px-3.5 py-2 rounded-xl border border-zinc-200 text-xs text-zinc-900 bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26]"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newDeptCode}
                    onChange={(e) => setNewDeptCode(e.target.value.toUpperCase())}
                    placeholder="Code (e.g. COP)"
                    className="w-24 px-3 py-2 rounded-xl border border-zinc-200 text-xs text-zinc-900 bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26] uppercase font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleAddDepartment}
                    className="flex-1 flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add
                  </button>
                </div>
              </div>
            )}

            {/* Confirm Delete Warning Banner */}
            {confirmDeleteDept && (
              <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs space-y-2 animate-in fade-in">
                <div className="flex items-center gap-2 font-bold text-rose-950">
                  <Users className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>Confirm Department Deletion</span>
                </div>
                <p className="leading-relaxed">
                  <strong>{confirmDeleteDept.count} user account(s)</strong> are currently assigned
                  to <strong>{parseDepartment(confirmDeleteDept.dept).name}</strong>. Deleting it will
                  leave their department unassigned.
                </p>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteDept(null)}
                    className="px-3 py-1.5 rounded-lg border border-zinc-200 bg-white text-zinc-700 font-semibold hover:bg-zinc-50 transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => performDelete(confirmDeleteDept.dept)}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold transition cursor-pointer"
                  >
                    Confirm Delete
                  </button>
                </div>
              </div>
            )}

            {/* Departments List Chips */}
            <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto p-2 bg-zinc-50 rounded-2xl border border-zinc-200/80">
              {departments.map((dept) => {
                const { name, code } = parseDepartment(dept);
                const isCurrentEditing = editingDept === dept;
                return (
                  <span
                    key={dept}
                    className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-xs font-medium shadow-xs transition ${
                      isCurrentEditing
                        ? "bg-amber-50 border-amber-300 text-amber-900 ring-2 ring-amber-400/50"
                        : "bg-white border-zinc-200 text-zinc-800"
                    }`}
                    title={code ? `${name} (${code})` : name}
                  >
                    <span className="hidden sm:inline">{name}</span>
                    <span className="sm:hidden">{code}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-zinc-100 text-zinc-600 font-mono font-bold">
                      {code}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleStartEdit(dept)}
                      className="text-zinc-400 hover:text-[#7C1D26] transition cursor-pointer ml-0.5"
                      title="Edit Department"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRequestRemove(dept)}
                      className="text-zinc-400 hover:text-rose-600 transition cursor-pointer ml-0.5"
                      title="Remove Department"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </span>
                );
              })}
            </div>
          </div>

          {/* Notice */}
          <div className="p-3.5 rounded-2xl bg-amber-50/80 border border-amber-200/90 text-amber-900 text-xs flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <p className="text-[11px] leading-relaxed">
              Updates to the FDA cut-limit, late-to-absent ratios, or term sub-cycles take effect across all faculty attendance matrices instantly upon saving.
            </p>
          </div>

          {/* Footer Actions */}
          <div className="pt-2 flex items-center justify-end gap-2 border-t border-zinc-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-zinc-200 text-xs font-semibold text-zinc-600 hover:bg-zinc-50 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-[#7C1D26] hover:bg-[#5E141B] text-white text-xs font-bold shadow-md shadow-[#7C1D26]/20 transition cursor-pointer"
            >
              Save Institutional Policies
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function AdminTermConfigModal(props: AdminTermConfigModalProps) {
  if (!props.isOpen) return null;
  return (
    <AdminTermConfigModalInner
      key={
        props.initialConfig.activeTerm +
        (props.initialConfig.miniTerm ?? "") +
        (props.initialConfig.departments?.length ?? 0)
      }
      {...props}
    />
  );
}
