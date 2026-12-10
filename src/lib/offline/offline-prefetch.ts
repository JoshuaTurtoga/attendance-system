"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AcademicClass,
  AttendanceRecord,
  ClassNote,
  ClassSession,
  ExcuseRequest,
  GradeItem,
  JoinRequest,
  RosterStudent,
  StudentGrade,
  UserProfile,
} from "@/types";
import { getClassPolicy, type ClassPolicyConfig } from "@/lib/data/classes";
import { listRoster, listJoinRequests } from "@/lib/data/roster";
import { listAttendance, listSessions, listExcuses } from "@/lib/data/attendance";
import { listGradeItems, listStudentGrades } from "@/lib/data/grades";
import { listClassNotes } from "@/lib/data/notes";
import { listProfilesByIds } from "@/lib/data/profiles";
import { appCache } from "@/lib/cache/data-cache";
import {
  ensureFreshSupabaseSession,
  verifyActiveSessionOnEmptyRead,
} from "@/lib/supabase/session-guard";
import {
  isLikelyNetworkError,
  loadOfflineSnapshot,
  saveOfflineSnapshot,
} from "@/lib/offline/offline-db";

export interface WorkspaceBundle {
  students: RosterStudent[];
  joinRequests: JoinRequest[];
  attendanceRecords: AttendanceRecord[];
  sessions: ClassSession[];
  gradeItems: GradeItem[];
  studentGrades: StudentGrade[];
  excuseRequests: ExcuseRequest[];
  classPolicy?: ClassPolicyConfig;
}

const PREFETCH_TTL_MS = 120_000;
const CONCURRENCY_LIMIT = 2;

const instructorInFlightByUser = new Map<string, Promise<void>>();
const studentNotesInFlightByUser = new Map<string, Promise<void>>();
const lastInstructorPrefetchByKey = new Map<string, number>();
const lastStudentNotesPrefetchByKey = new Map<string, number>();

function isBrowserOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<boolean>
): Promise<void> {
  if (items.length === 0) return;
  let nextIndex = 0;
  let aborted = false;

  const runners = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (!aborted) {
        const current = nextIndex;
        nextIndex += 1;
        if (current >= items.length) break;
        const shouldContinue = await worker(items[current]);
        if (!shouldContinue) {
          aborted = true;
          break;
        }
      }
    }
  );

  await Promise.all(runners);
}

/**
 * Background pre-caches every instructor class workspace bundle (roster, join requests,
 * attendance, sessions, grade items, scores, excuses, policy, class notes, and student profiles)
 * into IndexedDB so going offline before opening a class still shows the full roster and grades.
 */
