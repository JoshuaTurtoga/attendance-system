"use client";

import React, { useState, useEffect } from "react";
import Image from "next/image";

export interface SplashScreenProps {
  /** Callback fired after the intro animation finishes and fades out */
  onComplete?: () => void;
  /** Duration in ms to hold the splash screen before fading out (default: 1950) */
  holdDurationMs?: number;
}

export function SplashScreen({
  onComplete,
  holdDurationMs = 1950,
}: SplashScreenProps) {
  const [phase, setPhase] = useState<"enter" | "exit" | "hidden">("enter");

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const holdTime = prefersReducedMotion ? 400 : holdDurationMs;
    const fadeDuration = prefersReducedMotion ? 200 : 700;

    const holdTimer = setTimeout(() => {
      setPhase("exit");

      const exitTimer = setTimeout(() => {
        setPhase("hidden");
        onComplete?.();
      }, fadeDuration);

      return () => clearTimeout(exitTimer);
    }, holdTime);

    return () => clearTimeout(holdTimer);
  }, [holdDurationMs, onComplete]);

  if (phase === "hidden") {
    return null;
  }

  return (
    <div
      role="status"
      aria-label="Koalify"
      aria-live="polite"
      className={`fixed inset-0 z-50 flex items-center justify-center select-none overflow-hidden ${
        phase === "exit"
          ? "opacity-0 scale-[1.02] pointer-events-none transition-all duration-700 ease-out"
          : "opacity-100 scale-100 pointer-events-auto"
      }`}
      style={{
        background: "radial-gradient(circle at center, #8C222C 0%, #7C1D26 55%, #551218 100%)",
      }}
    >
      {/* Brand Identity: Icon and Wordmark to the right in one line */}
      <div className="relative z-10 flex items-center gap-2 sm:gap-2.5 md:gap-3 px-6">
        {/* Koalify Icon */}
        <div className="relative w-[54px] h-[54px] sm:w-[64px] sm:h-[64px] md:w-[76px] md:h-[76px] shrink-0 rounded-2xl overflow-hidden animate-splash-icon">
          <Image
            src="/koalify-images/koalify-icon.png"
            alt="Koalify Icon"
            fill
            sizes="(max-width: 640px) 54px, (max-width: 768px) 64px, 76px"
            priority
            className="object-contain"
          />
        </div>

        {/* Koalify White Wordmark */}
        <div className="relative h-[36px] w-[110px] sm:h-[44px] sm:w-[134px] md:h-[50px] md:w-[153px] shrink-0 animate-splash-wordmark">
          <Image
            src="/koalify-images/white-wordmark.png"
            alt="Koalify"
            fill
            sizes="(max-width: 640px) 110px, (max-width: 768px) 134px, 153px"
            priority
            className="object-contain object-left"
          />
        </div>
      </div>
    </div>
  );
}

export default SplashScreen;
