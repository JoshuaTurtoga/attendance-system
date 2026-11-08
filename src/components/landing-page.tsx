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
  const [isHeaderScrolled, setIsHeaderScrolled] = useState<boolean>(false);
  const headerSentinelRef = useRef<HTMLDivElement | null>(null);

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
    if (!headerSentinelRef.current) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsHeaderScrolled(!entry.isIntersecting);
      },
      { threshold: 0 }
    );

    observer.observe(headerSentinelRef.current);
    return () => observer.disconnect();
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
        {/* 1px Sentinel at 16px from top */}
        <div
          ref={headerSentinelRef}
          className="absolute top-[16px] left-0 right-0 h-[1px] pointer-events-none -z-10"
          aria-hidden="true"
        />

        {/* Public Top Bar: Morphing Header */}
        <header
          className={`sticky top-0 z-40 w-full morph-header ${
            isHeaderScrolled ? "is-scrolled" : ""
          }`}
        >
          {/* Background on its own layer inside header */}
          <div
            className="morph-header-bg absolute inset-0 -z-10 bg-white/85 backdrop-blur-md border-b border-zinc-200/80"
            aria-hidden="true"
          />

          <div className="w-full max-w-6xl mx-auto px-4 md:px-8 h-16 flex items-center justify-between gap-3">
            <div className="morph-header-logo flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#7C1D26] text-white flex items-center justify-center shadow-sm shrink-0">
                <GraduationCap className="w-5 h-5 stroke-[2.2]" />
              </div>
              <div className="min-w-0">
                <span className="font-bold text-zinc-950 tracking-tight text-base truncate block leading-none">
                  AcademiaTrack
                </span>
                <span className="hidden sm:block text-[11px] text-zinc-500 truncate">
                  Digital Class Record &amp; Attendance
                </span>
              </div>
            </div>

            <div className="morph-header-cta flex items-center gap-2">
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
          {/* Top Row: System Identity & Ready to Start CTA */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center mb-8">
            {/* Identity & Mission (6 Cols) */}
            <div className="lg:col-span-6 space-y-4">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-white text-[#7C1D26] flex items-center justify-center shadow-sm shrink-0">
                  <GraduationCap className="w-6 h-6 stroke-[2.2]" />
                </div>
                <div>
                  <span className="font-bold text-white tracking-tight text-xl block leading-none">
                    AcademiaTrack
                  </span>
                  <span className="text-[10px] text-white/70 tracking-widest uppercase font-semibold">
                    Digital Class Record &amp; Attendance
                  </span>
                </div>
              </div>

              <p className="text-xs md:text-sm text-white/85 leading-relaxed max-w-md italic">
                &ldquo;We engineered AcademiaTrack to eliminate manual roll-call discrepancies, automate institutional FDA compliance, and provide students and faculty complete real-time transparency over their academic records.&rdquo;
              </p>
            </div>

            {/* Right side: Ready to start CTA + Big Get Started Button (6 Cols) */}
            <div className="lg:col-span-6 flex flex-col justify-center space-y-4 lg:pl-4">
              <div>
                <h2 className="text-3xl sm:text-4xl md:text-5xl font-black text-white tracking-tight leading-[1.08]">
                  Ready to start your
                  <br />
                  academic term?
                </h2>
                <p className="text-xs md:text-sm text-white/80 leading-relaxed mt-2.5 max-w-[360px] md:max-w-[400px]">
                  Sign in with your university account or register as a student to join your first class.
                </p>
              </div>

              <Link
                href="/login"
                className="w-full flex items-center justify-center gap-3 px-8 py-4 md:py-5 rounded-2xl bg-white text-[#7C1D26] text-base md:text-lg font-bold hover:bg-zinc-100 hover:shadow-2xl transition duration-200 active:scale-[0.99] cursor-pointer group shadow-lg"
              >
                <span>Get Started</span>
                <ArrowRight className="w-5 h-5 transition-transform duration-200 group-hover:translate-x-1.5" />
              </Link>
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
