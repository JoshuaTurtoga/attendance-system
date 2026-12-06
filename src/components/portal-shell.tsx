"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { AcademicClass } from "@/types";
import { useAuth } from "@/features/auth/auth-context";
import { useOffline } from "@/features/offline/offline-context";
import {
  loadOfflineSnapshot,
  saveOfflineSnapshot,
} from "@/lib/offline/offline-db";
import { prefetchInstructorClassesOffline } from "@/lib/offline/offline-prefetch";
import { formatRemoteSyncBannerText } from "@/lib/offline/live-sync";
import {
  ensureFreshSupabaseSession,
  verifyActiveSessionOnEmptyRead,
} from "@/lib/supabase/session-guard";
import { Sidebar, type SidebarNavItem } from "@/components/sidebar";
import { StaggeredView } from "@/components/staggered-view";
import Footer from "@/components/shared/Footer";
import {
  InstructorHub,
  type InstructorViewTab,
} from "@/components/instructor-hub";
import { AdminHub, type AdminTab } from "@/components/admin-hub";
import { StudentHub, type StudentTab } from "@/components/student-hub";
import {
  ClassWorkspace,
  type WorkspaceTab,
} from "@/components/class-workspace";
import {
  createClass as apiCreateClass,
  deleteClass as apiDeleteClass,
  listVisibleClasses,
  type CreateClassInput,
} from "@/lib/data/classes";
import { appCache } from "@/lib/cache/data-cache";
import {
  parsePortalPathname,
  isAuthorizedForRoute,
  setLastActivePath,
  getRoleDefaultRoute,
  getClassWorkspaceHref,
} from "@/lib/routing/routes";
import { FirstTimePasswordModal } from "./first-time-password-modal";
import { SuspensionNoticeBanner } from "./suspension-notice-banner";
import {
  ArrowLeft,
  Users,
  CheckCircle2,
  UserCheck,
  TrendingUp,
  FileText,
  WifiOff,
  AlertTriangle,
  CloudUpload,
  RefreshCw,
  X,
} from "lucide-react";

export interface OpenClassOptions {
  tab?: WorkspaceTab;
  rollCall?: boolean;
  gradingToday?: boolean;
}

export interface PortalContextValue {
  classes: AcademicClass[];
  isLoadingClasses: boolean;
  hasLoadedClasses: boolean;
  classesError: string | null;
  loadClasses: () => Promise<void>;
  createClass: (input: CreateClassInput) => Promise<void>;
  deleteClass: (classId: string) => Promise<void>;
  selectedClass: AcademicClass | null;
  activeWorkspaceTab: WorkspaceTab;
  openClass: (cls: AcademicClass, options?: OpenClassOptions) => void;
  closeClass: () => void;
}

const ACTIVE_WORKSPACE_CLASS_STORAGE_KEY = "koalify_active_workspace_class_id";

const PortalContext = createContext<PortalContextValue | null>(null);

export function usePortal() {
  const ctx = useContext(PortalContext);
  if (!ctx) {
    throw new Error("usePortal must be used within a PortalShell");
  }
  return ctx;
}

const WORKSPACE_TABS: {
  id: WorkspaceTab;
  label: string;
  icon: React.ReactNode;
}[] = [
  { id: "roster", label: "Class Roster", icon: <Users className="w-4 h-4" /> },
  {
    id: "accounts",
    label: "Koalify Accounts",
    icon: <UserCheck className="w-4 h-4" />,
  },
  {
    id: "attendance",
    label: "Attendance System",
    icon: <CheckCircle2 className="w-4 h-4" />,
  },
  {
    id: "grades",
    label: "Grades",
    icon: <TrendingUp className="w-4 h-4" />,
  },
  { id: "notes", label: "Class Notes", icon: <FileText className="w-4 h-4" /> },
];

export interface PortalShellProps {
  children?: React.ReactNode;
}

/**
 * Authenticated portal shell. The curved sidebar is the single navigation
 * control for every role — including the class workspace sub-views, which
 * surface in the sidebar while a class is open.
 */
