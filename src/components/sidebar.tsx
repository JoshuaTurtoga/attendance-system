"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useAuth } from "@/features/auth/auth-context";
import { useOffline } from "@/features/offline/offline-context";
import { ClientPortal } from "@/components/client-portal";
import {
  BookOpen,
  User,
  Calendar,
  Clock,
  LayoutGrid,
  Sparkles,
  Users,
  Settings,
  KeyRound,
  Menu,
  X,
  LogOut,
  Wifi,
  WifiOff,
  AlertTriangle,
  ChevronRight,
  RefreshCw,
} from "lucide-react";
import {
  getSidebarAriaAttributes,
  findActiveTabIndex,
} from "@/lib/sidebar/sidebar-engine";
import { DepartmentLabel } from "@/components/department-label";
import { BrandLogo } from "@/components/brand-logo";

export interface SidebarNavItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  href?: string;
  badge?: string | number;
  onClick?: () => void;
}

export interface CurvedSidebarProps {
  items?: SidebarNavItem[];
  activeId?: string;
  activeTabId?: string;
  defaultActiveIndex?: number;
  onSelect?: (item: SidebarNavItem, index: number) => void;
  onTabChange?: (tabId: string) => void;
  header?: React.ReactNode;
  footer?: React.ReactNode;
  sidebarBg?: string;
  panelColor?: string;
  itemHeight?: number;
  sidebarPadRight?: number;
  className?: string;
}

/**
 * Curved Inverted Tab Sidebar Navigation System
 *
 * Replaces the top navigation bar with a full-height sidebar whose active item
 * becomes a tab cut into the sidebar's right edge. The adjacent white content
 * panel appears to bulge out and meet the active item via two 14px concave
 * inverted corners drawn by radial-gradients on the single animated `.tab` element.
 */