export async function prefetchInstructorClassesOffline(
  supabase: SupabaseClient,
  userId: string,
  classes: AcademicClass[],
  options?: { force?: boolean }
): Promise<void> {
  if (!userId || classes.length === 0 || isBrowserOffline()) return;

  const existing = instructorInFlightByUser.get(userId);
  if (existing) return existing;

  const force = Boolean(options?.force);

  const runPromise = (async () => {
    const hasSession = await ensureFreshSupabaseSession(supabase);
    if (!hasSession) return;

    await runWithConcurrency(classes, CONCURRENCY_LIMIT, async (cls) => {
      if (isBrowserOffline()) return false;

      const timestampKey = `${userId}::${cls.id}`;
      const cacheKey = `workspace_bundle_${cls.id}`;
      const lastFetched = lastInstructorPrefetchByKey.get(timestampKey) ?? 0;

      if (!force && Date.now() - lastFetched < PREFETCH_TTL_MS) {
        const existingSnap = await loadOfflineSnapshot<WorkspaceBundle>(
          userId,
          cacheKey
        );
        if (existingSnap) return true;
      }

      const fetchBundle = async (): Promise<{
        bundle: WorkspaceBundle;
        rosterData: RosterStudent[];
        requestsData: JoinRequest[];
      }> => {
        const [
          rosterData,
          requestsData,
          attendanceData,
          sessionsData,
          gradesItemsData,
          gradesData,
          excusesData,
          policyData,
        ] = await Promise.all([
          listRoster(supabase, cls.id),
          listJoinRequests(supabase, cls.id),
          listAttendance(supabase, cls.id),
          listSessions(supabase, cls.id),
          listGradeItems(supabase, cls.id),
          listStudentGrades(supabase, cls.id),
          listExcuses(supabase, cls.id),
          getClassPolicy(supabase, cls.id),
        ]);

        return {
          rosterData,
          requestsData,
          bundle: {
            students: rosterData,
            joinRequests: requestsData,
            attendanceRecords: attendanceData,
            sessions: sessionsData,
            gradeItems: gradesItemsData,
            studentGrades: gradesData,
            excuseRequests: excusesData,
            classPolicy: policyData,
          },
        };
      };

      try {
        let fetched = await fetchBundle();
        if (fetched.rosterData.length === 0) {
          const check = await verifyActiveSessionOnEmptyRead(supabase);
          if (check === "retry") {
            fetched = await fetchBundle();
            if (fetched.rosterData.length === 0) {
              const secondCheck = await verifyActiveSessionOnEmptyRead(supabase);
              if (secondCheck !== "confirmed_empty") {
                return false;
              }
            }
          } else if (check === "invalid") {
            return false;
          }
        }

        const { bundle, rosterData, requestsData } = fetched;

        appCache.set(cacheKey, bundle, 60_000, [
          `class-${cls.id}`,
          "grades",
          "attendance",
          "roster",
        ]);
        await saveOfflineSnapshot(userId, cacheKey, bundle);

        // Cache class notes in IndexedDB without failing the workspace bundle on error
        try {
          const notes = await listClassNotes(supabase, cls.id);
          await saveOfflineSnapshot<ClassNote[]>(
            userId,
            `class_notes_${cls.id}`,
            notes
          );
        } catch {
          // Non-fatal; existing snapshot preserved
        }

        // Cache linked student profiles for Roster & Koalify Accounts offline rendering
        const knownUserIds = new Set<string>();
        for (const s of rosterData) {
          if (s.userId) knownUserIds.add(s.userId);
        }
        for (const r of requestsData) {
          if (r.requesterId && r.status === "approved") {
            knownUserIds.add(r.requesterId);
          }
        }
        if (knownUserIds.size > 0) {
          try {
            const profilesMap = await listProfilesByIds(
              supabase,
              Array.from(knownUserIds)
            );
            if (Object.keys(profilesMap).length > 0) {
              await saveOfflineSnapshot<Record<string, UserProfile>>(
                userId,
                `class_profiles_${cls.id}`,
                profilesMap
              );
            }
          } catch {
            // Non-fatal
          }
        }

        lastInstructorPrefetchByKey.set(timestampKey, Date.now());
        return true;
      } catch (err) {
        if (isLikelyNetworkError(err)) {
          return false;
        }
        return true;
      }
    });
  })();

  instructorInFlightByUser.set(userId, runPromise);
  try {
    await runPromise;
  } finally {
    if (instructorInFlightByUser.get(userId) === runPromise) {
      instructorInFlightByUser.delete(userId);
    }
  }
}

/**
 * Background pre-caches class notes for all enrolled student classes so
 * opening a class detail modal offline can still display announcements & notes.
 */
export async function prefetchStudentClassNotesOffline(
  supabase: SupabaseClient,
  userId: string,
  classes: AcademicClass[],
  options?: { force?: boolean }
): Promise<void> {
  if (!userId || classes.length === 0 || isBrowserOffline()) return;

  const existing = studentNotesInFlightByUser.get(userId);
  if (existing) return existing;

  const force = Boolean(options?.force);

  const runPromise = (async () => {
    const hasSession = await ensureFreshSupabaseSession(supabase);
    if (!hasSession) return;

    await runWithConcurrency(classes, CONCURRENCY_LIMIT, async (cls) => {
      if (isBrowserOffline()) return false;

      const timestampKey = `${userId}::${cls.id}`;
      const cacheKey = `class_notes_${cls.id}`;
      const lastFetched = lastStudentNotesPrefetchByKey.get(timestampKey) ?? 0;

      if (!force && Date.now() - lastFetched < PREFETCH_TTL_MS) {
        const existingSnap = await loadOfflineSnapshot<ClassNote[]>(
          userId,
          cacheKey
        );
        if (existingSnap) return true;
      }

      try {
        const notes = await listClassNotes(supabase, cls.id);
        await saveOfflineSnapshot<ClassNote[]>(userId, cacheKey, notes);
        lastStudentNotesPrefetchByKey.set(timestampKey, Date.now());
        return true;
      } catch (err) {
        if (isLikelyNetworkError(err)) {
          return false;
        }
        return true;
      }
    });
  })();

  studentNotesInFlightByUser.set(userId, runPromise);
  try {
    await runPromise;
  } finally {
    if (studentNotesInFlightByUser.get(userId) === runPromise) {
      studentNotesInFlightByUser.delete(userId);
    }
  }
}
