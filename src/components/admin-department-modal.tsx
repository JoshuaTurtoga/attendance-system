"use client";

import React, { useState } from "react";
import type { UserProfile } from "@/types";
import {
  addDepartment,
  updateDepartment,
  deleteDepartment,
  countUsersInDepartment,
} from "@/lib/admin/admin-portal-engine";
import { parseDepartment } from "@/lib/auth/auth-engine";
import {
  Building2,
  X,
  AlertTriangle,
  Pencil,
  Trash2,
  Plus,
  Users,
  ShieldAlert,
} from "lucide-react";

export type DepartmentModalMode =
  | { type: "add" }
  | { type: "edit"; department: string }
  | { type: "delete"; department: string; userCount: number };

interface AdminDepartmentModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: DepartmentModalMode | null;
  departments: string[];
  existingUsers: UserProfile[];
  onAdd: (name: string, code: string) => Promise<void> | void;
  onEdit: (oldDept: string, newName: string, newCode: string) => Promise<void> | void;
  onDelete: (dept: string) => Promise<void> | void;
}

interface ModalInnerProps {
  mode: DepartmentModalMode;
  onClose: () => void;
  departments: string[];
  existingUsers: UserProfile[];
  onAdd: (name: string, code: string) => Promise<void> | void;
  onEdit: (oldDept: string, newName: string, newCode: string) => Promise<void> | void;
  onDelete: (dept: string) => Promise<void> | void;
}

