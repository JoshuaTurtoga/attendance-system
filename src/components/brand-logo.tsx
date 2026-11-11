"use client";

import React from "react";
import Image from "next/image";
import Link from "next/link";

export interface BrandLogoProps {
  /**
   * Theme variant for the wordmark:
   * - "light": for light backgrounds (renders black wordmark)
   * - "dark": for dark backgrounds (renders white wordmark)
   */
  variant?: "light" | "dark";
  /**
   * Size presets:
   * - "sm": compact (e.g. mobile headers, small widgets)
   * - "md": standard (e.g. desktop sidebar, main header)
   * - "lg": large (e.g. hero, curtain footer)
   */
  size?: "sm" | "md" | "lg";
  /** Optional subtitle/subtext displayed underneath the wordmark */
  subtext?: string;
  /** Hide the subtext even if provided */
  hideSubtext?: boolean;
  /** Whether to wrap in a Link to a destination (e.g. "/") */
  href?: string;
  /** Additional styling on the wrapper */
  className?: string;
  /** Priority loading for above-the-fold logos */
  priority?: boolean;
}

export function BrandLogo({
  variant = "light",
  size = "md",
  subtext,
  hideSubtext = false,
  href,
  className = "",
  priority = false,
}: BrandLogoProps) {
  const isDark = variant === "dark";
  const wordmarkSrc = isDark
    ? "/koalify-images/white-wordmark.png"
    : "/koalify-images/black-wordmark.png";

  const sizeConfig = {
    sm: {
      iconDimension: 28,
      iconClass: "w-7 h-7 rounded-lg",
      wordmarkHeight: 18,
      wordmarkWidth: 55,
      wordmarkClass: "h-[18px] w-auto",
      subtextClass: "text-[9px]",
    },
    md: {
      iconDimension: 36,
      iconClass: "w-9 h-9 rounded-xl",
      wordmarkHeight: 24,
      wordmarkWidth: 74,
      wordmarkClass: "h-[24px] w-auto",
      subtextClass: "text-[10px]",
    },
    lg: {
      iconDimension: 44,
      iconClass: "w-11 h-11 rounded-2xl",
      wordmarkHeight: 32,
      wordmarkWidth: 98,
      wordmarkClass: "h-[30px] w-auto",
      subtextClass: "text-[11px]",
    },
  }[size];

  const content = (
    <div className={`flex items-center gap-2.5 min-w-0 select-none ${className}`}>
      {/* Koalify Icon */}
      <div
        className={`${sizeConfig.iconClass} shrink-0 overflow-hidden flex items-center justify-center`}
      >
        <Image
          src="/koalify-images/koalify-icon.png"
          alt="Koalify Icon"
          width={sizeConfig.iconDimension}
          height={sizeConfig.iconDimension}
          priority={priority}
          className="w-full h-full object-contain"
        />
      </div>

      {/* Koalify Wordmark + Subtext */}
      <div className="flex flex-col justify-center min-w-0">
        <Image
          src={wordmarkSrc}
          alt="Koalify"
          width={sizeConfig.wordmarkWidth}
          height={sizeConfig.wordmarkHeight}
          priority={priority}
          className={`${sizeConfig.wordmarkClass} object-contain object-left`}
        />
        {!hideSubtext && subtext && (
          <span
            className={`${sizeConfig.subtextClass} ${
              isDark ? "text-white/70" : "text-zinc-500"
            } truncate leading-tight font-medium tracking-tight mt-0.5`}
          >
            {subtext}
          </span>
        )}
      </div>
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="inline-flex items-center group cursor-pointer">
        {content}
      </Link>
    );
  }

  return content;
}

export default BrandLogo;
