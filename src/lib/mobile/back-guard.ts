"use client";

/**
 * LIFO registry for Android hardware Back button guards.
 * Workflows with unsaved changes (Rapid Roll-Call, Rapid Grading, Attendance/Grades Edit Mode)
 * register a guard that intercepts the hardware Back button and opens their save/discard modal
 * instead of silently navigating away.
 */

export type BackButtonGuardHandler = () => boolean;

const guardStack: BackButtonGuardHandler[] = [];

export function registerBackButtonGuard(
  handler: BackButtonGuardHandler
): () => void {
  guardStack.push(handler);
  return () => {
    const idx = guardStack.lastIndexOf(handler);
    if (idx !== -1) {
      guardStack.splice(idx, 1);
    }
  };
}

export function invokeTopBackButtonGuard(): boolean {
  for (let i = guardStack.length - 1; i >= 0; i--) {
    try {
      if (guardStack[i]()) {
        return true;
      }
    } catch {
      // Continue down stack if a stale guard throws
    }
  }
  return false;
}

export function hasActiveBackButtonGuard(): boolean {
  return guardStack.length > 0;
}