function DepartmentModalInner({
  mode,
  onClose,
  departments,
  existingUsers,
  onAdd,
  onEdit,
  onDelete,
}: ModalInnerProps) {
  const initial =
    mode.type === "edit" ? parseDepartment(mode.department) : { name: "", code: "" };
  const [name, setName] = useState(initial.name);
  const [code, setCode] = useState(initial.code);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (mode.type === "add") {
      const check = addDepartment(departments, name, code);
      if (!check.success) {
        setErrorMsg(check.error || "Failed to add department.");
        return;
      }
      setIsSubmitting(true);
      try {
        await onAdd(name.trim(), code.trim());
        onClose();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Failed to add department.");
      } finally {
        setIsSubmitting(false);
      }
    } else if (mode.type === "edit") {
      const check = updateDepartment(departments, mode.department, name, code);
      if (!check.success) {
        setErrorMsg(check.error || "Failed to update department.");
        return;
      }
      setIsSubmitting(true);
      try {
        await onEdit(mode.department, name.trim(), code.trim());
        onClose();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Failed to update department.");
      } finally {
        setIsSubmitting(false);
      }
    } else if (mode.type === "delete") {
      const check = deleteDepartment(departments, mode.department);
      if (!check.success) {
        setErrorMsg(check.error || "Failed to delete department.");
        return;
      }
      setIsSubmitting(true);
      try {
        await onDelete(mode.department);
        onClose();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Failed to delete department.");
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  const parsedCurrent =
    mode.type !== "add" ? parseDepartment(mode.department) : null;
  const assignedUsersCount =
    mode.type === "delete"
      ? mode.userCount
      : mode.type === "edit"
      ? countUsersInDepartment(existingUsers, mode.department)
      : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-md animate-in fade-in duration-200">
      <div className="w-full max-w-lg bg-white rounded-3xl p-6 md:p-8 shadow-2xl border border-zinc-200 space-y-6 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-zinc-100">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-2xl flex items-center justify-center ${
                mode.type === "delete"
                  ? "bg-rose-100 text-rose-700"
                  : "bg-[#7C1D26]/10 text-[#7C1D26]"
              }`}
            >
              {mode.type === "add" && <Plus className="w-5 h-5" />}
              {mode.type === "edit" && <Pencil className="w-5 h-5" />}
              {mode.type === "delete" && <Trash2 className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="text-base font-bold text-zinc-950">
                {mode.type === "add" && "Add New Academic Department"}
                {mode.type === "edit" && "Edit Academic Department"}
                {mode.type === "delete" && "Delete Academic Department"}
              </h3>
              <p className="text-[11px] text-zinc-400">
                {mode.type === "add" && "Register a new institutional department or college"}
                {mode.type === "edit" && "Update the official name or code of this department"}
                {mode.type === "delete" && "Permanently remove this department from the institution"}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-zinc-100 text-zinc-400 hover:text-zinc-700 transition cursor-pointer"
            disabled={isSubmitting}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Error Alert */}
        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2 animate-in fade-in">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          {mode.type === "delete" ? (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-zinc-50 border border-zinc-200 space-y-2">
                <p className="text-xs text-zinc-500 font-semibold uppercase tracking-wider">
                  Target Department
                </p>
                <p className="text-sm font-bold text-zinc-950">
                  {parsedCurrent?.name}
                  <span className="ml-2 font-mono text-xs px-2 py-0.5 rounded-md bg-zinc-200 text-zinc-800">
                    {parsedCurrent?.code}
                  </span>
                </p>
              </div>

              {assignedUsersCount > 0 ? (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-2">
                  <div className="flex items-center gap-2 font-bold text-amber-950">
                    <Users className="w-4 h-4 text-amber-700" />
                    <span>Active User Accounts Detected</span>
                  </div>
                  <p className="leading-relaxed">
                    <strong>{assignedUsersCount} faculty/student account(s)</strong> are
                    currently registered under this department. Deleting it will leave their
                    department unassigned.
                  </p>
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-zinc-50 border border-zinc-200 text-zinc-600 text-xs flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-zinc-400 shrink-0" />
                  <span>No faculty or student accounts are currently assigned to this department.</span>
                </div>
              )}

              {departments.length <= 1 && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
                  Cannot delete: The institution must maintain at least one department.
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">
                  Department / College Full Name:
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. College of Pharmacy"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-xs text-zinc-900 bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">
                  Abbreviation / Code:
                </label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="e.g. COP (auto-generated if blank)"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-xs text-zinc-900 bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#7C1D26] uppercase font-mono font-bold"
                />
                <p className="text-[10px] text-zinc-400 mt-1">
                  Leave blank to automatically derive initials from the department name.
                </p>
              </div>

              {mode.type === "edit" && (
                <div className="p-3.5 rounded-2xl bg-blue-50 border border-blue-200 text-blue-900 text-xs space-y-1">
                  <p className="font-bold flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-blue-700" />
                    Automatic Profile Sync
                  </p>
                  <p className="text-[11px] leading-relaxed text-blue-800/90">
                    Renaming this department will automatically cascade and update all{" "}
                    <strong>{assignedUsersCount}</strong> assigned instructor and student profiles.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Footer Actions */}
          <div className="pt-2 flex items-center justify-end gap-2 border-t border-zinc-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2.5 rounded-xl border border-zinc-200 text-xs font-semibold text-zinc-600 hover:bg-zinc-50 transition cursor-pointer"
            >
              Cancel
            </button>
            {mode.type === "delete" ? (
              <button
                type="submit"
                disabled={isSubmitting || departments.length <= 1}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold shadow-md shadow-rose-600/20 transition cursor-pointer"
              >
                {isSubmitting ? "Deleting…" : "Confirm Delete"}
              </button>
            ) : (
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-5 py-2.5 rounded-xl bg-[#7C1D26] hover:bg-[#5E141B] disabled:opacity-50 text-white text-xs font-bold shadow-md shadow-[#7C1D26]/20 transition cursor-pointer"
              >
                {isSubmitting
                  ? "Saving…"
                  : mode.type === "add"
                  ? "Add Department"
                  : "Save Changes"}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

export function AdminDepartmentModal(props: AdminDepartmentModalProps) {
  if (!props.isOpen || !props.mode) return null;
  const key =
    props.mode.type === "edit"
      ? `edit-${props.mode.department}`
      : props.mode.type === "delete"
      ? `delete-${props.mode.department}`
      : "add";

  return <DepartmentModalInner key={key} {...props} mode={props.mode} />;
}
