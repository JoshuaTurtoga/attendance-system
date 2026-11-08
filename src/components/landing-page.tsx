"use client";

import React, { useState, useEffect, useRef, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  GraduationCap,
  ArrowRight,
  CalendarCheck,
  TrendingUp,
  ShieldCheck,
  Users,
  Clock,
  Sparkles,
  BarChart3,
  Lock,
} from "lucide-react";

function subscribeToReducedMotion(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  const mql = window.matchMedia("(prefers-reduced-motion: reduce)");
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}

function getReducedMotionSnapshot() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getReducedMotionServerSnapshot() {
  return false;
}

const FEATURES = [
  {
    icon: CalendarCheck,
    title: "Rapid Roll-Call",
    body: "Single-key attendance capture with P / L / E / A statuses and an automated session engine.",
  },
  {
    icon: TrendingUp,
    title: "Categorized Gradebook",
    body: "Quizzes, performance tasks, and exams with strict blank-vs-zero score handling.",
  },
  {
    icon: BarChart3,
    title: "Real-Time Standing",
    body: "Live attendance rate, effective absences, and institutional marks for every student.",
  },
  {
    icon: ShieldCheck,
    title: "Academic Privacy Lock",
    body: "Administrators manage accounts and policies but can never mutate grades or attendance.",
  },
  {
    icon: Clock,
    title: "Configurable FDA Rules",
    body: "Per-class tardy-to-absent ratios and failure-due-to-absence thresholds.",
  },
  {
    icon: Users,
    title: "Smart Roster Sync",
    body: "Join requests matched to the master roster, with cross-module conflict detection.",
  },
];

const ROLES = [
  {
    name: "For Instructors",
    points: [
      "Own the roll-call and gradebook for assigned classes",
      "Launch rapid roll-call and grading in seconds",
    ],
  },
  {
    name: "For Students",
    points: [
      "Track attendance standing and assessment results",
      "Join classes with a code and file excuse slips",
    ],
  },
  {
    name: "For Administrators",
    points: [
      "Provision faculty accounts and manage departments",
      "Oversee classes with read-only academic visibility",
    ],
  },
];

