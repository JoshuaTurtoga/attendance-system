"use client";

import React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { ClientPortal } from "./client-portal";
import { useOffline } from "@/features/offline/offline-context";
import {
  formatOfflineValueSummary,
  type GradeItemCreatePayload,
  type GradeMutationPayload,
} from "@/lib/offline/conflict-engine";

function formatRelativeTimestamp(ts: number): string {
  const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (diffSec < 10) return "Just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function OfflineSyncModal() {
  const {
    isOnline,
    isCheckingNetwork,
    isSyncing,
    autoSyncEnabled,
    setAutoSyncEnabled,
    autoRefreshRemote,
    setAutoRefreshRemote,
    lastSyncedAt,
    outboxItems,
    conflictCount,
    isSyncModalOpen,
    closeSyncModal,
    checkConnectionNow,
    syncNow,
    resolveConflict,
    resolveAllConflicts,
    discardOutboxItem,
  } = useOffline();

  if (!isSyncModalOpen) return null;

  const conflictItems = outboxItems.filter((i) => i.status === "conflict");
  const queueItems = outboxItems.filter((i) => i.status !== "conflict");

  return (
    <ClientPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="offline-sync-modal-title"
        className="fixed inset-0 z-[115] flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-sm animate-in fade-in duration-150"
        onClick={closeSyncModal}
      >
        <div
          className="w-full max-w-xl max-h-[88vh] flex flex-col bg-white rounded-3xl border border-zinc-200/80 shadow-2xl overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="px-6 py-4 border-b border-zinc-100 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 border ${
                  conflictCount > 0
                    ? "bg-[#7C1D26]/10 border-[#7C1D26]/20 text-[#7C1D26]"
                    : isOnline
                    ? "bg-emerald-50 border-emerald-200/80 text-emerald-700"
                    : "bg-amber-50 border-amber-200/80 text-amber-700"
                }`}
              >
                {isOnline ? (
                  <Wifi className="w-5 h-5" />
                ) : (
                  <WifiOff className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2
                    id="offline-sync-modal-title"
                    className="text-base font-bold text-zinc-950 tracking-tight"
                  >
                    Sync Center
                  </h2>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                      isOnline
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                        : "bg-amber-50 text-amber-800 border-amber-200/80"
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isOnline ? "bg-emerald-500" : "bg-amber-500"
                      }`}
                    />
                    {isOnline ? "Online Mode" : "Offline Mode"}
                  </span>
                </div>
                <p className="text-xs text-zinc-500 mt-0.5 truncate">
                  {lastSyncedAt
                    ? `Last synced ${formatRelativeTimestamp(lastSyncedAt)}`
                    : isOnline
                    ? "Connected to Koalify Cloud"
                    : "Changes are saved locally on this device"}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={closeSyncModal}
              aria-label="Close Sync Center"
              className="p-1.5 rounded-xl hover:bg-zinc-100 text-zinc-400 hover:text-zinc-700 transition cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Controls Bar */}
          <div className="px-6 py-3.5 bg-zinc-50/70 border-b border-zinc-100 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex flex-col gap-2">
              <button
                type="button"
                role="switch"
                aria-checked={autoSyncEnabled}
                onClick={() => setAutoSyncEnabled(!autoSyncEnabled)}
                className="inline-flex items-center gap-2.5 text-xs font-semibold text-zinc-700 cursor-pointer select-none"
              >
                <span
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                    autoSyncEnabled ? "bg-[#7C1D26]" : "bg-zinc-300"
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                      autoSyncEnabled ? "translate-x-[18px]" : "translate-x-[3px]"
                    }`}
                  />
                </span>
                <span>Auto-sync on reconnect</span>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={autoRefreshRemote}
                onClick={() => setAutoRefreshRemote(!autoRefreshRemote)}
                className="inline-flex items-center gap-2.5 text-xs font-semibold text-zinc-700 cursor-pointer select-none"
              >
                <span
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                    autoRefreshRemote ? "bg-[#7C1D26]" : "bg-zinc-300"
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                      autoRefreshRemote ? "translate-x-[18px]" : "translate-x-[3px]"
                    }`}
                  />
                </span>
                <span>Auto-refresh remote updates</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              {!isOnline && (
                <button
                  type="button"
                  disabled={isCheckingNetwork}
                  onClick={() => void checkConnectionNow()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 text-xs font-semibold shadow-xs transition cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      isCheckingNetwork ? "animate-spin" : ""
                    }`}
                  />
                  <span>
                    {isCheckingNetwork ? "Checking…" : "Check Connection"}
                  </span>
                </button>
              )}

              <button
                type="button"
                disabled={!isOnline || isSyncing || queueItems.length === 0}
                onClick={() => void syncNow()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#7C1D26] hover:bg-[#5E141B] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-bold shadow-xs shadow-[#7C1D26]/20 transition cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`}
                />
                <span>{isSyncing ? "Syncing…" : "Sync Now"}</span>
              </button>
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto p-6 space-y-5">
            {/* Conflict Resolution Section */}
            {conflictCount > 0 && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-[#7C1D26] shrink-0" />
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#7C1D26]">
                      Conflicts Requiring Review ({conflictCount})
                    </h3>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!isOnline || isSyncing}
                      onClick={() => void resolveAllConflicts("keep_local")}
                      className="px-2.5 py-1 rounded-xl bg-[#7C1D26]/10 hover:bg-[#7C1D26]/15 text-[#7C1D26] text-[11px] font-bold transition cursor-pointer disabled:opacity-45"
                    >
                      Keep All Mine
                    </button>
                    <button
                      type="button"
                      disabled={!isOnline || isSyncing}
                      onClick={() => void resolveAllConflicts("keep_server")}
                      className="px-2.5 py-1 rounded-xl bg-zinc-100 hover:bg-zinc-200/80 border border-zinc-200/70 text-zinc-700 text-[11px] font-semibold transition cursor-pointer disabled:opacity-45"
                    >
                      Keep All Server
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  {conflictItems.map((item) => (
                    <div
                      key={item.id}
                      className="p-4 rounded-2xl border border-zinc-200/90 border-l-4 border-l-[#7C1D26] bg-white shadow-xs space-y-3"
                    >
                      <div>
                        <p className="text-xs font-bold text-zinc-950">
                          {item.label}
                        </p>
                        <p className="text-[11px] text-zinc-500 mt-0.5">
                          Another session updated this record while you were offline.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                        <div className="p-2.5 rounded-xl bg-zinc-50/80 border border-zinc-200/80">
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-0.5">
                            Original
                          </span>
                          <span className="font-semibold text-zinc-700 break-words">
                            {formatOfflineValueSummary(item.kind, item.baseValue)}
                          </span>
                        </div>
                        <div className="p-2.5 rounded-xl bg-[#7C1D26]/5 border border-[#7C1D26]/20">
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-[#7C1D26] mb-0.5">
                            Your Offline Edit
                          </span>
                          <span className="font-bold text-zinc-950 break-words">
                            {formatOfflineValueSummary(item.kind, item.localValue)}
                          </span>
                        </div>
                        <div className="p-2.5 rounded-xl bg-sky-50/70 border border-sky-200/80">
                          <span className="block text-[10px] font-bold uppercase tracking-wider text-sky-700 mb-0.5">
                            Server Current
                          </span>
                          <span className="font-bold text-zinc-950 break-words">
                            {formatOfflineValueSummary(item.kind, item.serverValue)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          disabled={!isOnline || isSyncing}
                          onClick={() =>
                            void resolveConflict(item.id, "keep_server")
                          }
                          className="px-3.5 py-1.5 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-semibold text-zinc-700 transition cursor-pointer disabled:opacity-45"
                        >
                          Keep Server
                        </button>
                        <button
                          type="button"
                          disabled={!isOnline || isSyncing}
                          onClick={() =>
                            void resolveConflict(item.id, "keep_local")
                          }
                          className="px-3.5 py-1.5 rounded-xl bg-[#7C1D26] hover:bg-[#5E141B] text-white text-xs font-bold shadow-xs shadow-[#7C1D26]/20 transition cursor-pointer disabled:opacity-45"
                        >
                          Keep Mine
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Pending / Error Queue Section */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                  Pending Local Changes ({queueItems.length})
                </h3>
              </div>

              {queueItems.length === 0 && conflictCount === 0 ? (
                <div className="p-7 rounded-2xl bg-zinc-50/80 border border-zinc-200/80 text-center space-y-2.5">
                  <div
                    className={`w-11 h-11 rounded-2xl mx-auto flex items-center justify-center border ${
                      isOnline
                        ? "bg-emerald-50 border-emerald-200/80 text-emerald-600"
                        : "bg-amber-50 border-amber-200/80 text-amber-600"
                    }`}
                  >
                    {isOnline ? (
                      <CheckCircle2 className="w-5 h-5" />
                    ) : (
                      <WifiOff className="w-5 h-5" />
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-zinc-900">
                      {isOnline ? "All caught up" : "Ready for offline edits"}
                    </p>
                    <p className="text-[11px] text-zinc-500 max-w-xs mx-auto leading-relaxed">
                      {isOnline
                        ? "Everything on this device is synchronized with Koalify Cloud."
                        : "Edits you save offline will queue here safely until internet returns."}
                    </p>
                  </div>
                </div>
              ) : queueItems.length === 0 ? (
                <p className="text-xs text-zinc-500">
                  No other pending items. Resolve the conflicts above to finish syncing.
                </p>
              ) : (
                <div className="divide-y divide-zinc-100 rounded-2xl border border-zinc-200/80 overflow-hidden shadow-xs">
                  {queueItems.map((item) => {
                    const dependentCount =
                      item.kind === "grade_item_create"
                        ? outboxItems.filter((other) => {
                            if (other.kind !== "grade_upsert") return false;
                            const parentTempId = (
                              item.payload as Partial<GradeItemCreatePayload>
                            ).tempId;
                            return (
                              Boolean(parentTempId) &&
                              (other.payload as Partial<GradeMutationPayload>)
                                .gradeItemId === parentTempId
                            );
                          }).length
                        : 0;

                    return (
                      <div
                        key={item.id}
                        className="p-3.5 bg-white flex items-start justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold text-zinc-900">
                              {item.label}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                                item.status === "error"
                                  ? "bg-rose-50 text-[#7C1D26] border-rose-200"
                                  : item.status === "syncing"
                                  ? "bg-sky-50 text-sky-700 border-sky-200"
                                  : "bg-amber-50 text-amber-800 border-amber-200/80"
                              }`}
                            >
                              {item.status}
                            </span>
                            {dependentCount > 0 && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-zinc-100 text-zinc-700 border border-zinc-200/80">
                                +{dependentCount} score
                                {dependentCount === 1 ? "" : "s"} linked
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-600 break-words">
                            {formatOfflineValueSummary(item.kind, item.localValue)}
                          </p>
                          {item.errorMessage && (
                            <p className="text-[11px] text-[#7C1D26] font-semibold">
                              {item.errorMessage}
                            </p>
                          )}
                          <p className="text-[10px] text-zinc-400 font-mono">
                            Saved {formatRelativeTimestamp(item.updatedAt)}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={isSyncing}
                          onClick={() => {
                            if (
                              dependentCount > 0 &&
                              !window.confirm(
                                `Discard "${item.label}" and its ${dependentCount} linked offline score${
                                  dependentCount === 1 ? "" : "s"
                                }? This cannot be undone.`
                              )
                            ) {
                              return;
                            }
                            void discardOutboxItem(item.id);
                          }}
                          title="Discard offline change"
                          className="p-1.5 rounded-xl text-zinc-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer shrink-0 disabled:opacity-40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="px-6 py-3.5 bg-zinc-50/70 border-t border-zinc-100 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 text-[11px] text-zinc-500 min-w-0">
              <ShieldCheck className="w-4 h-4 text-[#7C1D26] shrink-0" />
              <span className="truncate">
                Saved privately to your signed-in account on this device.
              </span>
            </div>
            <button
              type="button"
              onClick={closeSyncModal}
              className="px-4 py-1.5 rounded-xl bg-white border border-zinc-200 hover:bg-zinc-50 text-xs font-semibold text-zinc-700 transition cursor-pointer shrink-0"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </ClientPortal>
  );
}
