"use client";

import React from "react";
import Link from "next/link";
import { GraduationCap, AlertCircle, CheckCircle2 } from "lucide-react";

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
    sm: "max-w-[360px]",
    md: "max-w-[420px]",
    lg: "max-w-[460px]",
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
                  University Academic Suite
                </span>
              </div>
            </Link>

            <span className="px-3 py-1 rounded-full text-[10px] font-bold tracking-wide uppercase bg-white/10 border border-white/15 text-white/90 backdrop-blur-xs">
              Live Attendance
            </span>
          </div>

          {/* Brand Panel Middle: 3 Attendance Frosted Cards (floating on 7s loop) */}
          <div className="relative z-10 my-auto py-6 space-y-4 max-w-[420px]">
            {/* Card 1: Roll-Call Completed Toast */}
            <div className="animate-auth-float-1 rounded-2xl p-4 bg-white/10 backdrop-blur-md border border-white/20 shadow-xl text-white space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-lg bg-emerald-500/25 text-emerald-300 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  </div>
                  <span className="font-bold tracking-tight">Roll-Call Completed</span>
                </div>
                <span className="text-[10px] font-mono text-white/60">09:42 AM</span>
              </div>
              <p className="text-xs text-white/90 font-medium">
                CS 101 • Section E106-R (Room 402)
              </p>
              <div className="flex items-center gap-1.5 pt-0.5">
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

            {/* Card 2: Attendance Rate (7-bar breathing chart) */}
            <div className="animate-auth-float-2 rounded-2xl p-4 bg-white/10 backdrop-blur-md border border-white/20 shadow-xl text-white space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-white/70 font-medium text-[11px] uppercase tracking-wider">
                  Attendance Rate this Term
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-400/20 text-emerald-300 border border-emerald-400/30">
                  ↑ 2.1% vs last term
                </span>
              </div>
              <div className="text-3xl font-black tracking-tight">95.4%</div>
              <div className="flex items-end gap-2 h-10 pt-1">
                {[
                  { h: "70%", delay: "0s" },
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

            {/* Card 3: Live Session & Roster */}
            <div className="animate-auth-float-3 rounded-2xl p-4 bg-white/10 backdrop-blur-md border border-white/20 shadow-xl text-white space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center -space-x-2">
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
                <span className="text-xs font-semibold text-white/90">
                  42 Students in Roster
                </span>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-white/80 pt-1 border-t border-white/10">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                <span>Live Session Active • Room 402 • 1st Sem 2026-2027</span>
              </div>
            </div>
          </div>

          {/* Brand Panel Bottom: Institutional Quote */}
          <div className="relative z-10 pt-4 border-t border-white/10 space-y-2">
            <p className="text-xs text-white/85 italic leading-relaxed">
              &ldquo;AcademiaTrack removed every manual roll-call discrepancy and automated our
              FDA compliance reporting across all sections.&rdquo;
            </p>
            <div className="flex items-center justify-between text-[11px] text-white/60">
              <span className="font-semibold text-white/90">
                Prof. Maria Santos • College of Computer Studies
              </span>
              <span>© 2026</span>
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
                Digital Attendance Suite
              </span>
            </div>
          </Link>

          {/* Heading and supporting text */}
          <div className="mb-6">
            {eyebrow && (
              <span className="text-[10px] font-bold uppercase tracking-widest text-[#7C1D26] block mb-1">
                {eyebrow}
              </span>
            )}
            <h1 className="text-2xl font-black text-zinc-950 tracking-tight">
              {title}
            </h1>
            <p className="text-xs text-zinc-500 mt-1 leading-relaxed">
              {subtitle}
            </p>
          </div>

          {/* Form Content */}
          {children}

          {/* Footer link */}
          {footer && (
            <div className="mt-6 text-center text-xs text-zinc-500">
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
        <label htmlFor={inputId} className="font-bold text-zinc-800">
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
          className={`w-full ${icon ? "pl-10" : "pl-3.5"} ${
            rightElement ? "pr-10" : "pr-3.5"
          } py-2.5 rounded-xl border text-xs text-zinc-900 placeholder:text-zinc-400 bg-white transition-all ${
            error
              ? "border-rose-500 ring-2 ring-rose-500/20"
              : "border-zinc-200 focus:outline-none focus:border-[#7C1D26] focus:ring-[1.5px] focus:ring-[#7C1D26] focus:shadow-[0_0_0_4px_rgba(124,29,38,0.12)]"
          } ${className}`}
          {...props}
        />
        {rightElement && (
          <div className="absolute right-2.5 top-1/2 -translate-y-1/2">
            {rightElement}
          </div>
        )}
      </div>

      {error ? (
        <p id={`${inputId}-error`} role="alert" className="text-[11px] font-semibold text-rose-600 mt-1">
          {error}
        </p>
      ) : hint ? (
        <p id={`${inputId}-hint`} className="text-[11px] text-zinc-400 mt-1">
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
      className="flex items-start gap-2.5 p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs font-medium animate-in fade-in"
    >
      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
      <span className="min-w-0 leading-relaxed">{message}</span>
    </div>
  );
}
