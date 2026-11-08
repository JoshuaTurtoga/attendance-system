"use client";

import React, { useState, useEffect, useRef, useSyncExternalStore } from "react";
import Link from "next/link";
import { GraduationCap, ArrowRight } from "lucide-react";
import { LandingTerrainBackground } from "./landing-terrain-background";
import { LandingHeroParticles } from "./landing-hero-particles";
import { LandingCameraRail } from "./landing-camera-rail";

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

export function LandingPage() {
  const isReducedMotion = useSyncExternalStore(
    subscribeToReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot
  );

  const [footerHeight, setFooterHeight] = useState<number>(500);
  const [isRevealed, setIsRevealed] = useState<boolean>(false);
  const [parallaxY, setParallaxY] = useState<number>(22);
  const [terrainClipBottom, setTerrainClipBottom] = useState<number>(0);
  const mainRef = useRef<HTMLElement | null>(null);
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
      const handleReducedScroll = () => {
        if (mainRef.current) {
          const rect = mainRef.current.getBoundingClientRect();
          const bottomCut = Math.max(0, Math.round(window.innerHeight - rect.bottom));
          setTerrainClipBottom(bottomCut);
        }
      };
      window.addEventListener("scroll", handleReducedScroll, { passive: true });
      window.addEventListener("resize", handleReducedScroll, { passive: true });
      handleReducedScroll();
      return () => {
        window.removeEventListener("scroll", handleReducedScroll);
        window.removeEventListener("resize", handleReducedScroll);
      };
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

      if (mainRef.current) {
        const rect = mainRef.current.getBoundingClientRect();
        const bottomCut = Math.max(0, Math.round(window.innerHeight - rect.bottom));
        setTerrainClipBottom(bottomCut);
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
    window.addEventListener("resize", onScroll, { passive: true });
    const initialRaf = window.requestAnimationFrame(handleScroll);

    return () => {
      window.cancelAnimationFrame(initialRaf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [footerHeight, isReducedMotion]);

  return (
    <div className="relative min-h-screen w-full bg-[#3B0A0E] selection:bg-[#7C1D26] selection:text-white">
      {/* ========================================================
          CURTAIN MAIN: Lifts upward on scroll to reveal footer
          ======================================================== */}
      <main
        ref={mainRef}
        className="relative z-10 w-full bg-[#FAFAFA] flex flex-col rounded-b-[36px] md:rounded-b-[48px] shadow-[0_32px_75px_-15px_rgba(0,0,0,0.55)] border-b border-zinc-200/40"
        style={{
          marginBottom: isReducedMotion ? 0 : `${footerHeight}px`,
        }}
      >
        {/* ========================================================
            3D POINT TERRAIN BACKGROUND (SAMPLE3.md)
            Covers entire landing page content, strictly excluding footer
            ======================================================== */}
        <div
          className="fixed inset-0 pointer-events-none -z-10"
          aria-hidden="true"
          style={{
            clipPath:
              terrainClipBottom > 0
                ? `inset(0 0 ${terrainClipBottom}px 0)`
                : undefined,
          }}
        >
          <LandingTerrainBackground />
        </div>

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
                <span className="font-bold text-zinc-950 tracking-[0.06em] text-base truncate block leading-none font-righteous">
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

        {/* ========================================================
            HERO SECTION: 3D PARTICLES "DIGITALIZE YOUR ACADEMIC REALM"
            ======================================================== */}
        <LandingHeroParticles />

        {/* ========================================================
            3D CAMERA-ON-A-RAIL INTERACTIVE FEATURE SCENE
            ======================================================== */}
        <LandingCameraRail />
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
                  <span className="font-bold text-white tracking-[0.06em] text-xl block leading-none font-righteous">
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
                <h2 className="text-3xl sm:text-4xl md:text-5xl font-black font-righteous text-white tracking-[0.05em] leading-[1.12]">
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