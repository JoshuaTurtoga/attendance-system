"use client";

import React, { Suspense } from "react";
import { PortalShell } from "@/components/portal-shell";
import Footer from "@/components/shared/Footer";
import { BrandLogo } from "@/components/brand-logo";

function PortalSkeletonShell() {
  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#EAEAEF]">
      <aside className="w-full md:w-64 bg-[#EAEAEF] p-4 flex flex-col justify-between shrink-0">
        <div className="px-2 py-3">
          <BrandLogo variant="light" size="md" subtext="University Suite" />
        </div>
      </aside>
      <div className="flex-1 flex flex-col min-h-screen min-w-0 bg-white">
        <main className="flex-1 w-full max-w-7xl mx-auto px-4 md:px-8 py-6 md:py-8" />
        <Footer />
      </div>
    </div>
  );
}

export default function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<PortalSkeletonShell />}>
      <PortalShell>{children}</PortalShell>
    </Suspense>
  );
}