export function Sidebar({
  items: propItems,
  activeId,
  activeTabId,
  defaultActiveIndex = 0,
  onSelect,
  onTabChange,
  header,
  footer,
  sidebarBg = "#EAEAEF",
  panelColor = "#FFFFFF",
  itemHeight = 48,
  sidebarPadRight = 16,
  className = "",
}: CurvedSidebarProps) {
  const {
    currentUser,
    activeView,
    signOut,
  } = useAuth();
  const {
    isOnline,
    isSyncing,
    pendingCount,
    conflictCount,
    errorCount,
    openSyncModal,
    syncNow,
  } = useOffline();

  const [internalIndex, setInternalIndex] = useState(defaultActiveIndex);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [showSignOutWarning, setShowSignOutWarning] = useState(false);

  const unsyncedCount = pendingCount + conflictCount + errorCount;

  const handleSignOutRequest = () => {
    setMobileDrawerOpen(false);
    if (unsyncedCount > 0) {
      setShowSignOutWarning(true);
      return;
    }
    void signOut();
  };

  const renderModePill = (compact = false) => {
    const hasConflicts = conflictCount > 0;

    const statusIcon = hasConflicts ? (
      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
    ) : !isOnline ? (
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
    ) : isSyncing ? (
      <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />
    ) : (
      <Wifi className="w-3.5 h-3.5 shrink-0" />
    );

    if (compact) {
      const compactColors = hasConflicts
        ? "bg-rose-50/90 text-[#7C1D26] border-rose-200 hover:bg-rose-100/80"
        : !isOnline
        ? "bg-amber-50/80 text-amber-800 border-amber-200/90 hover:bg-amber-100/70"
        : isSyncing
        ? "bg-sky-50/80 text-sky-800 border-sky-200 hover:bg-sky-100/70"
        : unsyncedCount > 0
        ? "bg-rose-50/60 text-[#7C1D26] border-[#7C1D26]/25 hover:bg-rose-50"
        : "bg-white text-zinc-700 border-zinc-200/90 hover:bg-zinc-50";

      const compactLabel = !isOnline
        ? "Offline"
        : hasConflicts
        ? `${conflictCount} Conflict${conflictCount === 1 ? "" : "s"}`
        : isSyncing
        ? "Syncing…"
        : "Online";

      return (
        <button
          type="button"
          onClick={() => {
            setMobileDrawerOpen(false);
            openSyncModal();
          }}
          title="Open Sync Center"
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border shadow-xs text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${compactColors}`}
        >
          {hasConflicts ? (
            <AlertTriangle className="w-3 h-3 text-[#7C1D26] shrink-0" />
          ) : !isOnline ? (
            <WifiOff className="w-3 h-3 text-amber-600 shrink-0" />
          ) : isSyncing ? (
            <RefreshCw className="w-3 h-3 text-sky-600 animate-spin shrink-0" />
          ) : unsyncedCount > 0 ? (
            <span className="w-2 h-2 rounded-full bg-[#7C1D26] shrink-0" />
          ) : (
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
          )}
          <span className="truncate">{compactLabel}</span>
          {unsyncedCount > 0 && !hasConflicts && (
            <span className="px-1.5 py-0.2 rounded-full bg-[#7C1D26]/10 text-[#7C1D26] text-[10px] font-mono font-bold shrink-0">
              {unsyncedCount}
            </span>
          )}
        </button>
      );
    }

    const cardIconTone = hasConflicts
      ? "bg-[#7C1D26]/10 border-[#7C1D26]/20 text-[#7C1D26]"
      : !isOnline
      ? "bg-amber-50 border-amber-200/80 text-amber-700"
      : isSyncing
      ? "bg-sky-50 border-sky-200 text-sky-700"
      : unsyncedCount > 0
      ? "bg-[#7C1D26]/10 border-[#7C1D26]/20 text-[#7C1D26]"
      : "bg-emerald-50 border-emerald-200/80 text-emerald-700";

    const cardTitle = hasConflicts
      ? "Sync Conflicts"
      : !isOnline
      ? "Offline Mode"
      : isSyncing
      ? "Syncing…"
      : "Online Mode";

    const cardSubtitle = hasConflicts
      ? `${conflictCount} need review`
      : unsyncedCount > 0
      ? `${unsyncedCount} pending sync`
      : !isOnline
      ? "Saving locally"
      : "Cloud connected";

    return (
      <button
        type="button"
        onClick={() => {
          setMobileDrawerOpen(false);
          openSyncModal();
        }}
        title="Open Sync Center"
        className="w-full flex items-center justify-between gap-2.5 p-2 rounded-2xl bg-white border border-zinc-200/80 shadow-xs hover:border-[#7C1D26]/30 transition text-left cursor-pointer"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${cardIconTone}`}
          >
            {statusIcon}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-zinc-900 truncate">
              {cardTitle}
            </p>
            <p className="text-[10px] text-zinc-500 truncate">{cardSubtitle}</p>
          </div>
        </div>

        {unsyncedCount > 0 ? (
          <span
            className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold shrink-0 ${
              hasConflicts
                ? "bg-[#7C1D26] text-white"
                : "bg-[#7C1D26]/10 text-[#7C1D26]"
            }`}
          >
            {unsyncedCount}
          </span>
        ) : (
          <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
        )}
      </button>
    );
  };

  // Default dynamic tabs corresponding to the active role
  const defaultItemsForRole: SidebarNavItem[] = React.useMemo(() => {
    switch (activeView) {
      case "instructor":
        return [
          {
            id: "today",
            label: "Today's Hub",
            icon: <Calendar className="w-4 h-4" />,
            href: "/instructor/today",
          },
          {
            id: "calendar",
            label: "Weekly Schedule",
            icon: <Clock className="w-4 h-4" />,
            href: "/instructor/schedule",
          },
          {
            id: "classes",
            label: "All Classes",
            icon: <LayoutGrid className="w-4 h-4" />,
            href: "/instructor/classes",
          },
        ];
      case "admin":
        return [
          {
            id: "overview",
            label: "System Oversight",
            icon: <Sparkles className="w-4 h-4" />,
            href: "/admin/overview",
          },
          {
            id: "users",
            label: "User Directory",
            icon: <Users className="w-4 h-4" />,
            href: "/admin/users",
          },
          {
            id: "classes",
            label: "Class Oversight",
            icon: <BookOpen className="w-4 h-4" />,
            href: "/admin/classes",
          },
          {
            id: "policies",
            label: "Policy & Terms",
            icon: <Settings className="w-4 h-4" />,
            href: "/admin/policies",
          },
        ];
      case "student":
        return [
          {
            id: "today",
            label: "Today's Hub",
            icon: <Clock className="w-4 h-4" />,
            href: "/student/today",
          },
          {
            id: "classes",
            label: "My Enrolled Classes",
            icon: <BookOpen className="w-4 h-4" />,
            href: "/student/classes",
          },
          {
            id: "timetable",
            label: "Weekly Timetable",
            icon: <Calendar className="w-4 h-4" />,
            href: "/student/timetable",
          },
          {
            id: "requests",
            label: "Requests & Excuses",
            icon: <KeyRound className="w-4 h-4" />,
            href: "/student/requests",
          },
        ];
      default:
        return [];
    }
  }, [activeView]);

  const navItems = propItems ?? defaultItemsForRole;

  // Resolve active index with safe bounds clamping
  const currentActiveId = activeId ?? activeTabId;
  const activeIndex = findActiveTabIndex(
    navItems,
    currentActiveId,
    internalIndex
  );

  const handleItemClick = (item: SidebarNavItem, index: number) => {
    setInternalIndex(index);
    if (item.onClick) {
      item.onClick();
    }
    if (onSelect) {
      onSelect(item, index);
    }
    if (onTabChange) {
      onTabChange(item.id);
    }
    setMobileDrawerOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col justify-between h-full min-h-screen py-6 pl-5">
      <div className="flex flex-col">
        {/* Header / Brand & POV Switcher */}
        {header ? (
          <div className="mb-6 pr-4">{header}</div>
        ) : (
          <div className="mb-6 pr-4">
            <BrandLogo
              variant="light"
              size="md"
              href="/"
            />
          </div>
        )}

        {/* Section Title */}
        <div className="mb-2 pr-4 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
          Navigation
        </div>

        {/* Nav List containing ONE sliding .tab element and items */}
        <nav
          className="nav-list"
          role="navigation"
          aria-label="Sidebar navigation"
        >
          {/* ONE absolutely positioned sliding tab element with concave pseudo-corners */}
          <div
            className="tab"
            aria-hidden="true"
            data-testid="curved-tab-indicator"
          />

          <ul className="list-none m-0 p-0" role="list">
            {navItems.map((item, index) => {
              const isActive = index === activeIndex;
              const ariaAttrs = getSidebarAriaAttributes(isActive);

              const content = (
                <div className="flex flex-row items-center w-full min-w-0">
                  {item.icon && (
                    <span
                      className={`mr-3 shrink-0 flex items-center justify-center transition-colors ${
                        isActive
                          ? "text-[#7C1D26]"
                          : "text-zinc-500 group-hover:text-zinc-800"
                      }`}
                    >
                      {item.icon}
                    </span>
                  )}
                  <span className="truncate flex-1 tracking-tight text-sm">
                    {item.label}
                  </span>
                  {item.badge !== undefined && (
                    <span
                      className={`ml-2 px-1.5 py-0.5 rounded-full text-[10px] font-semibold transition-colors ${
                        isActive
                          ? "bg-[#7C1D26]/10 text-[#7C1D26]"
                          : "bg-zinc-200/80 text-zinc-600"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </div>
              );

              return (
                <li key={item.id || index} className="p-0 m-0 h-[48px]">
                  {item.href ? (
                    <Link
                      href={item.href}
                      className="nav-item group flex flex-row items-center w-full h-[48px] px-5 text-left select-none"
                      {...ariaAttrs}
                      onClick={(e) => {
                        if (onTabChange) {
                          e.preventDefault();
                        }
                        handleItemClick(item, index);
                      }}
                    >
                      {content}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      className="nav-item group flex flex-row items-center w-full h-[48px] px-5 text-left cursor-pointer select-none"
                      {...ariaAttrs}
                      onClick={() => handleItemClick(item, index)}
                    >
                      {content}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>
      </div>

      {/* Footer / User Profile Card */}
      {footer ? (
        <div className="mt-auto pt-4 pr-4">{footer}</div>
      ) : (
        <div className="mt-auto pt-6 pr-4 border-t border-zinc-200/70">
          <div className="flex flex-col gap-2">
            {renderModePill(false)}

            <div className="w-full flex items-center gap-2.5 p-2 rounded-2xl bg-white border border-zinc-200/80 shadow-xs text-left">
              <div className="w-8 h-8 rounded-full bg-[#7C1D26]/10 border border-[#7C1D26]/20 flex items-center justify-center text-[#7C1D26] font-bold text-xs shrink-0">
                <User className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-zinc-900 truncate">
                  {currentUser
                    ? `${currentUser.firstName} ${currentUser.lastName}`
                    : "Signed in"}
                </p>
                <p className="text-[10px] text-zinc-500 truncate">
                  {currentUser?.department ? (
                    <DepartmentLabel department={currentUser.department} />
                  ) : (
                    currentUser?.studentNumber || ""
                  )}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSignOutRequest}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl text-[11px] font-semibold text-[#7C1D26] bg-rose-50 hover:bg-rose-100 transition cursor-pointer border border-[#7C1D26]/20 whitespace-nowrap"
            >
              <LogOut className="w-3 h-3" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Mobile Header Bar (< md) */}
      <div className="md:hidden sticky top-0 z-40 flex items-center justify-between gap-2 px-4 py-3 bg-[#F4F4F6] border-b border-zinc-200">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(!mobileDrawerOpen)}
            className="p-2 rounded-xl bg-white border border-zinc-200 text-zinc-700 shadow-xs cursor-pointer shrink-0"
            aria-label="Toggle navigation menu"
          >
            {mobileDrawerOpen ? (
              <X className="w-5 h-5" />
            ) : (
              <Menu className="w-5 h-5" />
            )}
          </button>

          <BrandLogo
            variant="light"
            size="md"
            href="/"
          />
        </div>

        <div className="shrink-0">{renderModePill(true)}</div>
      </div>

      {/* Mobile Drawer Overlay */}
      {mobileDrawerOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-zinc-950/40 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <aside
            className={`curved-sidebar relative w-72 h-full select-none shadow-2xl overflow-y-auto ${className}`}
            style={
              {
                "--sidebar-bg": sidebarBg,
                "--panel-color": panelColor,
                "--item-height": `${itemHeight}px`,
                "--sidebar-pad-right": `${sidebarPadRight}px`,
                "--i": activeIndex,
              } as React.CSSProperties
            }
            aria-label="Mobile Navigation"
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Desktop Persistent Sidebar (md+) */}
      <aside
        className={`curved-sidebar hidden md:flex flex-col w-64 lg:w-72 shrink-0 select-none sticky top-0 h-screen overflow-y-auto ${className}`}
        style={
          {
            "--sidebar-bg": sidebarBg,
            "--panel-color": panelColor,
            "--item-height": `${itemHeight}px`,
            "--sidebar-pad-right": `${sidebarPadRight}px`,
            "--i": activeIndex,
          } as React.CSSProperties
        }
        aria-label="Main Navigation"
      >
        {sidebarContent}
      </aside>

      {showSignOutWarning && (
        <ClientPortal>
          <div
            role="alertdialog"
            aria-modal="true"
            className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-sm animate-in fade-in duration-150"
            onClick={() => setShowSignOutWarning(false)}
          >
            <div
              className="w-full max-w-md bg-white rounded-3xl border border-zinc-200/80 shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-6 flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-amber-50 border border-amber-200/80 text-amber-700 flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-zinc-950 tracking-tight">
                      Unsynced Offline Changes ({unsyncedCount})
                    </h3>
                    <p className="text-xs text-zinc-500 mt-1 leading-relaxed">
                      You have {unsyncedCount} local change{unsyncedCount === 1 ? "" : "s"} saved under this account that have not synced to the server yet. If you sign out now, they will stay safely queued on this device until you sign back in with this exact account.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSignOutWarning(false)}
                  aria-label="Close sign out confirmation"
                  className="p-1.5 rounded-xl hover:bg-zinc-100 text-zinc-400 hover:text-zinc-700 transition cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="px-6 py-4 bg-zinc-50/70 border-t border-zinc-100 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowSignOutWarning(false)}
                  className="px-4 py-2 rounded-xl border border-zinc-200 bg-white text-xs font-semibold text-zinc-700 hover:bg-zinc-50 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowSignOutWarning(false);
                    void signOut();
                  }}
                  className="px-4 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-[#7C1D26] transition cursor-pointer"
                >
                  Sign Out (Keep Saved)
                </button>
                {isOnline && (
                  <button
                    type="button"
                    onClick={() => {
                      void (async () => {
                        const summary = await syncNow();
                        setShowSignOutWarning(false);
                        if (summary.remainingCount === 0) {
                          void signOut();
                        } else {
                          openSyncModal();
                        }
                      })();
                    }}
                    className="px-4 py-2 rounded-xl bg-[#7C1D26] hover:bg-[#5E141B] text-white text-xs font-bold shadow-xs shadow-[#7C1D26]/20 transition cursor-pointer"
                  >
                    Sync &amp; Sign Out
                  </button>
                )}
              </div>
            </div>
          </div>
        </ClientPortal>
      )}
    </>
  );
}

export default Sidebar;
