"use client";

import React, { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/features/auth/auth-context";
import { AuthLoginScreen } from "@/components/auth-login-screen";
import { resolvePostLoginRedirect } from "@/lib/routing/routes";

function LoginPageContent() {
  const { isAuthenticated, isLoading, activeView } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      const redirectTo = searchParams ? searchParams.get("redirectTo") : null;
      router.replace(resolvePostLoginRedirect(redirectTo, activeView));
    }
  }, [isLoading, isAuthenticated, activeView, searchParams, router]);

  if (isLoading || isAuthenticated) {
    return null;
  }

  return <AuthLoginScreen />;
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginPageContent />
    </Suspense>
  );
}