export function LandingPage() {
  const isReducedMotion = useSyncExternalStore(
    subscribeToReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot
  );

  const [footerHeight, setFooterHeight] = useState<number>(500);
  const [isRevealed, setIsRevealed] = useState<boolean>(false);
  const [parallaxY, setParallaxY] = useState<number>(22);
  const footerRef = useRef<HTMLElement | null>(null);

  const effectiveIsRevealed = isReducedMotion || isRevealed;
  const effectiveParallaxY = isReducedMotion ? 0 : parallaxY;

  useEffect(() => {
    if (!footerRef.current) return;

    const measureHeight = () => {
      if (footerRef.current) {
        setFooterHeight(footerRef.current.offsetHeight);
      }
    };

    measureHeight();
    const observer = new ResizeObserver(measureHeight);
    observer.observe(footerRef.current);
    window.addEventListener("resize", measureHeight);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measureHeight);
    };
  }, []);

  useEffect(() => {
    if (isReducedMotion) {
      return;
    }

    let ticking = false;

    const handleScroll = () => {
      const scrollBottom =
        document.documentElement.scrollHeight -
        (window.scrollY + window.innerHeight);

      if (scrollBottom <= footerHeight) {
        setIsRevealed(true);
        const progress = 1 - Math.max(0, scrollBottom / (footerHeight || 1));
        setParallaxY(Math.round((1 - progress) * 22));
      } else {
        setIsRevealed(false);
        setParallaxY(22);
      }
      ticking = false;
    };

    const onScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(handleScroll);
        ticking = true;
      }
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    const initialRaf = window.requestAnimationFrame(handleScroll);

    return () => {
      window.cancelAnimationFrame(initialRaf);
      window.removeEventListener("scroll", onScroll);
    };
  }, [footerHeight, isReducedMotion]);

  return (
    <div className="relative min-h-screen w-full bg-[#3B0A0E] selection:bg-[#7C1D26] selection:text-white">
      {/* ========================================================
          CURTAIN MAIN: Lifts upward on scroll to reveal footer
          ======================================================== */}
      <main
        className="relative z-10 w-full bg-[#FAFAFA] flex flex-col rounded-b-[28px] md:rounded-b-[44px] shadow-[0_28px_65px_-15px_rgba(0,0,0,0.5)] transition-[margin] duration-150 ease-out"
        style={{
          marginBottom: isReducedMotion ? 0 : `${footerHeight}px`,
        }}
      >
        {/* Public Top Bar */}
        <header className="sticky top-0 z-40 w-full bg-white/85 backdrop-blur-md border-b border-zinc-200/80">
          <div className="w-full max-w-6xl mx-auto px-4 md:px-8 h-16 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#7C1D26] text-white flex items-center justify-center shadow-sm shrink-0">
                <GraduationCap className="w-5 h-5 stroke-[2.2]" />
              </div>
              <div className="min-w-0">
                <span className="font-bold text-zinc-950 tracking-tight text-base truncate block leading-none">
                  AcademiaTrack
                </span>
                <span className="hidden sm:block text-[11px] text-zinc-500 truncate">
                  Digital Class Record & Attendance
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Link
                href="/login"
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-zinc-700 hover:bg-zinc-100 transition whitespace-nowrap cursor-pointer"
              >
                Sign In
              </Link>
              <Link
                href="/register"
                className="px-3.5 py-2 rounded-xl bg-[#7C1D26] hover:bg-[#5E141B] text-white text-xs font-semibold shadow-sm transition whitespace-nowrap cursor-pointer"
              >
                Create Account
              </Link>
            </div>
          </div>
        </header>

        {/* Hero */}
        <section className="w-full max-w-6xl mx-auto px-4 md:px-8 pt-14 pb-16 md:pt-20 md:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-14 items-center">
            <div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#7C1D26]/5 border border-[#7C1D26]/15 text-[11px] font-bold uppercase tracking-wider text-[#7C1D26] whitespace-nowrap">
                <Sparkles className="w-3.5 h-3.5" />
                Multi-Role Academic Platform
              </span>
              <h1 className="text-3xl md:text-5xl font-black text-zinc-950 tracking-tight mt-5 leading-[1.1]">
                Digitize your class records and daily attendance.
              </h1>
              <p className="text-sm md:text-base text-zinc-600 mt-5 leading-relaxed max-w-xl">
                AcademiaTrack unifies roll-call, categorized grading, and
                real-time academic standing for instructors, students, and
                administrators — with strict academic data isolation built in.
              </p>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mt-8">
                <Link
                  href="/login"
                  className="flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-[#7C1D26] hover:bg-[#5E141B] text-white text-sm font-bold shadow-md shadow-[#7C1D26]/20 transition whitespace-nowrap cursor-pointer"
                >
                  Enter the Portal
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  href="/register"
                  className="flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-white border border-zinc-200 hover:border-[#7C1D26]/40 hover:bg-zinc-50 text-zinc-800 text-sm font-bold shadow-xs transition whitespace-nowrap cursor-pointer"
                >
                  Student Registration
                </Link>
              </div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 mt-8 text-xs text-zinc-500">
                <span className="flex items-center gap-1.5 whitespace-nowrap">
                  <Lock className="w-3.5 h-3.5 text-[#7C1D26]" />
                  Role-based access
                </span>
                <span className="flex items-center gap-1.5 whitespace-nowrap">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#7C1D26]" />
                  Academic data isolation
                </span>
                <span className="flex items-center gap-1.5 whitespace-nowrap">
                  <Clock className="w-3.5 h-3.5 text-[#7C1D26]" />
                  Real-time sync
                </span>
              </div>
            </div>

            {/* Quick Preview Card */}
            <div className="p-6 md:p-8 rounded-3xl bg-white border border-zinc-200/80 shadow-md space-y-6">
              <div className="flex items-center justify-between border-b border-zinc-100 pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-[#7C1D26]/10 text-[#7C1D26] flex items-center justify-center font-bold font-mono">
                    CS
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-zinc-950">
                      CS-301 • Algorithms
                    </h3>
                    <p className="text-xs text-zinc-500">Section 3A • MWF 9:00 - 10:30</p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 text-[10px] font-bold uppercase tracking-wider">
                  Active
                </span>
              </div>

              <div className="space-y-3 text-xs">
                <div className="flex justify-between items-center py-2 px-3 rounded-xl bg-zinc-50">
                  <span className="text-zinc-600 font-medium">Session Attendance</span>
                  <span className="font-bold text-zinc-900 font-mono">94.8% Present</span>
                </div>
                <div className="flex justify-between items-center py-2 px-3 rounded-xl bg-zinc-50">
                  <span className="text-zinc-600 font-medium">FDA Warning Threshold</span>
                  <span className="font-bold text-[#7C1D26] font-mono">3 Absences Max</span>
                </div>
                <div className="flex justify-between items-center py-2 px-3 rounded-xl bg-zinc-50">
                  <span className="text-zinc-600 font-medium">Categorized Gradebook</span>
                  <span className="font-bold text-zinc-900 font-mono">Quiz / PT / Exam</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Feature Highlights */}
        <section className="w-full bg-white border-y border-zinc-200/80 py-16 md:py-20">
          <div className="w-full max-w-6xl mx-auto px-4 md:px-8">
            <div className="max-w-2xl mb-12">
              <span className="text-xs font-bold uppercase tracking-widest text-[#7C1D26] block mb-2">
                Core Capabilities
              </span>
              <h2 className="text-2xl md:text-3xl font-black text-zinc-950 tracking-tight">
                Built specifically for university academic operations.
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {FEATURES.map((f) => {
                const Icon = f.icon;
                return (
                  <div
                    key={f.title}
                    className="p-6 rounded-3xl bg-zinc-50/70 border border-zinc-200/70 space-y-3 hover:border-zinc-300 transition"
                  >
                    <div className="w-9 h-9 rounded-xl bg-[#7C1D26]/10 text-[#7C1D26] flex items-center justify-center">
                      <Icon className="w-4 h-4" />
                    </div>
                    <h3 className="text-sm font-bold text-zinc-950">{f.title}</h3>
                    <p className="text-xs text-zinc-600 leading-relaxed">{f.body}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Roles */}
        <section className="w-full max-w-6xl mx-auto px-4 md:px-8 py-16 md:py-20">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {ROLES.map((r) => (
              <div
                key={r.name}
                className="p-6 rounded-3xl bg-white border border-zinc-200/80 shadow-xs space-y-4"
              >
                <h3 className="text-sm font-bold text-zinc-950">{r.name}</h3>
                <ul className="space-y-2">
                  {r.points.map((p) => (
                    <li key={p} className="flex items-start gap-2 text-xs text-zinc-600">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#7C1D26] shrink-0 mt-1.5" />
                      <span className="leading-relaxed">{p}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="mt-12 rounded-3xl bg-zinc-900 text-white p-8 md:p-10 flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-md">
            <div className="max-w-xl">
              <h2 className="text-xl md:text-2xl font-bold tracking-tight">
                Ready to start your academic term?
              </h2>
              <p className="text-sm text-zinc-400 mt-2 leading-relaxed">
                Sign in with your university account or register as a student to
                join your first class.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
              <Link
                href="/login"
                className="px-5 py-3 rounded-2xl bg-white text-zinc-900 text-sm font-bold hover:bg-zinc-100 transition whitespace-nowrap cursor-pointer text-center"
              >
                Sign In
              </Link>
              <Link
                href="/register"
                className="px-5 py-3 rounded-2xl bg-[#7C1D26] text-white text-sm font-bold hover:bg-[#5E141B] transition whitespace-nowrap cursor-pointer text-center"
              >
                Student Registration
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* ========================================================
          CURTAIN-REVEAL FOOTER: Waiting underneath the page curtain
          ======================================================== */}
      <footer
        ref={footerRef}
        aria-label="Institutional Academic Footer"
        className={`w-full bg-gradient-to-br from-[#7C1D26] via-[#5E141B] to-[#3B0A0E] text-white overflow-hidden shadow-inner ${
          isReducedMotion
            ? "relative z-10"
            : "fixed bottom-0 left-0 right-0 z-0"
        }`}
        style={{
          pointerEvents: effectiveIsRevealed ? "auto" : "none",
        }}
      >
        {/* Soft Background Accents */}
        <div
          className="absolute inset-0 pointer-events-none opacity-15"
          style={{
            backgroundImage:
              "radial-gradient(circle, rgba(255,255,255,0.4) 1px, transparent 1px)",
            backgroundSize: "22px 22px",
            maskImage:
              "linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.1) 100%)",
            WebkitMaskImage:
              "linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.1) 100%)",
          }}
        />
        <div className="absolute -top-32 -right-32 w-96 h-96 rounded-full pointer-events-none blur-3xl opacity-20 bg-white" />

        {/* Parallax Container */}
        <div
          className="relative z-10 w-full max-w-6xl mx-auto px-4 md:px-8 py-8 md:py-10 flex flex-col justify-between transition-transform duration-100 ease-out"
          style={{
            transform: `translateY(${effectiveParallaxY}px)`,
          }}
        >
          {/* Top Row: System Identity, Academic Portals, Features & Operational Status */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-8 mb-8">
            {/* Identity & Mission (5 Cols) */}
            <div className="lg:col-span-5 space-y-3.5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-white text-[#7C1D26] flex items-center justify-center shadow-sm shrink-0">
                  <GraduationCap className="w-5 h-5 stroke-[2.2]" />
                </div>
                <div>
                  <span className="font-bold text-white tracking-tight text-lg block leading-none">
                    AcademiaTrack
                  </span>
                  <span className="text-[10px] text-white/70 tracking-widest uppercase font-semibold">
                    Digital Class Record &amp; Attendance
                  </span>
                </div>
              </div>

              <p className="text-xs text-white/80 leading-relaxed max-w-sm">
                University Academic Suite engineered to eliminate manual roll-call
                discrepancies, automate institutional FDA compliance, and provide
                students and faculty complete real-time transparency.
              </p>

              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="px-2 py-0.5 rounded-md bg-white/10 text-white/90 text-[10px] font-medium border border-white/15">
                  Rapid Roll-Call (P/L/E/A)
                </span>
                <span className="px-2 py-0.5 rounded-md bg-white/10 text-white/90 text-[10px] font-medium border border-white/15">
                  Categorized Gradebook
                </span>
                <span className="px-2 py-0.5 rounded-md bg-white/10 text-white/90 text-[10px] font-medium border border-white/15">
                  FDA Clearance Engine
                </span>
              </div>
            </div>

            {/* Academic Portals (3 Cols) */}
            <div className="lg:col-span-3 space-y-3">
              <span className="text-[11px] font-bold uppercase tracking-wider text-white/90 block">
                Academic Portals
              </span>
              <ul className="space-y-2 text-xs text-white/75">
                <li>
                  <Link
                    href="/login"
                    className="hover:text-white hover:underline transition-colors flex items-center gap-1.5"
                  >
                    <span>Student &amp; Faculty Sign In</span>
                  </Link>
                </li>
                <li>
                  <Link
                    href="/register"
                    className="hover:text-white hover:underline transition-colors flex items-center gap-1.5"
                  >
                    <span>Student Registration</span>
                  </Link>
                </li>
                <li>
                  <Link
                    href="/student"
                    className="hover:text-white hover:underline transition-colors flex items-center gap-1.5"
                  >
                    <span>Student Portal &amp; Clearance</span>
                  </Link>
                </li>
                <li>
                  <Link
                    href="/instructor"
                    className="hover:text-white hover:underline transition-colors flex items-center gap-1.5"
                  >
                    <span>Instructor Hub &amp; Roll-Call</span>
                  </Link>
                </li>
                <li>
                  <Link
                    href="/admin"
                    className="hover:text-white hover:underline transition-colors flex items-center gap-1.5"
                  >
                    <span>Admin Policies &amp; Users</span>
                  </Link>
                </li>
              </ul>
            </div>

            {/* Core Attendance Capabilities (4 Cols) */}
            <div className="lg:col-span-4 space-y-3">
              <span className="text-[11px] font-bold uppercase tracking-wider text-white/90 block">
                Operational Status
              </span>

              <div className="p-4 rounded-2xl bg-white/10 border border-white/15 backdrop-blur-xs space-y-3">
                <div className="flex items-center gap-2 text-xs text-white/95 font-medium">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                  </span>
                  <span>Active Term: 2nd Semester AY 2025–2026</span>
                </div>

                <p className="text-[11px] text-white/70 leading-relaxed">
                  Institutional attendance and gradebook records are isolated and
                  synchronized in real time.
                </p>

                <div className="pt-1 flex items-center gap-2">
                  <Link
                    href="/login"
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white text-[#7C1D26] text-xs font-bold hover:bg-zinc-100 transition shadow-xs"
                  >
                    <span>Launch Portal</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  <Link
                    href="/register"
                    className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold border border-white/20 transition"
                  >
                    Enroll
                  </Link>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Bar: Exact Details from Dashboard Footer + Vertical Divider + Copyright */}
          <div className="border-t border-white/15 pt-4 pb-1">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-white/80 text-[clamp(9px,2vw,11px)]">
              {/* Left group: Developed by + Divider + Team Marvination */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                {/* Developed by Organization */}
                <div className="flex flex-col items-start sm:items-start text-left">
                  <div className="flex items-center gap-1.5 font-medium">
                    <span className="text-white/80">Developed by</span>
                    <div className="w-4 h-4 rounded-full bg-white flex items-center justify-center p-0.5 shrink-0">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src="/ubytes/ubytesLogo.png"
                        alt="UBYTeS logo"
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <span className="text-white/95">
                      UBYTeS - University of Bohol Young Thinkers Society
                    </span>
                  </div>
                  <div className="text-white/60 text-[clamp(8px,2vw,10px)] pl-0">
                    (Computer Science Students Organization)
                  </div>
                </div>

                {/* Thin vertical line divider */}
                <div
                  className="hidden sm:block h-6 w-px bg-white/20 shrink-0"
                  aria-hidden="true"
                />

                {/* System Developers */}
                <div className="flex flex-col items-start text-left">
                  <span className="font-semibold text-white/95">
                    Team Marvination
                  </span>
                  <span className="text-white/60 text-[clamp(8px,2vw,10px)]">
                    System Developers
                  </span>
                </div>
              </div>

              {/* Right group: Copyright */}
              <div className="text-white/65 text-[clamp(8px,2vw,10px)] font-medium">
                &copy; 2026 AcademiaTrack. All rights reserved.
              </div>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default LandingPage;
