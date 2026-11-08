"use client";

import React from "react";

const Footer = () => {
  return (
    <div className="w-full bg-white/90 border-t border-slate-200 backdrop-blur py-2 md:py-3 mt-auto">
      <div className="container mx-auto px-4 flex flex-col items-center justify-center gap-0">
        <div className="flex flex-wrap items-center justify-center gap-1.5 text-slate-600 text-[clamp(9px,2vw,11px)] text-center font-medium">
          <span>Developed by</span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/ubytes/ubytesLogo.png"
            alt="UBYTeS logo"
            className="h-[clamp(12px,3vw,14px)] w-[clamp(12px,3vw,14px)] object-contain"
          />
          <span>UBYTeS - University of Bohol Young Thinkers Society</span>
        </div>

        <div className="text-slate-500 text-[clamp(8px,2vw,10px)] text-center mb-1.5">
          (Computer Science Students Organization)
        </div>

        <div className="w-full max-w-2xl flex justify-between items-center text-slate-600 text-[clamp(9px,2vw,11px)] mt-0.5 pt-1.5 border-t border-slate-100">
          <div>
            <span className="font-semibold text-slate-700">Lead Developer:</span>{" "}
            <a
              href="https://www.facebook.com/Turtoga.Joshua22"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-blue-600 hover:underline transition-colors"
            >
              Joshua T. Turtoga
            </a>
          </div>
          <div>
            <span className="font-semibold text-slate-700">Adviser:</span> Dr. Norma J. Apao
          </div>
        </div>
      </div>
    </div>
  );
};

export { Footer };
export default Footer;
