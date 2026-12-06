"use client";

import React, { useState, useEffect, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/features/auth/auth-context";
import { AuthShell, AuthField, AuthErrorBanner } from "./auth-shell";
import { UNIVERSITY_EMAIL_DOMAIN } from "@/lib/auth/auth-engine";
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  Check,
} from "lucide-react";
import { resolvePostLoginRedirect } from "@/lib/routing/routes";

export function AuthLoginScreen() {
  const router = useRouter();
  const { signIn, goToScreen, authNotice, clearNotice, activeView } = useAuth();
  const searchParams = useSearchParams();
  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [keepSignedIn, setKeepSignedIn] = useState(true);

  // Field validation and error states
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [shakingField, setShakingField] = useState<"email" | "password" | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  // Load saved credentials on mount if user previously selected "Keep me signed in"
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const savedEmail = localStorage.getItem("acad_keep_email");
        const keepPref = localStorage.getItem("acad_keep_signed_in");
        if (savedEmail) {
          setEmail(savedEmail);
        }
        if (keepPref === "false") {
          setKeepSignedIn(false);
        } else {
          setKeepSignedIn(true);
        }
      } catch {
        // localStorage may not be accessible in all browser sandbox modes
      }
    });
  }, []);

  // Clear any pending redirect timer on unmount
  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  const triggerShake = (field: "email" | "password") => {
    setShakingField(field);
    setTimeout(() => {
      setShakingField(null);
    }, 400);
  };

  const handleEmailBlur = () => {
    const val = email.trim();
    if (!val) {
      setEmailError("Email address is required.");
      return;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(val)) {
      setEmailError("Please enter a valid email address.");
      return;
    }
    setEmailError(null);
  };

  const handlePasswordBlur = () => {
    if (!password) {
      setPasswordError("Password is required.");
      return;
    }
    setPasswordError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    clearNotice();

    // 1. Validation checks
    let hasError = false;
    const cleanEmail = email.trim();

    if (!cleanEmail) {
      setEmailError("Email address is required.");
      triggerShake("email");
      hasError = true;
    } else {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(cleanEmail)) {
        setEmailError("Please enter a valid email address.");
        triggerShake("email");
        hasError = true;
      } else {
        setEmailError(null);
      }
    }

    if (!password) {
      setPasswordError("Password is required.");
      if (!hasError) triggerShake("password");
      hasError = true;
    } else {
      setPasswordError(null);
    }

    if (hasError) return;

    // 2. Submit with vertical slide & sheen
    setIsSubmitting(true);
    const result = await signIn(cleanEmail, password, keepSignedIn);

    if (!result.ok) {
      setFormError(result.error ?? "Unable to sign in. Please verify your credentials.");
      setIsSubmitting(false);
      triggerShake("password");
    } else {
      setIsSuccess(true);
      const resolvedRole = result.role ?? activeView;
      const redirectTo = searchParams ? searchParams.get("redirectTo") : null;
      const destination = resolvePostLoginRedirect(redirectTo, resolvedRole);
      redirectTimerRef.current = setTimeout(() => {
        router.replace(destination);
      }, 250);
    }
  };

  return (
    <AuthShell
      eyebrow="Login Portal"
      title="Welcome back"
      subtitle="Sign in with your university account to access your classes and records."
      formWidth="sm"
      footer={
        <span>
          New to us?{" "}
          <button
            type="button"
            onClick={() => goToScreen("register")}
            className="font-bold text-[#7C1D26] hover:underline cursor-pointer whitespace-nowrap"
          >
            Create an account
          </button>
        </span>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <AuthErrorBanner message={formError} />

        {authNotice && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{authNotice}</span>
          </div>
        )}

        {/* Email Field */}
        <AuthField
          label="University Email"
          type="email"
          autoComplete="email"
          placeholder={`you@${UNIVERSITY_EMAIL_DOMAIN}`}
          icon={<Mail className="w-5 h-5" />}
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (emailError) setEmailError(null);
          }}
          onBlur={handleEmailBlur}
          error={emailError}
          isShaking={shakingField === "email"}
          required
        />

        {/* Password Field with Inline Forgot Password Link */}
        <AuthField
          label="Password"
          type={showPassword ? "text" : "password"}
          autoComplete="current-password"
          placeholder="Enter your password"
          icon={<Lock className="w-5 h-5" />}
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (passwordError) setPasswordError(null);
          }}
          onBlur={handlePasswordBlur}
          error={passwordError}
          isShaking={shakingField === "password"}
          labelRight={
            <button
              type="button"
              onClick={() => goToScreen("forgot")}
              className="text-xs font-bold text-[#7C1D26] hover:underline cursor-pointer whitespace-nowrap"
            >
              Forgot password?
            </button>
          }
          rightElement={
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="p-1.5 text-zinc-400 hover:text-zinc-700 transition cursor-pointer"
              aria-label={showPassword ? "Hide password" : "Show password"}
              aria-pressed={showPassword}
            >
              {showPassword ? (
                <EyeOff className="w-5 h-5" />
              ) : (
                <Eye className="w-5 h-5" />
              )}
            </button>
          }
          required
        />

        {/* Keep Me Signed In Checkbox */}
        <div className="flex items-center justify-between pt-1">
          <label className="flex items-center gap-2.5 text-sm font-medium text-zinc-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={keepSignedIn}
              onChange={(e) => {
                const checked = e.target.checked;
                setKeepSignedIn(checked);
                try {
                  if (!checked) {
                    localStorage.setItem("acad_keep_signed_in", "false");
                    localStorage.removeItem("acad_keep_email");
                  } else {
                    localStorage.setItem("acad_keep_signed_in", "true");
                    if (email.trim()) {
                      localStorage.setItem("acad_keep_email", email.trim().toLowerCase());
                    }
                  }
                } catch {
                  // ignore
                }
              }}
              className="w-4 h-4 rounded border-zinc-300 text-[#7C1D26] focus:ring-[#7C1D26]/40 cursor-pointer"
            />
            <span>Keep me signed in</span>
          </label>
        </div>

        {/* Primary Action Button with Vertical Slide + Sheen + Success State */}
        <button
          type="submit"
          disabled={isSubmitting || isSuccess}
          className={`relative w-full overflow-hidden flex items-center justify-center h-12 px-6 rounded-2xl text-sm font-bold shadow-md transition-all cursor-pointer select-none ${
            isSuccess
              ? "bg-emerald-600 text-white shadow-emerald-600/20"
              : isSubmitting
              ? "bg-[#7C1D26] text-white opacity-95 cursor-wait"
              : "bg-[#7C1D26] hover:bg-[#5E141B] text-white shadow-[#7C1D26]/20 active:scale-[0.99]"
          }`}
        >
          {/* Light sheen sweeping across during submit */}
          {isSubmitting && !isSuccess && (
            <span
              className="absolute inset-0 w-1/2 bg-gradient-to-r from-transparent via-white/25 to-transparent pointer-events-none animate-button-sheen"
              aria-hidden="true"
            />
          )}

          {/* Vertical Slide Label Swap */}
          <div className="relative h-5 overflow-hidden w-full flex items-center justify-center">
            {isSuccess ? (
              <span className="flex items-center gap-1.5 animate-in slide-in-from-bottom-2 duration-200">
                <Check className="w-4 h-4 stroke-[2.5]" />
                <span>Signed In</span>
              </span>
            ) : isSubmitting ? (
              <span className="flex items-center gap-1.5 animate-in slide-in-from-bottom-2 duration-200">
                <div className="w-4 h-4 rounded-full border-2 border-white/40 border-t-white animate-spin mr-1" />
                <span>Signing In...</span>
              </span>
            ) : (
              <span className="flex items-center gap-1.5 transition-transform duration-200">
                <span>Sign In</span>
                <ArrowRight className="w-4 h-4" />
              </span>
            )}
          </div>
        </button>

        {/* Secondary Back to Home */}
        <button
          type="button"
          onClick={() => goToScreen("landing")}
          className="w-full flex items-center justify-center gap-1.5 text-xs font-semibold text-zinc-400 hover:text-zinc-700 transition cursor-pointer pt-2"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to home</span>
        </button>
      </form>
    </AuthShell>
  );
}

export default AuthLoginScreen;
