"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/features/auth/auth-context";
import { LandingPage } from "@/components/landing-page";
import { SplashScreen } from "@/components/splash-screen";
import { getLastActivePath, getRoleDefaultRoute } from "@/lib/routing/routes";

export default function RootHomePage() {
  const { isAuthenticated, isLoading, activeView } = useAuth();
  const router = useRouter();
  const [splashFinished, setSplashFinished] = useState(false);

  // Redirect authenticated returning users to their active portal or last view
  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      const savedPath = getLastActivePath(activeView);
      const destination = savedPath || getRoleDefaultRoute(activeView);
      router.replace(destination);
    }
  }, [isLoading, isAuthenticated, activeView, router]);

  if (isAuthenticated) {
    return null;
  }

  // Public university landing page with intro splash reveal
  return (
    <>
      {!splashFinished && (
        <SplashScreen onComplete={() => setSplashFinished(true)} />
      )}
      <LandingPage />
    </>
  );
}
