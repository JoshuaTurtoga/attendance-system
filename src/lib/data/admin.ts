import type { SupabaseClient } from "@supabase/supabase-js";
import type { SystemPolicyConfig } from "@/lib/admin/admin-portal-engine";
import { parseDepartment } from "@/lib/auth/auth-engine";

export interface SystemPolicyRow {
  active_term: string;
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
    .select("active_term,mini_term,late_to_absent_ratio,max_absence_threshold,departments")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const row = data as SystemPolicyRow;
  return {
    activeTerm: row.active_term,
    miniTerm: row.mini_term ?? undefined,
    lateToAbsentRatio: row.late_to_absent_ratio,
    maxAbsenceThreshold: row.max_absence_threshold,
    departments: row.departments,
  };
}

export async function saveSystemPolicy(
  client: SupabaseClient,
  config: SystemPolicyConfig
): Promise<void> {
  const { error } = await client.from("system_policies").upsert(
    {
      id: 1,
      active_term: config.activeTerm,
      mini_term: config.miniTerm ?? null,
      late_to_absent_ratio: config.lateToAbsentRatio,
      max_absence_threshold: config.maxAbsenceThreshold,
      departments: config.departments,
    },
    { onConflict: "id" }
  );
  if (error) throw error;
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
