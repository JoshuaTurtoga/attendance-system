"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { WifiOff, Wifi, RefreshCw, ArrowDown } from "lucide-react";
import { useAuth } from "@/features/auth/auth-context";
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

  const [isOffline, setIsOffline] = useState(false);
  const [justReconnected, setJustReconnected] = useState(false);
  const [isCheckingNetwork, setIsCheckingNetwork] = useState(false);
  const [exitToastVisible, setExitToastVisible] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshingPull, setIsRefreshingPull] = useState(false);
  const [callbackError, setCallbackError] = useState<{
    message: string;
    details?: string;
  } | null>(null);

  const lastBackPressRef = useRef<number>(0);
  const pathnameRef = useRef<string>(normalizePath(pathname));
  const wasOfflineRef = useRef<boolean>(false);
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

  // 4. Global Offline / Network Connectivity Monitoring (Android + Web)
  const applyConnectivity = useCallback((connected: boolean) => {
    if (!connected) {
      wasOfflineRef.current = true;
      setIsOffline(true);
      setJustReconnected(false);
    } else {
      setIsOffline(false);
      if (wasOfflineRef.current) {
        wasOfflineRef.current = false;
        setJustReconnected(true);
        window.setTimeout(() => setJustReconnected(false), 3000);
      }
    }
  }, []);

  useEffect(() => {
    let removeNetworkListener: (() => Promise<void>) | null = null;

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      queueMicrotask(() => applyConnectivity(false));
    }

    const handleOnline = () => applyConnectivity(true);
    const handleOffline = () => applyConnectivity(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    if (isNativePlatform()) {
      void (async () => {
        try {
          const { Network } = await import("@capacitor/network");
          const status = await Network.getStatus();
          applyConnectivity(status.connected);

          const handle = await Network.addListener(
            "networkStatusChange",
            (nextStatus) => {
              applyConnectivity(nextStatus.connected);
            }
          );
          removeNetworkListener = () => handle.remove();
        } catch {
          // Browser online/offline events remain active as fallback
        }
      })();
    }

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      if (removeNetworkListener) void removeNetworkListener();
    };
  }, [applyConnectivity]);

  // 5. Pull-to-Refresh gesture (drag down at top of screen and release to reload fresh data)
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
        setIsRefreshingPull(true);
        setPullDistance(PULL_THRESHOLD);
        appCache.clear();
        window.setTimeout(() => {
          window.location.reload();
        }, 250);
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
  }, [isRefreshingPull]);

  const handleRetryConnection = async () => {
    setIsCheckingNetwork(true);
    try {
      if (isNativePlatform()) {
        const { Network } = await import("@capacitor/network");
        const status = await Network.getStatus();
        applyConnectivity(status.connected);
        if (status.connected) {
          router.refresh();
        }
      } else {
        const online = typeof navigator !== "undefined" ? navigator.onLine : true;
        applyConnectivity(online);
        if (online) {
          router.refresh();
        }
      }
    } finally {
      window.setTimeout(() => setIsCheckingNetwork(false), 400);
    }
  };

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
                <span>Refreshing…</span>
              </>
            ) : pullDistance >= 68 ? (
              <>
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Release to refresh</span>
              </>
            ) : (
              <>
                <ArrowDown className="w-3.5 h-3.5" />
                <span>Pull to refresh</span>
              </>
            )}
          </div>
        </div>
      )}

      {isOffline && (
        <div
          role="alert"
          aria-live="assertive"
          className="fixed top-0 inset-x-0 z-[100] bg-[#7C1D26] text-white px-4 py-2.5 shadow-lg border-b border-[#5E141B]"
        >
          <div className="max-w-5xl mx-auto flex items-center justify-between gap-3 text-xs sm:text-sm">
            <div className="flex items-center gap-2.5 min-w-0">
              <WifiOff className="w-4 h-4 shrink-0 text-amber-200" />
              <span className="font-semibold leading-snug">
                No internet connection. Connect to Wi-Fi or mobile data to load or save records.
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleRetryConnection()}
              disabled={isCheckingNetwork}
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isCheckingNetwork ? "animate-spin" : ""}`}
              />
              <span>Retry</span>
            </button>
          </div>
        </div>
      )}

      {justReconnected && !isOffline && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-3 left-1/2 -translate-x-1/2 z-[100] bg-emerald-700 text-white px-4 py-2 rounded-full shadow-lg flex items-center gap-2 text-xs font-bold"
        >
          <Wifi className="w-3.5 h-3.5" />
          <span>Back online</span>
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
