import type { SupabaseClient } from "@supabase/supabase-js";
import { appCache } from "../cache/data-cache.ts";
import { notifyLocalDataCommitted } from "../offline/live-sync.ts";
import type { GradeCategory, GradeItem, StudentGrade } from "../../types/index.ts";

export interface GradeItemRow {
  id: string;
  class_id: string;
  category: GradeCategory;
  title: string;
  max_score: number;
  weight_percentage: number;
  date: string;
}

export interface StudentGradeRow {
  id: string;
  grade_item_id: string;
  student_id: string;
  score: number | null;
  feedback: string | null;
}

export const GRADE_ITEM_COLUMNS =
  "id,class_id,category,title,max_score,weight_percentage,date";

export function mapGradeItemRow(row: GradeItemRow): GradeItem {
  return {
    id: row.id,
    classId: row.class_id,
    category: row.category,
    title: row.title,
    maxScore: Number(row.max_score),
    weightPercentage: Number(row.weight_percentage),
    date: row.date,
  };
}

export function mapStudentGradeRow(row: StudentGradeRow): StudentGrade {
  return {
    id: row.id,
    gradeItemId: row.grade_item_id,
    studentId: row.student_id,
    score: row.score === null ? null : Number(row.score),
    feedback: row.feedback ?? undefined,
  };
}

export async function listGradeItems(
  client: SupabaseClient,
  classId: string
): Promise<GradeItem[]> {
  const { data, error } = await client
    .from("grade_items")
    .select(GRADE_ITEM_COLUMNS)
    .eq("class_id", classId)
    .order("date", { ascending: true });
  if (error) throw error;
  return (data as GradeItemRow[] | null ?? []).map(mapGradeItemRow);
}

/** Batch fetches grade items across multiple classes in a single query. */
export async function listGradeItemsForClasses(
  client: SupabaseClient,
  classIds: string[]
): Promise<GradeItem[]> {
  if (classIds.length === 0) return [];
  const { data, error } = await client
    .from("grade_items")
    .select(GRADE_ITEM_COLUMNS)
    .in("class_id", classIds)
    .order("date", { ascending: true });
  if (error) throw error;
  return (data as GradeItemRow[] | null ?? []).map(mapGradeItemRow);
}

export interface CreateGradeItemInput {
  category: GradeCategory;
  title: string;
  maxScore: number;
  weightPercentage: number;
  date: string;
}

export async function createGradeItem(
  client: SupabaseClient,
  classId: string,
  input: CreateGradeItemInput
): Promise<GradeItem> {
  // 1. Attempt security definer RPC for authorized, transactional column creation
  try {
    const { data: rpcData, error: rpcError } = await client.rpc(
      "create_assessment_column",
      {
        p_class_id: classId,
        p_category: input.category,
        p_title: input.title.trim(),
        p_max_score: input.maxScore,
        p_weight_percentage: input.weightPercentage,
        p_date: input.date,
      }
    );
    if (!rpcError && rpcData && Array.isArray(rpcData) && rpcData.length > 0) {
      appCache.invalidateTag(`class-${classId}`);
      appCache.invalidateTag("grades");
      notifyLocalDataCommitted("grades", { classId });
      return mapGradeItemRow(rpcData[0] as GradeItemRow);
    }
  } catch {
    // Proceed to standard insert fallback
  }

  // 2. Direct table insert fallback
  const { data, error } = await client
    .from("grade_items")
    .insert({
      class_id: classId,
      category: input.category,
      title: input.title.trim(),
      max_score: input.maxScore,
      weight_percentage: input.weightPercentage,
      date: input.date,
    })
    .select(GRADE_ITEM_COLUMNS)
    .single();
  if (error) throw error;
  appCache.invalidateTag(`class-${classId}`);
  appCache.invalidateTag("grades");
  notifyLocalDataCommitted("grades", { classId });
  return mapGradeItemRow(data as GradeItemRow);
}

/** Loads every grade entry for a class (joined through its grade items). */
export async function listStudentGrades(
  client: SupabaseClient,
  classId: string
): Promise<StudentGrade[]> {
  const { data, error } = await client
    .from("student_grades")
    .select("id,grade_item_id,student_id,score,feedback,grade_items!inner(class_id)")
    .eq("grade_items.class_id", classId);
  if (error) throw error;
  return (data as StudentGradeRow[] | null ?? []).map(mapStudentGradeRow);
}

/** Batch fetches student grades across multiple classes in a single query. */
export async function listStudentGradesForClasses(
  client: SupabaseClient,
  classIds: string[]
): Promise<StudentGrade[]> {
  if (classIds.length === 0) return [];
  const { data, error } = await client
    .from("student_grades")
    .select("id,grade_item_id,student_id,score,feedback,grade_items!inner(class_id)")
    .in("grade_items.class_id", classIds);
  if (error) throw error;
  return (data as StudentGradeRow[] | null ?? []).map(mapStudentGradeRow);
}

export interface GradeUpsertRow {
  gradeItemId: string;
  studentId: string;
  score: number | null;
  feedback?: string | null;
}

/** Saves a batch of scores. A null score means ungraded/missed, never zero. */
export async function saveGrades(
  client: SupabaseClient,
  rows: GradeUpsertRow[],
  classId?: string
): Promise<void> {
  if (rows.length === 0) return;

  // Filter out any entries with invalid temporary IDs to prevent foreign key errors
  const validRows = rows.filter((r) => {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      r.gradeItemId
    );
  });

  if (validRows.length === 0) {
    if (rows.length > 0) {
      throw new Error(
        "Cannot save grades: Invalid assessment ID. Please ensure the assessment item has been created in the database."
      );
    }
    return;
  }

  // 1. Attempt atomic bulk upsert via PostgreSQL RPC if classId is provided
  if (classId) {
    try {
      const payload = validRows.map((r) => ({
        grade_item_id: r.gradeItemId,
        student_id: r.studentId,
        score: r.score,
        feedback: r.feedback ?? null,
      }));
      const { error: rpcError } = await client.rpc("bulk_upsert_student_grades", {
        p_class_id: classId,
        p_grades: payload,
      });
      if (!rpcError) {
        appCache.invalidateTag(`class-${classId}`);
        appCache.invalidateTag("grades");
        notifyLocalDataCommitted("grades", { classId });
        return;
      }
    } catch {
      // Proceed to direct table upsert fallback
    }
  }

  // 2. Direct student_grades table upsert with onConflict resolution
  const { error } = await client.from("student_grades").upsert(
    validRows.map((r) => ({
      grade_item_id: r.gradeItemId,
      student_id: r.studentId,
      score: r.score,
      is_missing: r.score === null,
      feedback: r.feedback ?? null,
    })),
    { onConflict: "grade_item_id,student_id" }
  );
  if (error) throw error;
  appCache.invalidateTag("grades");
  if (classId) {
    appCache.invalidateTag(`class-${classId}`);
  }
  notifyLocalDataCommitted("grades", classId ? { classId } : undefined);
}

export async function deleteGradeItem(
  client: SupabaseClient,
  itemId: string
): Promise<void> {
  const { error } = await client.from("grade_items").delete().eq("id", itemId);
  if (error) throw error;
  appCache.invalidateTag("grades");
  notifyLocalDataCommitted("grades");
}
