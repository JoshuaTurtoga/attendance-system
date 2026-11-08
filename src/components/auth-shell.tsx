"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { GraduationCap, AlertCircle, CheckCircle2, ShieldCheck } from "lucide-react";

export interface AuthShellProps {
  eyebrow?: string;
  title: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  formWidth?: "sm" | "md" | "lg";
}

/**
 * Split-screen sign-in and authentication frame.
 * 46% brand panel / 54% form layout on desktop; stacks gracefully on mobile.
 */
export function AuthShell({
  eyebrow = "AcademiaTrack",
  title,
  subtitle,
  children,
  footer,
  formWidth = "sm",
}: AuthShellProps) {
  const widthClasses = {
    sm: "max-w-[400px]",
    md: "max-w-[480px]",
    lg: "max-w-[540px]",
  }[formWidth];

  return (
    <div className="min-h-[100dvh] w-full flex flex-col lg:flex-row bg-[#FAFAFA]">
      {/* ======================================================== */}
      {/* 46% Brand Panel (Left Column on Desktop)                 */}
      {/* Inset 14px from edges with 22px radius                   */}
      {/* ======================================================== */}
      <aside className="hidden lg:flex lg:w-[46%] p-3.5 shrink-0 min-h-[100dvh]">
        <div
          className="relative w-full h-full rounded-[22px] overflow-hidden flex flex-col justify-between p-8 xl:p-10 text-white shadow-2xl select-none"
          style={{
            background: "linear-gradient(160deg, #7C1D26 0%, #35080C 100%)",
          }}
        >
          {/* 1. Soft lighter radial glow in top right */}
          <div
            className="absolute top-0 right-0 w-[420px] h-[420px] rounded-full pointer-events-none"
            style={{
              background:
                "radial-gradient(circle at top right, rgba(255, 255, 255, 0.22) 0%, rgba(255, 255, 255, 0.04) 45%, transparent 70%)",
            }}
          />

          {/* 2. Faint dot grid (22px apart) faded out toward bottom with mask */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              backgroundImage:
                "radial-gradient(rgba(255, 255, 255, 0.16) 1.5px, transparent 1.5px)",
              backgroundSize: "22px 22px",
              maskImage: "linear-gradient(to bottom, black 50%, transparent 95%)",
              WebkitMaskImage: "linear-gradient(to bottom, black 50%, transparent 95%)",
            }}
          />

          {/* Brand Panel Top: Logo & System Tag */}
          <div className="relative z-10 flex items-center justify-between">
            <Link href="/" className="flex items-center gap-3 group">
              <div className="w-10 h-10 rounded-2xl bg-white text-[#7C1D26] flex items-center justify-center shadow-md shadow-black/10 shrink-0 group-hover:scale-105 transition-transform duration-200">
                <GraduationCap className="w-5 h-5 stroke-[2.4]" />
              </div>
              <div>
                <span className="font-extrabold tracking-tight text-lg block leading-none text-white">
                  AcademiaTrack
                </span>
                <span className="text-[10px] uppercase font-semibold tracking-wider text-white/70">
                  DIGITAL CLASS RECORD &amp; ATTENDANCE
                </span>
              </div>
            </Link>
          </div>

          {/* Brand Panel Middle: Staggered Floating Cards (Zig-Zag Offset matching mockup) */}
          <div className="relative z-10 my-auto py-6 flex flex-col gap-3.5 w-full">
            {/* Card 1: Shifted Left (Roll-Call Completed Toast) */}
            <div className="w-[84%] self-start animate-auth-float-1 rounded-2xl p-4 bg-white/10 backdrop-blur-md border border-white/20 shadow-xl text-white space-y-2">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-7 h-7 rounded-xl bg-emerald-500/25 text-emerald-300 border border-emerald-400/30 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="font-bold tracking-tight block truncate">Roll-Call Completed</span>
                    <span className="text-[10px] text-white/70 block truncate">CS 101 • Sec E106-R</span>
                  </div>
                </div>
                <span className="text-[10px] font-mono font-bold text-emerald-300 bg-emerald-500/20 px-2 py-0.5 rounded-full border border-emerald-400/30 shrink-0">
                  38 / 41
                </span>
              </div>
              <div className="flex items-center gap-1.5 pt-1 border-t border-white/10">
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/20 text-emerald-200 border border-emerald-400/30">
                  38 Present
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/20 text-amber-200 border border-amber-400/30">
                  2 Late
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500/20 text-rose-200 border border-rose-400/30">
                  1 Absent
                </span>
              </div>
            </div>

            {/* Card 2: Shifted Right (Attendance Velocity with 7 Breathing Bars) */}
            <div className="w-[88%] self-end ml-auto animate-auth-float-2 rounded-2xl p-4 bg-white/10 backdrop-blur-md border border-white/20 shadow-xl text-white space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-white/70 font-medium text-[11px] uppercase tracking-wider">
                  Attendance Velocity
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-400/20 text-emerald-300 border border-emerald-400/30">
                  ↑ 2.4% this week
                </span>
              </div>
              <div className="text-3xl font-black tracking-tight flex items-baseline gap-2">
                <span>96.4%</span>
                <span className="text-xs font-normal text-white/60">Term Average</span>
              </div>
              <div className="flex items-end gap-2 h-10 pt-1">
                {[
                  { h: "68%", delay: "0s" },
                  { h: "82%", delay: "-0.5s" },
                  { h: "94%", delay: "-1.0s" },
                  { h: "88%", delay: "-1.5s" },
                  { h: "96%", delay: "-2.0s" },
                  { h: "98%", delay: "-2.5s" },
                  { h: "95%", delay: "-3.0s" },
                ].map((bar, idx) => (
                  <div
                    key={idx}
                    className="flex-1 bg-white/35 hover:bg-white/50 rounded-sm animate-bar-breathe transition-colors"
                    style={{
                      height: bar.h,
                      animationDelay: bar.delay,
                    }}
                  />
                ))}
              </div>
            </div>

            {/* Card 3: Shifted Left (Active Roster & Online Sessions) */}
            <div className="w-[82%] self-start animate-auth-float-3 rounded-2xl p-3.5 bg-white/10 backdrop-blur-md border border-white/20 shadow-xl text-white space-y-2">
              <div className="flex items-center gap-3">
                <div className="flex items-center -space-x-2 shrink-0">
                  {[
                    { text: "MR", bg: "bg-blue-500" },
                    { text: "JS", bg: "bg-emerald-500" },
                    { text: "ET", bg: "bg-amber-500" },
                    { text: "KV", bg: "bg-purple-500" },
                  ].map((av, idx) => (
                    <div
                      key={idx}
                      className={`w-7 h-7 rounded-full ${av.bg} border-2 border-[#7C1D26] flex items-center justify-center text-[10px] font-bold text-white shadow-xs`}
                    >
                      {av.text}
                    </div>
                  ))}
                  <div className="w-7 h-7 rounded-full bg-white/20 border-2 border-[#7C1D26] flex items-center justify-center text-[10px] font-bold text-white shadow-xs">
                    +38
                  </div>
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white leading-tight truncate">
                    42 Students in Roster
                  </p>
                  <p className="text-[10px] text-white/70 truncate">
                    Live Session Active • Room 402
                  </p>
                </div>
              </div>
            </div>

            {/* Card 4: Shifted Right (FDA Rule Compliance & Gradebook Sync) */}
            <div className="w-[86%] self-end ml-auto animate-auth-float-1 rounded-2xl p-3.5 bg-white/10 backdrop-blur-md border border-white/20 shadow-xl text-white space-y-1.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-xl bg-amber-500/25 text-amber-300 border border-amber-400/30 flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-xs tracking-tight truncate">FDA Policy &amp; Grade Sync</p>
                    <p className="text-[10px] text-white/70 truncate">3 Lates = 1 Absent • Auto Audit</p>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-400/20 text-emerald-300 border border-emerald-400/30 shrink-0">
                  Active
                </span>
              </div>
            </div>
          </div>

          {/* Brand Panel Bottom: Developer Quote & Credits */}
          <div className="relative z-10 pt-4 border-t border-white/10 space-y-2">
            <p className="text-xs text-white/90 italic leading-relaxed">
              &ldquo;We engineered AcademiaTrack to eliminate manual roll-call discrepancies, automate institutional FDA compliance, and provide students and faculty complete real-time transparency over their academic records.&rdquo;
            </p>
            <div className="pt-0.5 space-y-1.5">
              <div>
                <p className="text-xs font-bold text-white tracking-wide">
                  TEAM MARVINATION
                </p>
                <p className="text-[11px] text-white/75 font-medium">
                  System Developers
                </p>
              </div>
              <div className="pt-1 text-[11px] text-white/80 border-t border-white/10 flex flex-col gap-0.5">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-white/75 font-medium">Developed by</span>
                  <Image
                    src="/ubytes-logo.png"
                    alt="UBYTeS Logo"
                    width={16}
                    height={16}
                    className="w-4 h-4 rounded-full object-cover inline-block shadow-xs"
                    unoptimized
                  />
                  <span className="font-semibold text-white/95">
                    UBYTeS - University of Bohol Young Thinkers Society
                  </span>
                </div>
                <span className="text-[10px] text-white/60">
                  (Computer Science Students Organization)
                </span>
              </div>
            </div>
          </div>
        </div>
      </aside>

      {/* ======================================================== */}
      {/* 54% Form Column (Right Column on Desktop)                */}
      {/* ======================================================== */}
      <main className="flex-1 flex flex-col justify-center items-center px-4 sm:px-8 py-10 lg:py-12">
        <div className={`w-full ${widthClasses}`}>
          {/* Mobile-only compact logo header (< 760px) */}
          <Link href="/" className="lg:hidden flex items-center gap-2.5 mb-8 w-fit">
            <div className="w-10 h-10 rounded-2xl bg-[#7C1D26] text-white flex items-center justify-center shadow-md shadow-[#7C1D26]/20 shrink-0">
              <GraduationCap className="w-5 h-5 stroke-[2.2]" />
            </div>
            <div>
              <span className="font-extrabold text-zinc-950 tracking-tight text-base block leading-none">
                AcademiaTrack
              </span>
              <span className="text-[10px] font-semibold text-zinc-400 uppercase tracking-wider">
                DIGITAL CLASS RECORD &amp; ATTENDANCE
              </span>
            </div>
          </Link>

          {/* Heading and supporting text */}
          <div className="mb-7">
            {eyebrow && (
              <span className="text-xs font-bold uppercase tracking-widest text-[#7C1D26] block mb-1.5">
                {eyebrow}
              </span>
            )}
            <h1 className="text-3xl font-black text-zinc-950 tracking-tight">
              {title}
            </h1>
            <p className="text-sm text-zinc-500 mt-1.5 leading-relaxed">
              {subtitle}
            </p>
          </div>

          {/* Form Content */}
          {children}

          {/* Footer link */}
          {footer && (
            <div className="mt-6 text-center text-sm text-zinc-500">
              {footer}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

export interface AuthFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  icon?: React.ReactNode;
  hint?: string;
  error?: string | null;
  isShaking?: boolean;
  labelRight?: React.ReactNode;
  rightElement?: React.ReactNode;
}

export function AuthField({
  label,
  icon,
  hint,
  error,
  isShaking,
  labelRight,
  rightElement,
  id,
  className = "",
  ...props
}: AuthFieldProps) {
  const inputId = id || props.name || label.toLowerCase().replace(/\s+/g, "-");

  return (
    <div className={`block space-y-1.5 ${isShaking ? "animate-field-shake" : ""}`}>
      <div className="flex items-center justify-between text-xs">
        <label htmlFor={inputId} className="font-bold text-zinc-800 text-[13px]">
          {label}
        </label>
        {labelRight}
      </div>

      <div className="relative">
        {icon && (
          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none">
            {icon}
          </span>
        )}
        <input
          id={inputId}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined}
          className={`w-full ${icon ? "pl-11" : "pl-4"} ${
            rightElement ? "pr-11" : "pr-4"
          } h-12 rounded-2xl border text-sm text-zinc-900 placeholder:text-zinc-400 bg-white transition-all ${
            error
              ? "border-rose-500 ring-2 ring-rose-500/20"
              : "border-zinc-200 focus:outline-none focus:border-[#7C1D26] focus:ring-[1.5px] focus:ring-[#7C1D26] focus:shadow-[0_0_0_4px_rgba(124,29,38,0.12)]"
          } ${className}`}
          {...props}
        />
        {rightElement && (
          <div className="absolute right-3 top-1/2 -translate-y-1/2">
            {rightElement}
          </div>
        )}
      </div>

      {error ? (
        <p id={`${inputId}-error`} role="alert" className="text-xs font-semibold text-rose-600 mt-1">
          {error}
        </p>
      ) : hint ? (
        <p id={`${inputId}-hint`} className="text-xs text-zinc-400 mt-1">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function AuthErrorBanner({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs font-medium animate-in fade-in"
    >
      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
      <span className="min-w-0 leading-relaxed">{message}</span>
    </div>
  );
}
