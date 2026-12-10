"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/features/auth/auth-context";
import { useOffline } from "@/features/offline/offline-context";
import {
  loadOfflineSnapshot,
  saveOfflineSnapshot,
} from "@/lib/offline/offline-db";
import type { JoinRequest, RosterStudent, UserProfile } from "@/types";
import { JoinRequestQueue } from "./join-request-queue";
import {
  linkAccountToRosterStudent,
  unlinkAccountFromRosterStudent,
  listRoster,
  listJoinRequests,
} from "@/lib/data/roster";
import { listProfilesByIds } from "@/lib/data/profiles";
import {
  UserCheck,
  Link2,
  Unlink,
  CreditCard,
  X,
  Search,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";

interface KoalifyAccountsTabProps {
  classId: string;
  students: RosterStudent[];
  onStudentsChange: (students: RosterStudent[]) => void;
  joinRequests: JoinRequest[];
  onRequestsChange: (requests: JoinRequest[]) => void;
  isRestricted?: boolean;
}

interface AccountEntry {
  userId: string;
  displayName: string;
  studentNumber: string;
  email?: string;
  avatarUrl?: string;
  ubIdUrl?: string;
  linkedRoster?: RosterStudent;
}

export function KoalifyAccountsTab({
  classId,
  students,
  onStudentsChange,
  joinRequests,
  onRequestsChange,
  isRestricted = false,
}: KoalifyAccountsTabProps) {
  const { supabase, currentUser } = useAuth();
  const { isOnline, showOnlineOnlyAlert } = useOffline();
  const isSuspended = isRestricted || Boolean(currentUser?.isSuspended);

  const [profilesMap, setProfilesMap] = useState<Record<string, UserProfile>>({});
  const [searchQuery, setSearchQuery] = useState("");
  const [linkingUserId, setLinkingUserId] = useState<string | null>(null);
  const [selectedRosterId, setSelectedRosterId] = useState<string>("");
  const [isSaving, setIsSaving] = useState(false);
  const [previewImage, setPreviewImage] = useState<{ title: string; url: string } | null>(null);

  // Collect all known student userIds from linked roster rows and approved join requests
  const knownUserIds = useMemo(() => {
    const ids = new Set<string>();
    for (const s of students) {
      if (s.userId) ids.add(s.userId);
    }
    for (const r of joinRequests) {
      if (r.requesterId && r.status === "approved") ids.add(r.requesterId);
    }
    return Array.from(ids);
  }, [students, joinRequests]);

  useEffect(() => {
    if (!supabase || knownUserIds.length === 0) return;
    let cancelled = false;
    const profilesCacheKey = `class_profiles_${classId}`;
    void (async () => {
      if (currentUser) {
        const snap = await loadOfflineSnapshot<Record<string, UserProfile>>(
          currentUser.id,
          profilesCacheKey
        );
        if (!cancelled && snap) {
          setProfilesMap(snap.data);
        }
      }
      if (!isOnline) return;
      try {
        const map = await listProfilesByIds(supabase, knownUserIds);
        if (!cancelled && Object.keys(map).length > 0) {
          setProfilesMap(map);
          if (currentUser) {
            void saveOfflineSnapshot(currentUser.id, profilesCacheKey, map);
          }
        }
      } catch {
        // Keep cached profiles snapshot if network fails
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase, knownUserIds, classId, currentUser, isOnline]);

  const accountEntries = useMemo<AccountEntry[]>(() => {
    const byUser = new Map<string, AccountEntry>();

    for (const req of joinRequests) {
      if (req.status !== "approved" || !req.requesterId) continue;
      const profile = profilesMap[req.requesterId];
      byUser.set(req.requesterId, {
        userId: req.requesterId,
        displayName: profile
          ? `${profile.lastName}, ${profile.firstName}${profile.middleName ? ` ${profile.middleName}` : ""}`
          : req.studentName,
        studentNumber: profile?.studentNumber || req.studentNumber,
        email: profile?.email,
        avatarUrl: profile?.avatarUrl,
        ubIdUrl: profile?.ubIdUrl || req.photoIdUrl || undefined,
      });
    }

    for (const st of students) {
      if (!st.userId) continue;
      const profile = profilesMap[st.userId];
      const existing = byUser.get(st.userId);
      byUser.set(st.userId, {
        userId: st.userId,
        displayName:
          existing?.displayName ||
          (profile
            ? `${profile.lastName}, ${profile.firstName}`
            : `${st.lastName}, ${st.firstName}`),
        studentNumber: profile?.studentNumber || existing?.studentNumber || st.studentNumber,
        email: profile?.email || existing?.email,
        avatarUrl: profile?.avatarUrl || existing?.avatarUrl || st.avatarUrl,
        ubIdUrl: profile?.ubIdUrl || existing?.ubIdUrl,
        linkedRoster: st,
      });
    }

    const q = searchQuery.trim().toLowerCase();
    return Array.from(byUser.values())
      .filter((entry) => {
        if (!q) return true;
        return (
          entry.displayName.toLowerCase().includes(q) ||
          entry.studentNumber.toLowerCase().includes(q) ||
          (entry.email?.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [joinRequests, students, profilesMap, searchQuery]);

  const unlinkedRosterStudents = useMemo(
    () =>
      students
        .filter((s) => !s.userId)
        .sort((a, b) => a.lastName.localeCompare(b.lastName)),
    [students]
  );

  const refreshAll = async () => {
    if (!supabase) return;
    const [newRoster, newRequests] = await Promise.all([
      listRoster(supabase, classId),
      listJoinRequests(supabase, classId),
    ]);
    onStudentsChange(newRoster);
    onRequestsChange(newRequests);
  };

  const handleLinkSubmit = async (entry: AccountEntry) => {
    if (!isOnline) {
      showOnlineOnlyAlert("Linking a Koalify account");
      return;
    }
    if (!supabase || !selectedRosterId || isSaving || isSuspended) return;
    setIsSaving(true);
    try {
      // If previously linked to a different roster row, unlink it first
      if (entry.linkedRoster && entry.linkedRoster.id !== selectedRosterId) {
        await unlinkAccountFromRosterStudent(supabase, entry.linkedRoster.id, classId);
      }
      await linkAccountToRosterStudent(supabase, {
        rosterStudentId: selectedRosterId,
        classId,
        userId: entry.userId,
        avatarUrl: entry.avatarUrl || entry.ubIdUrl,
      });
      await refreshAll();
      setLinkingUserId(null);
      setSelectedRosterId("");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to link Koalify account.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleUnlink = async (rosterStudentId: string) => {
    if (!isOnline) {
      showOnlineOnlyAlert("Unlinking a Koalify account");
      return;
    }
    if (!supabase || isSaving || isSuspended) return;
    if (!confirm("Unlink this Koalify account from the roster student?")) return;
    setIsSaving(true);
    try {
      await unlinkAccountFromRosterStudent(supabase, rosterStudentId, classId);
      await refreshAll();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to unlink account.");
    } finally {
      setIsSaving(false);
    }
  };

  const pendingCount = joinRequests.filter((r) => r.status === "pending").length;

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      {/* Section 1: Pending Join Requests */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-zinc-900 tracking-tight flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#7C1D26]" />
              <span>Join Requests</span>
              {pendingCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700">
                  {pendingCount} pending
                </span>
              )}
            </h3>
            <p className="text-xs text-zinc-500">
              Approve or decline student applications to join this class.
            </p>
          </div>
        </div>

        <JoinRequestQueue
          classId={classId}
          requests={joinRequests}
          roster={students}
          onRosterUpdated={onStudentsChange}
          onRequestStatusUpdated={onRequestsChange}
          isRestricted={isSuspended}
        />
      </div>

      {/* Section 2: Joined Koalify Accounts & Roster Linking */}
      <div className="space-y-4 pt-4 border-t border-zinc-200/80">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-zinc-900 tracking-tight">
              Joined Koalify Accounts ({accountEntries.length})
            </h3>
            <p className="text-xs text-zinc-500">
              Link each student&apos;s Koalify account to a row in your Class Roster so they can view their grades and attendance.
            </p>
          </div>

          <div className="relative w-full sm:w-64 shrink-0">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search accounts..."
              className="pl-9 pr-4 py-1.5 text-xs rounded-xl border border-zinc-200 bg-white w-full focus:outline-none focus:ring-2 focus:ring-[#7C1D26]/30"
            />
          </div>
        </div>

        {accountEntries.length === 0 ? (
          <div className="p-10 text-center rounded-2xl bg-zinc-50 border border-dashed border-zinc-200">
            <p className="text-xs font-semibold text-zinc-600">
              No joined Koalify accounts yet
            </p>
            <p className="text-xs text-zinc-400 mt-1">
              Approved student join requests and linked roster accounts appear here.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {accountEntries.map((entry) => {
              const isEditingLink = linkingUserId === entry.userId;

              return (
                <div
                  key={entry.userId}
                  className={`p-4 rounded-2xl border transition space-y-3 ${
                    entry.linkedRoster?.isDropped
                      ? "bg-rose-50/70 border-rose-200"
                      : "bg-white border-zinc-200/90 shadow-2xs"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {entry.avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={entry.avatarUrl}
                          alt={entry.displayName}
                          className="w-11 h-11 rounded-full object-cover border border-zinc-200 shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-full bg-[#7C1D26]/10 text-[#7C1D26] font-bold text-sm flex items-center justify-center shrink-0">
                          {entry.displayName[0] || "S"}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-zinc-900 truncate">
                          {entry.displayName}
                        </p>
                        <p className="text-[11px] font-mono text-[#7C1D26] font-semibold">
                          {entry.studentNumber}
                        </p>
                        {entry.email && (
                          <p className="text-[11px] text-zinc-500 truncate">{entry.email}</p>
                        )}
                      </div>
                    </div>

                    {entry.ubIdUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewImage({
                            title: `UB ID — ${entry.displayName}`,
                            url: entry.ubIdUrl!,
                          })
                        }
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-[11px] font-semibold transition cursor-pointer shrink-0"
                      >
                        <CreditCard className="w-3.5 h-3.5 text-[#7C1D26]" />
                        <span>View UB ID</span>
                      </button>
                    )}
                  </div>

                  {/* Link Status & Actions */}
                  <div className="pt-2.5 border-t border-zinc-100 space-y-2">
                    {entry.linkedRoster ? (
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-1.5 text-emerald-700 font-semibold min-w-0">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            Linked to: {entry.linkedRoster.lastName}, {entry.linkedRoster.firstName} (
                            {entry.linkedRoster.studentNumber})
                          </span>
                          {entry.linkedRoster.isDropped && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold">
                              Dropped
                            </span>
                          )}
                        </div>
                        {!isSuspended && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setLinkingUserId(isEditingLink ? null : entry.userId);
                                setSelectedRosterId(entry.linkedRoster?.id || "");
                              }}
                              className="px-2 py-1 rounded-lg border border-zinc-200 text-[11px] font-semibold text-zinc-600 hover:bg-zinc-50 cursor-pointer"
                            >
                              Change
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUnlink(entry.linkedRoster!.id)}
                              className="p-1 rounded-lg border border-zinc-200 text-zinc-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="Unlink from roster"
                            >
                              <Unlink className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="flex items-center gap-1.5 text-amber-700 font-semibold">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          Not linked to a Class Roster row
                        </span>
                        {!isSuspended && (
                          <button
                            type="button"
                            onClick={() => {
                              setLinkingUserId(isEditingLink ? null : entry.userId);
                              setSelectedRosterId("");
                            }}
                            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#7C1D26] text-white text-[11px] font-semibold hover:bg-[#5E141B] cursor-pointer"
                          >
                            <Link2 className="w-3 h-3" />
                            <span>Link to Roster</span>
                          </button>
                        )}
                      </div>
                    )}

                    {isEditingLink && (
                      <div className="flex items-center gap-2 pt-1">
                        <select
                          value={selectedRosterId}
                          onChange={(e) => setSelectedRosterId(e.target.value)}
                          className="flex-1 px-2.5 py-1.5 rounded-xl border border-zinc-300 bg-white text-xs text-zinc-800 focus:outline-none focus:ring-2 focus:ring-[#7C1D26]/30"
                        >
                          <option value="">Select roster student...</option>
                          {entry.linkedRoster && (
                            <option value={entry.linkedRoster.id}>
                              {entry.linkedRoster.lastName}, {entry.linkedRoster.firstName} (
                              {entry.linkedRoster.studentNumber}) — Current
                            </option>
                          )}
                          {unlinkedRosterStudents.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.lastName}, {st.firstName} ({st.studentNumber})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={!selectedRosterId || isSaving}
                          onClick={() => handleLinkSubmit(entry)}
                          className="px-3 py-1.5 rounded-xl bg-[#7C1D26] text-white text-xs font-semibold hover:bg-[#5E141B] disabled:opacity-50 cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* UB ID / Photo Preview Modal */}
      {previewImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/70 backdrop-blur-sm"
          onClick={() => setPreviewImage(null)}
        >
          <div
            className="bg-white rounded-3xl p-4 max-w-lg w-full space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-zinc-100 pb-2.5">
              <h4 className="text-sm font-bold text-zinc-900">{previewImage.title}</h4>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                className="p-1.5 rounded-xl hover:bg-zinc-100 text-zinc-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewImage.url}
              alt={previewImage.title}
              className="w-full max-h-[65vh] object-contain rounded-2xl bg-zinc-50 border border-zinc-200"
            />
          </div>
        </div>
      )}
    </div>
  );
}
