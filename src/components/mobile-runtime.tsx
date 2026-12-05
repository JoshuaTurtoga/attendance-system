"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  WifiOff,
  Wifi,
  RefreshCw,
  ArrowDown,
  AlertTriangle,
  CloudUpload,
} from "lucide-react";
import { useAuth } from "@/features/auth/auth-context";
import { useOffline } from "@/features/offline/offline-context";
import { subscribeToNotifications } from "@/lib/data/notifications";
import { appCache } from "@/lib/cache/data-cache";
import {
  isNativePlatform,
  initNativePushNotifications,
  showNativeLocalNotification,
} from "@/lib/mobile/capacitor";
import {
  invokeTopBackButtonGuard,
  hasActiveBackButtonGuard,
} from "@/lib/mobile/back-guard";
import { ActionErrorPopup } from "./action-error-popup";

const ROOT_EXIT_PATHS = new Set([
  "/",
  "/login",
  "/instructor",
  "/instructor/today",
  "/student",
  "/student/today",
  "/admin",
  "/admin/overview",
]);

function normalizePath(p: string | null): string {
  if (!p) return "/";
  return p.replace(/\/+$/, "") || "/";
}

/**
 * Global native Android runtime & offline connectivity controller.
 *
 * Responsibilities:
 * 1. Configures StatusBar styling & safe-area class on Capacitor Android.
 * 2. Handles the Android hardware Back button (navigate back, or double-press to exit on root tabs).
 * 3. Handles deep links (`com.koalify.app://auth/callback?...`) for Supabase password recovery / auth.
 * 4. Registers FCM Push Notifications + surfaces Supabase Realtime notifications as native Android alerts.
 * 5. Monitors live network status (`@capacitor/network` + browser fallback) and displays a clear
 *    offline banner with a Retry button whenever the device loses internet connectivity.
 */