export function PortalShell({ children }: PortalShellProps) {
  const { activeView, currentUser, supabase, isAuthenticated, isLoading } =
    useAuth();
  const {
    isOnline,
    isSyncing,
    pendingCount,
    conflictCount,
    errorCount,
    openSyncModal,
    syncNow,
    showOnlineOnlyAlert,
    remoteUpdateNotice,
    isRefreshingRemote,
    applyRemoteRefresh,
    dismissRemoteUpdate,
  } = useOffline();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchString = searchParams?.toString() ?? "";

  // Instructor class list + open workspace state
  const [classes, setClasses] = useState<AcademicClass[]>([]);
  const [isLoadingClasses, setIsLoadingClasses] = useState(false);
  const [hasLoadedClasses, setHasLoadedClasses] = useState(false);
  const [classesError, setClassesError] = useState<string | null>(null);

  // Tab fallbacks for in-memory/direct rendering
  const [fallbackInstructorTab, setFallbackInstructorTab] =
    useState<InstructorViewTab>("today");
  const [fallbackAdminTab, setFallbackAdminTab] = useState<AdminTab>("overview");
  const [fallbackStudentTab, setFallbackStudentTab] =
    useState<StudentTab>("today");
  const [fallbackSelectedClass, setFallbackSelectedClass] =
    useState<AcademicClass | null>(null);
  const [fallbackWorkspaceTab, setFallbackWorkspaceTab] =
    useState<WorkspaceTab>("roster");
  const [autoLaunchRollCall, setAutoLaunchRollCall] = useState(false);
  const [autoLaunchGradingToday, setAutoLaunchGradingToday] = useState(false);

  // Parse current route pathname and query parameters
  const parsedPath = parsePortalPathname(pathname || "/", searchString);

  // Load instructor classes whenever instructor view is active (with IndexedDB offline snapshot fallback)
  const loadClasses = useCallback(async () => {
    if (!supabase || !currentUser) return;
    const cached = appCache.get<AcademicClass[]>("visible_classes");
    if (cached) {
      setClasses(cached);
      setHasLoadedClasses(true);
    } else {
      const offlineSnap = await loadOfflineSnapshot<AcademicClass[]>(
        currentUser.id,
        "visible_classes"
      );
      if (offlineSnap) {
        setClasses(offlineSnap.data);
        setHasLoadedClasses(true);
        setIsLoadingClasses(false);
      } else {
        setIsLoadingClasses(true);
      }
    }
    setClassesError(null);
    if (!isOnline) {
      setIsLoadingClasses(false);
      setHasLoadedClasses(true);
      return;
    }
    try {
      const hasSession = await ensureFreshSupabaseSession(supabase);
      if (!hasSession) {
        return;
      }

      let data = await listVisibleClasses(supabase);
      if (data.length === 0) {
        const verification = await verifyActiveSessionOnEmptyRead(supabase);
        if (verification === "retry") {
          data = await listVisibleClasses(supabase, true);
          if (data.length === 0) {
            const secondCheck = await verifyActiveSessionOnEmptyRead(supabase);
            if (secondCheck !== "confirmed_empty") {
              return;
            }
          }
        } else if (verification === "invalid") {
          return;
        }
      }

      setClasses(data);
      appCache.set("visible_classes", data, 60_000, ["classes"]);
      void saveOfflineSnapshot(currentUser.id, "visible_classes", data);
      void prefetchInstructorClassesOffline(supabase, currentUser.id, data);
    } catch (err) {
      if (!cached) {
        const offlineSnap = await loadOfflineSnapshot<AcademicClass[]>(
          currentUser.id,
          "visible_classes"
        );
        if (offlineSnap) {
          setClasses(offlineSnap.data);
        } else {
          setClassesError(
            err instanceof Error ? err.message : "Unable to load your classes."
          );
        }
      }
    } finally {
      setIsLoadingClasses(false);
      setHasLoadedClasses(true);
    }
  }, [
    supabase,
    currentUser,
    isOnline,
    setClasses,
    setHasLoadedClasses,
    setIsLoadingClasses,
    setClassesError,
  ]);

  useEffect(() => {
    if (activeView !== "instructor") return;
    queueMicrotask(() => {
      void loadClasses();
    });
  }, [activeView, loadClasses]);

  useEffect(() => {
    if (activeView !== "instructor") return;
    const onSyncComplete = () => {
      void loadClasses();
    };
    window.addEventListener("koalify:sync-complete", onSyncComplete);
    return () => window.removeEventListener("koalify:sync-complete", onSyncComplete);
  }, [activeView, loadClasses]);

  // Session guard and role enforcement on navigation
  useEffect(() => {
    if (isLoading) return;

    if (!isAuthenticated) {
      const returnUrl = encodeURIComponent(pathname || "/");
      router.replace(`/login?redirectTo=${returnUrl}`);
      return;
    }

    if (!isAuthorizedForRoute(activeView, pathname || "/")) {
      router.replace(getRoleDefaultRoute(activeView));
      return;
    }

    // Persist last active path (including query params) for seamless reload / revisit.
    // Never save a bare static workspace URL that has no classId query parameter.
    if (pathname && pathname !== "/") {
      const normalized = pathname.replace(/\/+$/, "");
      if (normalized !== "/instructor/classes/workspace" || searchString.includes("classId=")) {
        const fullPath = searchString ? `${pathname}?${searchString}` : pathname;
        setLastActivePath(activeView, fullPath);
      }
    }
  }, [isLoading, isAuthenticated, activeView, pathname, searchString, router]);

  // Derive active class when in a workspace route
  const storedWorkspaceClassId =
    typeof window !== "undefined" &&
    (pathname || "").startsWith("/instructor/classes/workspace")
      ? (() => {
          try {
            return sessionStorage.getItem(ACTIVE_WORKSPACE_CLASS_STORAGE_KEY);
          } catch {
            return null;
          }
        })()
      : null;

  const effectiveClassId = parsedPath.classId || storedWorkspaceClassId;

  const resolvedClass =
    (parsedPath.isWorkspace || Boolean(storedWorkspaceClassId)) && effectiveClassId
      ? classes.find((c) => c.id === effectiveClassId) || fallbackSelectedClass
      : fallbackSelectedClass;

  const isWorkspaceOpen =
    activeView === "instructor" &&
    (parsedPath.isWorkspace || resolvedClass !== null);

  const activeWorkspaceTab: WorkspaceTab =
    parsedPath.workspaceTab || fallbackWorkspaceTab;

  const currentTabId = isWorkspaceOpen
    ? activeWorkspaceTab
    : activeView === "instructor"
    ? parsedPath.tab === "schedule"
      ? "calendar"
      : ((parsedPath.tab as InstructorViewTab) || fallbackInstructorTab)
    : activeView === "admin"
    ? ((parsedPath.tab as AdminTab) || fallbackAdminTab)
    : ((parsedPath.tab as StudentTab) || fallbackStudentTab);

  const openClass = (cls: AcademicClass, options: OpenClassOptions = {}) => {
    setFallbackSelectedClass(cls);
    setFallbackWorkspaceTab(options.tab ?? "roster");
    setAutoLaunchRollCall(Boolean(options.rollCall));
    setAutoLaunchGradingToday(Boolean(options.gradingToday));

    try {
      sessionStorage.setItem(ACTIVE_WORKSPACE_CLASS_STORAGE_KEY, cls.id);
    } catch {
      // Ignore storage unavailability
    }

    const targetTab = options.tab ?? "roster";
    router.push(
      getClassWorkspaceHref(cls.id, targetTab, {
        rollCall: options.rollCall,
        gradingToday: options.gradingToday,
      })
    );
  };

  const closeClass = () => {
    setFallbackSelectedClass(null);
    setFallbackWorkspaceTab("roster");
    setAutoLaunchRollCall(false);
    setAutoLaunchGradingToday(false);
    try {
      sessionStorage.removeItem(ACTIVE_WORKSPACE_CLASS_STORAGE_KEY);
    } catch {
      // Ignore storage unavailability
    }
    router.push("/instructor/classes");
  };

  const handleCreateClass = async (input: CreateClassInput): Promise<void> => {
    if (!isOnline) {
      showOnlineOnlyAlert("Creating a class");
      throw new Error("Internet connection required to create a class.");
    }
    if (!supabase || !currentUser) {
      throw new Error("You must be signed in to create a class.");
    }
    if (currentUser.isSuspended) {
      throw new Error(
        "Restricted Account: Suspended faculty accounts cannot create new classes."
      );
    }
    const created = await apiCreateClass(supabase, currentUser.id, input);
    setClasses((prev) => [created, ...prev]);
    openClass(created);
  };

  const handleDeleteClass = async (classId: string): Promise<void> => {
    if (!isOnline) {
      showOnlineOnlyAlert("Deleting a class");
      throw new Error("Internet connection required to delete a class.");
    }
    if (!supabase || !currentUser) {
      throw new Error("You must be signed in to delete a class.");
    }
    if (currentUser.isSuspended) {
      throw new Error(
        "Restricted Account: Suspended faculty accounts cannot delete classes."
      );
    }
    await apiDeleteClass(supabase, classId, currentUser.id);
    setClasses((prev) => prev.filter((c) => c.id !== classId));
    if (resolvedClass?.id === classId) {
      closeClass();
    }
  };

  const handleTabChange = (tabId: string) => {
    if (isWorkspaceOpen && resolvedClass) {
      const targetTab = tabId as WorkspaceTab;
      const dest = getClassWorkspaceHref(resolvedClass.id, targetTab);
      setFallbackWorkspaceTab(targetTab);
      const currentFull = searchString ? `${pathname}?${searchString}` : pathname;
      if (currentFull === dest) return;
      router.replace(dest);
      return;
    }

    if (activeView === "instructor") {
      const dest = tabId === "calendar" ? "/instructor/schedule" : `/instructor/${tabId}`;
      if (pathname === dest) return;
      setFallbackInstructorTab(tabId as InstructorViewTab);
      router.push(dest);
    } else if (activeView === "admin") {
      const dest = `/admin/${tabId}`;
      if (pathname === dest) return;
      setFallbackAdminTab(tabId as AdminTab);
      router.push(dest);
    } else if (activeView === "student") {
      const dest = `/student/${tabId}`;
      if (pathname === dest) return;
      setFallbackStudentTab(tabId as StudentTab);
      router.push(dest);
    }
  };

  // Build workspace navigation tabs with explicit links
  const workspaceNavItems: SidebarNavItem[] | undefined = isWorkspaceOpen
    ? WORKSPACE_TABS.map((t) => ({
        id: t.id,
        label: t.label,
        icon: t.icon,
        href: resolvedClass
          ? getClassWorkspaceHref(resolvedClass.id, t.id)
          : undefined,
      }))
    : undefined;

  const workspaceHeader = isWorkspaceOpen && resolvedClass ? (
    <div className="space-y-3">
      <Link
        href="/instructor/classes"
        onClick={(e) => {
          e.preventDefault();
          closeClass();
        }}
        className="flex items-center gap-1.5 text-xs font-semibold text-zinc-500 hover:text-[#7C1D26] transition cursor-pointer whitespace-nowrap"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>All Classes</span>
      </Link>
      <div className="min-w-0">
        <span className="inline-block text-[11px] font-mono font-bold text-[#7C1D26] bg-[#7C1D26]/5 px-2 py-0.5 rounded border border-[#7C1D26]/20 whitespace-nowrap">
          {resolvedClass.courseCode} • {resolvedClass.section}
        </span>
        <p className="text-sm font-bold text-zinc-950 mt-1.5 truncate">
          {resolvedClass.courseTitle}
        </p>
      </div>
    </div>
  ) : undefined;

  const transitionKey = isWorkspaceOpen
    ? `${activeView}-${resolvedClass?.id}-${currentTabId}`
    : `${activeView}-${currentTabId}`;

  const contextValue: PortalContextValue = {
    classes,
    isLoadingClasses,
    hasLoadedClasses,
    classesError,
    loadClasses,
    createClass: handleCreateClass,
    deleteClass: handleDeleteClass,
    selectedClass: resolvedClass,
    activeWorkspaceTab,
    openClass,
    closeClass,
  };

  return (
    <PortalContext.Provider value={contextValue}>
      <div className="min-h-screen flex flex-col md:flex-row bg-[#EAEAEF]">
        <Sidebar
          items={workspaceNavItems}
          header={workspaceHeader}
          activeTabId={currentTabId}
          onTabChange={handleTabChange}
        />

        <div className="flex-1 flex flex-col min-h-screen min-w-0 bg-white">
          {currentUser?.isSuspended && (
            <SuspensionNoticeBanner
              userRole={currentUser.activeView}
              userName={`${currentUser.firstName} ${currentUser.lastName}`.trim()}
            />
          )}

          {isAuthenticated && !isLoading && (!isOnline || conflictCount > 0 || pendingCount > 0 || errorCount > 0) && (
            <div
              role={isOnline && conflictCount > 0 ? "alert" : "status"}
              className={`border-b px-4 md:px-8 py-2 ${
                !isOnline
                  ? "bg-amber-50/85 border-amber-200/80 text-amber-950"
                  : conflictCount > 0
                  ? "bg-rose-50/90 border-rose-200/80 text-[#7C1D26]"
                  : "bg-zinc-50 border-zinc-200/80 text-zinc-900"
              }`}
            >
              <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-7 h-7 rounded-xl border flex items-center justify-center shrink-0 ${
                      !isOnline
                        ? "bg-amber-100/80 border-amber-200 text-amber-700"
                        : "bg-[#7C1D26]/10 border-[#7C1D26]/20 text-[#7C1D26]"
                    }`}
                  >
                    {!isOnline ? (
                      <WifiOff className="w-3.5 h-3.5" />
                    ) : conflictCount > 0 ? (
                      <AlertTriangle className="w-3.5 h-3.5" />
                    ) : (
                      <CloudUpload
                        className={`w-3.5 h-3.5 ${isSyncing ? "animate-pulse" : ""}`}
                      />
                    )}
                  </div>
                  <p className="text-xs font-semibold truncate">
                    {!isOnline
                      ? `Offline Mode · ${
                          pendingCount + conflictCount + errorCount > 0
                            ? `${pendingCount + conflictCount + errorCount} saved locally`
                            : "Changes save locally"
                        }`
                      : conflictCount > 0
                      ? `${conflictCount} sync conflict${
                          conflictCount === 1 ? "" : "s"
                        } need review`
                      : isSyncing
                      ? "Syncing offline changes…"
                      : `${pendingCount + errorCount} local change${
                          pendingCount + errorCount === 1 ? "" : "s"
                        } ready to sync`}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {isOnline && conflictCount === 0 && (pendingCount > 0 || errorCount > 0) && (
                    <button
                      type="button"
                      disabled={isSyncing}
                      onClick={() => void syncNow()}
                      className="px-2.5 py-1 rounded-lg bg-[#7C1D26] hover:bg-[#5E141B] disabled:opacity-50 text-white text-[11px] font-bold transition cursor-pointer whitespace-nowrap"
                    >
                      {isSyncing ? "Syncing…" : "Sync Now"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={openSyncModal}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                      isOnline && conflictCount > 0
                        ? "bg-[#7C1D26] hover:bg-[#5E141B] text-white font-bold"
                        : "bg-white border border-zinc-200/90 hover:bg-zinc-100 text-zinc-700"
                    }`}
                  >
                    {isOnline && conflictCount > 0 ? "Resolve" : "Sync Center"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {isAuthenticated && !isLoading && isOnline && remoteUpdateNotice && (
            <div
              role="status"
              aria-live="polite"
              className="border-b border-zinc-200/80 bg-zinc-50 px-4 md:px-8 py-2"
            >
              <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-white border border-zinc-200 text-[#7C1D26] flex items-center justify-center shrink-0">
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${
                        isRefreshingRemote ? "animate-spin" : ""
                      }`}
                    />
                  </div>
                  <p className="text-xs font-medium text-zinc-800 truncate">
                    {formatRemoteSyncBannerText(remoteUpdateNotice)}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={isRefreshingRemote}
                    onClick={() => void applyRemoteRefresh()}
                    className="px-2.5 py-1 rounded-lg bg-[#7C1D26] hover:bg-[#5E141B] disabled:opacity-50 text-white text-[11px] font-semibold transition cursor-pointer whitespace-nowrap"
                  >
                    {isRefreshingRemote ? "Refreshing…" : "Refresh"}
                  </button>
                  <button
                    type="button"
                    onClick={dismissRemoteUpdate}
                    aria-label="Dismiss update notification"
                    className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-200/60 transition cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          <main className="flex-1 w-full max-w-7xl mx-auto px-4 md:px-8 py-6 md:py-8">
            {isLoading ? (
              <div className="min-h-[400px] w-full flex flex-col items-center justify-center gap-4 bg-transparent">
                <BrandLogo variant="light" size="md" priority />
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-500">
                  <span className="w-3.5 h-3.5 rounded-full border-2 border-zinc-300 border-t-[#7C1D26] animate-spin" />
                  Restoring your session…
                </div>
              </div>
            ) : null}

            <div className={isLoading || !isAuthenticated ? "hidden" : undefined}>
              <StaggeredView transitionKey={transitionKey} blockCount={5}>
                {children ? (
                  children
                ) : isWorkspaceOpen && resolvedClass ? (
                  <ClassWorkspace
                    academicClass={resolvedClass}
                    activeTab={currentTabId as WorkspaceTab}
                    autoLaunchRollCall={autoLaunchRollCall}
                    autoLaunchGradingToday={autoLaunchGradingToday}
                    onDeleteClass={handleDeleteClass}
                  />
                ) : (
                  <>
                    {activeView === "instructor" && (
                      <InstructorHub
                        activeTab={currentTabId as InstructorViewTab}
                        classes={classes}
                        isLoading={isLoadingClasses}
                        errorMessage={classesError}
                        onCreateClass={handleCreateClass}
                        onDeleteClass={handleDeleteClass}
                        onOpenClass={openClass}
                      />
                    )}
                    {activeView === "admin" && (
                      <AdminHub activeTab={currentTabId as AdminTab} />
                    )}
                    {activeView === "student" && (
                      <StudentHub activeTab={currentTabId as StudentTab} />
                    )}
                  </>
                )}
              </StaggeredView>
            </div>
          </main>

          <Footer />
        </div>

        {currentUser?.mustResetPassword && (
          <FirstTimePasswordModal isOpen={true} />
        )}
      </div>
    </PortalContext.Provider>
  );
}

export default PortalShell;
