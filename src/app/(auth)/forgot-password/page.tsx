"use client";

import React, { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/features/auth/auth-context";
import { AuthOtpResetScreen } from "@/components/auth-otp-reset-screen";
import { getRoleDefaultRoute } from "@/lib/routing/routes";

function ForgotPasswordContent() {
  const { isAuthenticated, isLoading, activeView } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const hash = typeof window !== "undefined" ? window.location.hash : "";
  const isRecoveryFlow =
    searchParams?.get("type") === "recovery" ||
    Boolean(searchParams?.get("code")) ||
    hash.includes("type=recovery");

  useEffect(() => {
    if (!isLoading && isAuthenticated && !isRecoveryFlow) {
      router.replace(getRoleDefaultRoute(activeView));
    }
  }, [isLoading, isAuthenticated, isRecoveryFlow, activeView, router]);

  if (isLoading || (isAuthenticated && !isRecoveryFlow)) {
    return null;
  }

  return <AuthOtpResetScreen />;
}

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={null}>
      <ForgotPasswordContent />
    </Suspense>
  );
}
