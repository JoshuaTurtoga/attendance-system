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
   * - "sm": compact (38x38 icon)
   * - "md": standard 43x43 icon (pages, sidebar, header, footer)
   * - "lg": large 48x48 icon
   */
  size?: "sm" | "md" | "lg";
  /** Optional subtitle/subtext (kept for interface compatibility) */
  subtext?: string;
  /** Hide the subtext (defaults to true) */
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
      iconDimension: 38,
      iconClass: "w-[38px] h-[38px] rounded-xl",
      wordmarkHeight: 28,
      wordmarkWidth: 86,
      wordmarkClass: "h-[28px] w-auto",
      gapClass: "gap-2.5",
    },
    md: {
      iconDimension: 43,
      iconClass: "w-[43px] h-[43px] rounded-xl",
      wordmarkHeight: 34,
      wordmarkWidth: 104,
      wordmarkClass: "h-[34px] w-auto",
      gapClass: "gap-3",
    },
    lg: {
      iconDimension: 58,
      iconClass: "w-[58px] h-[58px] rounded-2xl",
      wordmarkHeight: 46,
      wordmarkWidth: 140,
      wordmarkClass: "h-[46px] w-auto",
      gapClass: "gap-4",
    },
  }[size];

  const content = (
    <div className={`flex items-center ${sizeConfig.gapClass} min-w-0 select-none ${className}`}>
      {/* Koalify Icon (43x43 default) */}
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

      {/* Koalify Wordmark aligned in one line */}
      <div className="flex items-center min-w-0">
        <Image
          src={wordmarkSrc}
          alt="Koalify"
          width={sizeConfig.wordmarkWidth}
          height={sizeConfig.wordmarkHeight}
          priority={priority}
          className={`${sizeConfig.wordmarkClass} object-contain object-left`}
        />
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
