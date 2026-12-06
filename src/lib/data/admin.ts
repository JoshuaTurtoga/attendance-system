import type { SupabaseClient } from "@supabase/supabase-js";
import {
  type SystemPolicyConfig,
  DEFAULT_SYSTEM_POLICY,
} from "@/lib/admin/admin-portal-engine";
import { parseDepartment } from "@/lib/auth/auth-engine";
import { notifyLocalDataCommitted } from "@/lib/offline/live-sync";

export interface SystemPolicyRow {
  active_term: string;
  academic_terms?: string[] | null;
  mini_term: string | null;
  late_to_absent_ratio: number;
  max_absence_threshold: number;
  departments: string[];
}

/** Reads the institutional policy singleton (admin configuration). */
export async function fetchSystemPolicy(
  client: SupabaseClient
): Promise<SystemPolicyConfig | null> {
  const { data, error } = await client
    .from("system_policies")
    .select("active_term,academic_terms,mini_term,late_to_absent_ratio,max_absence_threshold,departments")
    .eq("id", 1)
    .maybeSingle();

  if (error) {
    // If academic_terms column is not created yet, fall back safely
    const fallback = await client
      .from("system_policies")
      .select("active_term,mini_term,late_to_absent_ratio,max_absence_threshold,departments")
      .eq("id", 1)
      .maybeSingle();
    if (fallback.error) throw fallback.error;
    if (!fallback.data) return { ...DEFAULT_SYSTEM_POLICY };
    const fb = fallback.data as SystemPolicyRow;
    return {
      activeTerm: fb.active_term || DEFAULT_SYSTEM_POLICY.activeTerm,
      academicTerms: [fb.active_term || DEFAULT_SYSTEM_POLICY.activeTerm],
      miniTerm: fb.mini_term?.trim() ? fb.mini_term.trim() : DEFAULT_SYSTEM_POLICY.miniTerm,
      lateToAbsentRatio: fb.late_to_absent_ratio || DEFAULT_SYSTEM_POLICY.lateToAbsentRatio,
      maxAbsenceThreshold: fb.max_absence_threshold || DEFAULT_SYSTEM_POLICY.maxAbsenceThreshold,
      departments:
        Array.isArray(fb.departments) && fb.departments.length > 0
          ? fb.departments
          : [...DEFAULT_SYSTEM_POLICY.departments],
    };
  }

  if (!data) return { ...DEFAULT_SYSTEM_POLICY };

  const row = data as SystemPolicyRow;
  const terms =
    Array.isArray(row.academic_terms) && row.academic_terms.length > 0
      ? row.academic_terms
      : [row.active_term || DEFAULT_SYSTEM_POLICY.activeTerm];

  return {
    activeTerm: row.active_term || DEFAULT_SYSTEM_POLICY.activeTerm,
    academicTerms: terms,
    miniTerm: row.mini_term?.trim() ? row.mini_term.trim() : DEFAULT_SYSTEM_POLICY.miniTerm,
    lateToAbsentRatio: row.late_to_absent_ratio || DEFAULT_SYSTEM_POLICY.lateToAbsentRatio,
    maxAbsenceThreshold: row.max_absence_threshold || DEFAULT_SYSTEM_POLICY.maxAbsenceThreshold,
    departments:
      Array.isArray(row.departments) && row.departments.length > 0
        ? row.departments
        : [...DEFAULT_SYSTEM_POLICY.departments],
  };
}

export async function saveSystemPolicy(
  client: SupabaseClient,
  config: SystemPolicyConfig
): Promise<void> {
  const payload: Record<string, unknown> = {
    id: 1,
    active_term: config.activeTerm,
    academic_terms:
      config.academicTerms && config.academicTerms.length > 0
        ? config.academicTerms
        : [config.activeTerm],
    mini_term: config.miniTerm ?? null,
    late_to_absent_ratio: config.lateToAbsentRatio,
    max_absence_threshold: config.maxAbsenceThreshold,
    departments: config.departments,
  };

  const { error } = await client.from("system_policies").upsert(payload, { onConflict: "id" });
  if (error) {
    delete payload.academic_terms;
    const retry = await client.from("system_policies").upsert(payload, { onConflict: "id" });
    if (retry.error) throw retry.error;
  }
  notifyLocalDataCommitted("policy");
}

/**
 * Cascades a department rename to all affected user profiles.
 * Matches profiles by canonical format, parsed name, or parsed code.
 */
export async function cascadeDepartmentRename(
  client: SupabaseClient,
  oldDept: string,
  newDept: string
): Promise<number> {
  const { data: matchedProfiles, error: fetchErr } = await client
    .from("profiles")
    .select("id, department");

  if (fetchErr || !matchedProfiles) {
    await client
      .from("profiles")
      .update({ department: newDept })
      .eq("department", oldDept);
    return 0;
  }

  const { name: oldName, code: oldCode } = parseDepartment(oldDept);
  const toUpdateIds: string[] = [];

  for (const p of matchedProfiles) {
    if (!p.department) continue;
    const parsed = parseDepartment(p.department);
    if (
      p.department.trim().toLowerCase() === oldDept.trim().toLowerCase() ||
      (oldName && parsed.name.toLowerCase() === oldName.toLowerCase()) ||
      (oldCode && parsed.code.toLowerCase() === oldCode.toLowerCase())
    ) {
      toUpdateIds.push(p.id);
    }
  }

  if (toUpdateIds.length > 0) {
    const { error: updateErr } = await client
      .from("profiles")
      .update({ department: newDept })
      .in("id", toUpdateIds);
    if (updateErr) throw updateErr;
  }

  return toUpdateIds.length;
}

/**
 * Cascades a department deletion to affected user profiles, setting their department to null.
 */
export async function cascadeDepartmentDelete(
  client: SupabaseClient,
  deptToDelete: string
): Promise<number> {
  const { data: matchedProfiles, error: fetchErr } = await client
    .from("profiles")
    .select("id, department");

  if (fetchErr || !matchedProfiles) {
    await client
      .from("profiles")
      .update({ department: null })
      .eq("department", deptToDelete);
    return 0;
  }

  const { name: oldName, code: oldCode } = parseDepartment(deptToDelete);
  const toClearIds: string[] = [];

  for (const p of matchedProfiles) {
    if (!p.department) continue;
    const parsed = parseDepartment(p.department);
    if (
      p.department.trim().toLowerCase() === deptToDelete.trim().toLowerCase() ||
      (oldName && parsed.name.toLowerCase() === oldName.toLowerCase()) ||
      (oldCode && parsed.code.toLowerCase() === oldCode.toLowerCase())
    ) {
      toClearIds.push(p.id);
    }
  }

  if (toClearIds.length > 0) {
    const { error: updateErr } = await client
      .from("profiles")
      .update({ department: null })
      .in("id", toClearIds);
    if (updateErr) throw updateErr;
  }

  return toClearIds.length;
}
