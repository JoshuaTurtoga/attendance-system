import type { SupabaseClient } from "@supabase/supabase-js";
import type { ClassNote } from "@/types";
import { appCache } from "@/lib/cache/data-cache";
import { notifyLocalDataCommitted } from "@/lib/offline/live-sync";

interface ClassNoteRow {
  id: string;
  class_id: string;
  author_id: string;
  title: string;
  content: string;
  is_pinned: boolean;
  created_at: string;
  updated_at: string;
}

function mapClassNoteRow(row: ClassNoteRow): ClassNote {
  return {
    id: row.id,
    classId: row.class_id,
    authorId: row.author_id,
    title: row.title,
    content: row.content,
    isPinned: Boolean(row.is_pinned),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Lists class notes and announcements for a class, ordered by pinned first then newest. */
export async function listClassNotes(
  client: SupabaseClient,
  classId: string
): Promise<ClassNote[]> {
  const { data, error } = await client
    .from("class_notes")
    .select("*")
    .eq("class_id", classId)
    .order("is_pinned", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) {
    const isMissingTable =
      error.code === "42P01" ||
      error.code === "PGRST205" ||
      /does not exist|schema cache/i.test(error.message || "");
    if (isMissingTable) {
      // If table does not exist yet (e.g. before migration), return empty array gracefully
      console.warn("Could not list class notes:", error.message);
      return [];
    }
    throw error;
  }

  return ((data as ClassNoteRow[] | null) ?? []).map(mapClassNoteRow);
}

export interface CreateClassNoteInput {
  classId: string;
  authorId: string;
  title: string;
  content: string;
  isPinned?: boolean;
}

/** Creates a new class note and triggers student notifications. */
export async function createClassNote(
  client: SupabaseClient,
  input: CreateClassNoteInput
): Promise<ClassNote> {
  const { data, error } = await client
    .from("class_notes")
    .insert({
      class_id: input.classId,
      author_id: input.authorId,
      title: input.title.trim(),
      content: input.content.trim(),
      is_pinned: Boolean(input.isPinned),
    })
    .select("*")
    .single();

  if (error) throw new Error(error.message || "Failed to create class note.");

  appCache.invalidateTag(`class-${input.classId}`);
  notifyLocalDataCommitted("notes", { classId: input.classId });
  return mapClassNoteRow(data as ClassNoteRow);
}

export interface UpdateClassNoteInput {
  title?: string;
  content?: string;
  isPinned?: boolean;
}

/** Updates an existing class note. */
export async function updateClassNote(
  client: SupabaseClient,
  noteId: string,
  classId: string,
  updates: UpdateClassNoteInput
): Promise<void> {
  const payload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (updates.title !== undefined) payload.title = updates.title.trim();
  if (updates.content !== undefined) payload.content = updates.content.trim();
  if (updates.isPinned !== undefined) payload.is_pinned = updates.isPinned;

  const { error } = await client
    .from("class_notes")
    .update(payload)
    .eq("id", noteId);

  if (error) throw new Error(error.message || "Failed to update class note.");
  appCache.invalidateTag(`class-${classId}`);
  notifyLocalDataCommitted("notes", { classId });
}

/** Deletes a class note. */
export async function deleteClassNote(
  client: SupabaseClient,
  noteId: string,
  classId: string
): Promise<void> {
  const { error } = await client
    .from("class_notes")
    .delete()
    .eq("id", noteId);

  if (error) throw new Error(error.message || "Failed to delete class note.");
  appCache.invalidateTag(`class-${classId}`);
  notifyLocalDataCommitted("notes", { classId });
}