export function MobileRuntime() {
  const router = useRouter();
  const pathname = usePathname();
  const { supabase, currentUser } = useAuth();
  const {
    isOnline,
    justReconnected,
    isSyncing,
    pendingCount,
    conflictCount,
    errorCount,
    openSyncModal,
    syncNow,
  } = useOffline();

  const [exitToastVisible, setExitToastVisible] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshingPull, setIsRefreshingPull] = useState(false);
  const [pullNotice, setPullNotice] = useState<string | null>(null);
  const [callbackError, setCallbackError] = useState<{
    message: string;
    details?: string;
  } | null>(null);

  const lastBackPressRef = useRef<number>(0);
  const pathnameRef = useRef<string>(normalizePath(pathname));
  const pullStartYRef = useRef<number | null>(null);
  const pullDistanceRef = useRef<number>(0);

  useEffect(() => {
    pathnameRef.current = normalizePath(pathname);
  }, [pathname]);

  // 1. Configure Android StatusBar + safe-area HTML marker
  useEffect(() => {
    if (!isNativePlatform()) return;
    document.documentElement.classList.add("is-capacitor-native");

    void (async () => {
      try {
        const { SplashScreen } = await import("@capacitor/splash-screen");
        await SplashScreen.hide();
      } catch {
        // Non-fatal
      }
      try {
        const { StatusBar, Style } = await import("@capacitor/status-bar");
        await StatusBar.setOverlaysWebView({ overlay: false });
        await StatusBar.setBackgroundColor({ color: "#FAFAFA" });
        await StatusBar.setStyle({ style: Style.Light });
      } catch {
        // Non-fatal on unsupported platforms
      }
    })();

    return () => {
      document.documentElement.classList.remove("is-capacitor-native");
    };
  }, []);

  // 2. Android hardware Back button + Deep link handling
  useEffect(() => {
    if (!isNativePlatform()) return;

    let removeBack: (() => Promise<void>) | null = null;
    let removeUrl: (() => Promise<void>) | null = null;

    void (async () => {
      try {
        const { App } = await import("@capacitor/app");

        const backHandle = await App.addListener("backButton", ({ canGoBack }) => {
          // Give active workflows (Rapid Roll-Call, Rapid Grading, Edit Mode) first right to intercept
          if (invokeTopBackButtonGuard()) {
            return;
          }

          const current = pathnameRef.current;
          const isRoot = ROOT_EXIT_PATHS.has(current);

          if (!isRoot && (canGoBack || window.history.length > 1)) {
            router.back();
            return;
          }

          const now = Date.now();
          if (now - lastBackPressRef.current < 2000) {
            void App.exitApp();
          } else {
            lastBackPressRef.current = now;
            setExitToastVisible(true);
            window.setTimeout(() => setExitToastVisible(false), 2000);
          }
        });
        removeBack = () => backHandle.remove();

        const handleIncomingUrl = async (rawUrl: string) => {
          if (!rawUrl) return;
          try {
            const parsed = new URL(rawUrl);
            const searchParams = parsed.searchParams;
            const hashStr = parsed.hash.startsWith("#")
              ? parsed.hash.slice(1)
              : parsed.hash;
            const hashParams = new URLSearchParams(hashStr);

            // Surface Supabase OAuth / recovery callback errors cleanly
            const urlError =
              hashParams.get("error_description") ||
              searchParams.get("error_description") ||
              hashParams.get("error") ||
              searchParams.get("error");
            if (urlError) {
              setCallbackError({
                message:
                  "The authentication callback link could not be completed. The link may have expired or the redirect URL may not be allowed yet.",
                details: urlError,
              });
              return;
            }

            // Handle Supabase PKCE code exchange
            const code = searchParams.get("code");
            if (code && supabase) {
              const { error } = await supabase.auth.exchangeCodeForSession(code);
              if (error) {
                setCallbackError({
                  message:
                    "Could not verify the authentication callback link. Please request a new link and try again.",
                  details: error.message,
                });
                return;
              }
            }

            // Handle Supabase implicit flow tokens in hash (e.g., password recovery)
            const accessToken = hashParams.get("access_token");
            const refreshToken = hashParams.get("refresh_token");
            if (accessToken && refreshToken && supabase) {
              const { error } = await supabase.auth.setSession({
                access_token: accessToken,
                refresh_token: refreshToken,
              });
              if (error) {
                setCallbackError({
                  message:
                    "Could not restore your recovery session from the email link.",
                  details: error.message,
                });
                return;
              }
            }

            const linkType =
              hashParams.get("type") || searchParams.get("type") || "";
            const nextParam = searchParams.get("next");

            if (linkType === "recovery") {
              router.push("/forgot-password?type=recovery");
            } else if (nextParam && nextParam.startsWith("/")) {
              router.push(nextParam);
            } else if (
              parsed.hostname === "forgot-password" ||
              parsed.pathname.includes("forgot-password")
            ) {
              router.push("/forgot-password?type=recovery");
            }
          } catch (err) {
            console.warn("[mobile] Failed to parse deep link:", err);
            setCallbackError({
              message:
                "Koalify received an authentication link, but could not process it.",
              details: err instanceof Error ? err.message : String(err),
            });
          }
        };

        const urlHandle = await App.addListener("appUrlOpen", (event) => {
          void handleIncomingUrl(event.url);
        });
        removeUrl = () => urlHandle.remove();

        // Check if app was cold-launched via deep link
        const launch = await App.getLaunchUrl();
        if (launch?.url) {
          void handleIncomingUrl(launch.url);
        }
      } catch (err) {
        console.warn("[mobile] App plugin init skipped:", err);
      }
    })();

    return () => {
      if (removeBack) void removeBack();
      if (removeUrl) void removeUrl();
    };
  }, [router, supabase]);

  // 3. Push notifications (FCM) + Realtime Local Notifications on native Android
  useEffect(() => {
    if (!isNativePlatform() || !currentUser || !supabase) return;

    let cleanupPush: (() => void) | null = null;
    let cancelled = false;

    void initNativePushNotifications({
      onAction: (data) => {
        const route = typeof data.route === "string" ? data.route : null;
        if (route && route.startsWith("/")) {
          router.push(route);
        }
      },
    }).then((cleanup) => {
      if (cancelled) {
        cleanup();
      } else {
        cleanupPush = cleanup;
      }
    });

    const unsubscribeRealtime = subscribeToNotifications(
      supabase,
      currentUser.id,
      (notification) => {
        void showNativeLocalNotification(
          notification.title,
          notification.body || "You have a new update in Koalify."
        );
      }
    );

    return () => {
      cancelled = true;
      if (cleanupPush) cleanupPush();
      unsubscribeRealtime();
    };
  }, [currentUser, supabase, router]);

  // 4. Pull-to-Refresh gesture (safe against losing offline/unsynced edits)
  useEffect(() => {
    const PULL_THRESHOLD = 68;

    const isInsideScrolledContainer = (target: EventTarget | null): boolean => {
      let el = target instanceof HTMLElement ? target : null;
      while (el && el !== document.body && el !== document.documentElement) {
        if (
          el.getAttribute("role") === "dialog" ||
          el.getAttribute("role") === "alertdialog"
        ) {
          return true;
        }
        const style = window.getComputedStyle(el);
        const overflowY = style.overflowY;
        if (
          (overflowY === "auto" || overflowY === "scroll") &&
          el.scrollHeight > el.clientHeight &&
          el.scrollTop > 0
        ) {
          return true;
        }
        el = el.parentElement;
      }
      return false;
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (isRefreshingPull) return;
      if (e.touches.length !== 1) return;
      if (hasActiveBackButtonGuard()) return;
      if (window.scrollY > 2) return;
      if (isInsideScrolledContainer(e.target)) return;

      pullStartYRef.current = e.touches[0].clientY;
      pullDistanceRef.current = 0;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (pullStartYRef.current === null || isRefreshingPull) return;
      if (window.scrollY > 2) {
        pullStartYRef.current = null;
        if (pullDistanceRef.current > 0) {
          pullDistanceRef.current = 0;
          setPullDistance(0);
        }
        return;
      }

      const deltaY = e.touches[0].clientY - pullStartYRef.current;
      if (deltaY <= 8) {
        if (pullDistanceRef.current > 0) {
          pullDistanceRef.current = 0;
          setPullDistance(0);
        }
        return;
      }

      const damped = Math.min(104, Math.round((deltaY - 8) * 0.48));
      pullDistanceRef.current = damped;
      setPullDistance(damped);
    };

    const handleTouchEnd = () => {
      if (pullStartYRef.current === null) return;
      const finalPull = pullDistanceRef.current;
      pullStartYRef.current = null;
      pullDistanceRef.current = 0;

      if (finalPull >= PULL_THRESHOLD) {
        if (!isOnline) {
          setPullDistance(0);
          setPullNotice("Offline Mode — reconnect to refresh from server");
          window.setTimeout(() => setPullNotice(null), 2600);
          return;
        }

        setIsRefreshingPull(true);
        setPullDistance(PULL_THRESHOLD);

        void (async () => {
          try {
            if (pendingCount + conflictCount + errorCount > 0) {
              const summary = await syncNow();
              if (summary.remainingCount > 0) {
                setIsRefreshingPull(false);
                setPullDistance(0);
                setPullNotice(
                  "Some changes still need review in Sync Center before refreshing"
                );
                window.setTimeout(() => setPullNotice(null), 3000);
                return;
              }
            }
            appCache.clear();
            window.location.reload();
          } catch {
            setIsRefreshingPull(false);
            setPullDistance(0);
          }
        })();
      } else {
        setPullDistance(0);
      }
    };

    window.addEventListener("touchstart", handleTouchStart, { passive: true });
    window.addEventListener("touchmove", handleTouchMove, { passive: true });
    window.addEventListener("touchend", handleTouchEnd, { passive: true });
    window.addEventListener("touchcancel", handleTouchEnd, { passive: true });

    return () => {
      window.removeEventListener("touchstart", handleTouchStart);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("touchend", handleTouchEnd);
      window.removeEventListener("touchcancel", handleTouchEnd);
    };
  }, [isRefreshingPull, isOnline, pendingCount, conflictCount, errorCount, syncNow]);

  const totalUnsynced = pendingCount + conflictCount + errorCount;

  return (
    <>
      {(pullDistance > 0 || isRefreshingPull) && (
        <div
          aria-live="polite"
          className="fixed top-2 left-1/2 -translate-x-1/2 z-[95] pointer-events-none transition-transform duration-150"
          style={{
            transform: `translate(-50%, ${Math.max(0, Math.min(pullDistance, 76) - 20)}px)`,
          }}
        >
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-white border border-zinc-200 shadow-lg text-xs font-bold text-[#7C1D26]">
            {isRefreshingPull ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Syncing &amp; Refreshing…</span>
              </>
            ) : pullDistance >= 68 ? (
              <>
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{isOnline ? "Release to refresh" : "Offline Mode"}</span>
              </>
            ) : (
              <>
                <ArrowDown className="w-3.5 h-3.5" />
                <span>{isOnline ? "Pull to refresh" : "Offline Mode"}</span>
              </>
            )}
          </div>
        </div>
      )}

      {pullNotice && (
        <div
          role="status"
          className="fixed top-12 left-1/2 -translate-x-1/2 z-[105] bg-white/95 backdrop-blur-md text-zinc-900 border border-amber-200/90 px-4 py-2 rounded-full shadow-lg shadow-zinc-950/10 text-xs font-semibold whitespace-nowrap max-w-[92vw] truncate flex items-center gap-2"
        >
          <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
          <span className="truncate">{pullNotice}</span>
        </div>
      )}

      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-3 right-3 left-3 sm:left-auto sm:max-w-md z-[85] bg-white/95 backdrop-blur-md text-zinc-900 px-3.5 py-2.5 rounded-2xl shadow-lg shadow-zinc-950/10 border border-zinc-200/90 border-l-4 border-l-amber-500"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-200/80 text-amber-700 flex items-center justify-center shrink-0">
                <WifiOff className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-zinc-900 truncate">
                  Offline Mode
                </p>
                <p className="text-[11px] text-zinc-500 truncate">
                  {totalUnsynced > 0
                    ? `${totalUnsynced} saved locally · Syncs when online`
                    : "Changes save locally on this device"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={openSyncModal}
              className="shrink-0 px-3 py-1.5 rounded-xl bg-zinc-100 hover:bg-zinc-200/80 border border-zinc-200/80 text-zinc-800 text-[11px] font-semibold transition cursor-pointer whitespace-nowrap"
            >
              Sync Center
            </button>
          </div>
        </div>
      )}

      {isOnline && conflictCount > 0 && (
        <div
          role="alert"
          className="fixed bottom-3 right-3 left-3 sm:left-auto sm:max-w-md z-[85] bg-white/95 backdrop-blur-md text-zinc-900 px-3.5 py-2.5 rounded-2xl shadow-lg shadow-zinc-950/10 border border-zinc-200/90 border-l-4 border-l-[#7C1D26]"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-[#7C1D26]/10 border border-[#7C1D26]/20 text-[#7C1D26] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-zinc-900 truncate">
                  {conflictCount} sync conflict{conflictCount === 1 ? "" : "s"}
                </p>
                <p className="text-[11px] text-zinc-500 truncate">
                  Tap to choose which version to keep
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={openSyncModal}
              className="shrink-0 px-3 py-1.5 rounded-xl bg-[#7C1D26] hover:bg-[#5E141B] text-white text-[11px] font-bold shadow-xs shadow-[#7C1D26]/20 transition cursor-pointer whitespace-nowrap"
            >
              Resolve
            </button>
          </div>
        </div>
      )}

      {isOnline && conflictCount === 0 && (pendingCount > 0 || errorCount > 0) && (
        <div
          role="status"
          className="fixed bottom-3 right-3 left-3 sm:left-auto sm:max-w-md z-[85] bg-white/95 backdrop-blur-md text-zinc-900 px-3.5 py-2.5 rounded-2xl shadow-lg shadow-zinc-950/10 border border-zinc-200/90 border-l-4 border-l-[#7C1D26]"
        >
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-[#7C1D26]/10 border border-[#7C1D26]/20 text-[#7C1D26] flex items-center justify-center shrink-0">
                <CloudUpload
                  className={`w-4 h-4 ${isSyncing ? "animate-pulse" : ""}`}
                />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-zinc-900 truncate">
                  {isSyncing
                    ? "Syncing offline changes…"
                    : `${pendingCount + errorCount} local change${
                        pendingCount + errorCount === 1 ? "" : "s"
                      }`}
                </p>
                <p className="text-[11px] text-zinc-500 truncate">
                  {isSyncing ? "Uploading safely to cloud" : "Ready to sync with cloud"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={isSyncing}
                onClick={() => void syncNow()}
                className="px-3 py-1.5 rounded-xl bg-[#7C1D26] text-white text-[11px] font-bold hover:bg-[#5E141B] disabled:opacity-50 shadow-xs shadow-[#7C1D26]/20 transition cursor-pointer whitespace-nowrap"
              >
                {isSyncing ? "Syncing" : "Sync Now"}
              </button>
              <button
                type="button"
                onClick={openSyncModal}
                className="px-2.5 py-1.5 rounded-xl bg-zinc-100 border border-zinc-200/80 text-zinc-700 text-[11px] font-semibold hover:bg-zinc-200/80 transition cursor-pointer whitespace-nowrap"
              >
                View
              </button>
            </div>
          </div>
        </div>
      )}

      {justReconnected && isOnline && totalUnsynced === 0 && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-3 left-1/2 -translate-x-1/2 z-[100] bg-white/95 backdrop-blur-md text-zinc-900 border border-emerald-200 px-3.5 py-2 rounded-full shadow-lg shadow-zinc-950/10 flex items-center gap-2 text-xs font-semibold whitespace-nowrap"
        >
          <span className="w-5 h-5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
            <Wifi className="w-3 h-3" />
          </span>
          <span>Back online · All synced</span>
        </div>
      )}

      {exitToastVisible && (
        <div
          role="status"
          className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[100] bg-zinc-900/95 text-white px-4 py-2 rounded-full shadow-lg text-xs font-semibold"
        >
          Press back again to exit Koalify
        </div>
      )}

      <ActionErrorPopup
        isOpen={Boolean(callbackError)}
        title="Auth Callback Failed"
        message={
          callbackError?.message ||
          "The authentication callback link could not be processed."
        }
        hint="If this keeps happening on Android, verify that com.koalify.app://auth/callback is added under Supabase Dashboard → Authentication → URL Configuration → Redirect URLs."
        details={callbackError?.details}
        onClose={() => setCallbackError(null)}
      />
    </>
  );
}
