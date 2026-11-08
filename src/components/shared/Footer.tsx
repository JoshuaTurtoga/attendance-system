"use client";

import React from "react";

const Footer = () => {
  return (
    <div className="w-full bg-white/90 border-t border-slate-200 backdrop-blur py-2 md:py-2.5 mt-auto">
      <div className="container mx-auto px-4 flex flex-wrap items-center justify-center gap-x-4 md:gap-x-5 gap-y-1.5">
        {/* Developed by Organization */}
        <div className="flex flex-col items-center sm:items-end text-center sm:text-right">
          <div className="flex items-center justify-center gap-1.5 text-slate-600 text-[clamp(9px,2vw,11px)] font-medium">
            <span>Developed by</span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/ubytes/ubytesLogo.png"
              alt="UBYTeS logo"
              className="h-[clamp(12px,3vw,14px)] w-[clamp(12px,3vw,14px)] object-contain"
            />
            <span>UBYTeS - University of Bohol Young Thinkers Society</span>
          </div>
          <div className="text-slate-500 text-[clamp(8px,2vw,10px)]">
            (Computer Science Students Organization)
          </div>
        </div>

        {/* Thin vertical line divider */}
        <div
          className="hidden sm:block h-6 w-px bg-slate-200 shrink-0"
          aria-hidden="true"
        />

        {/* System Developers */}
        <div className="flex flex-col items-center sm:items-start text-center sm:text-left">
          <span className="font-semibold text-slate-700 text-[clamp(9px,2vw,11px)]">
            Team Marvination
          </span>
          <span className="text-slate-500 text-[clamp(8px,2vw,10px)]">
            System Developers
          </span>
        </div>
      </div>
    </div>
  );
};

export { Footer };
export default Footer;
