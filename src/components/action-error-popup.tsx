"use client";

import React from "react";
import { AlertTriangle, X, RefreshCw } from "lucide-react";

export interface ActionErrorPopupProps {
  isOpen: boolean;
  title: string;
  message: string;
  hint?: string;
  details?: string;
  onClose: () => void;
  onRetry?: () => void;
}

/**
 * Reusable modal error dialog for surfacing actionable mobile / backend errors
 * (such as unconfigured auth callback redirect URLs or unreachable provisioning endpoints).
 */
export function ActionErrorPopup({
  isOpen,
  title,
  message,
  hint,
  details,
  onClose,
  onRetry,
}: ActionErrorPopupProps) {
  if (!isOpen) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="action-error-popup-title"
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-zinc-950/65 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white rounded-3xl border border-zinc-200 shadow-2xl p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-rose-50 border border-rose-200 text-[#7C1D26] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3
                id="action-error-popup-title"
                className="text-base font-black text-zinc-950 tracking-tight"
              >
                {title}
              </h3>
              <p className="text-xs text-zinc-600 mt-1 leading-relaxed">
                {message}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close error dialog"
            className="p-1.5 rounded-xl hover:bg-zinc-100 text-zinc-400 hover:text-zinc-700 transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {hint && (
          <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 text-xs leading-relaxed">
            <p className="font-bold text-amber-900 mb-1">Setup / Troubleshooting</p>
            <p>{hint}</p>
          </div>
        )}

        {details && (
          <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200 text-[11px] font-mono text-zinc-600 break-words">
            {details}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-100">
          {onRetry && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onRetry();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-zinc-200 hover:bg-zinc-50 text-xs font-semibold text-zinc-700 transition cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Try Again</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-[#7C1D26] hover:bg-[#5E141B] text-white text-xs font-bold shadow-xs transition cursor-pointer"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
}
