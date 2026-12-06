"use client";

import React, { useState, useEffect, useRef } from "react";
import { useAuth } from "@/features/auth/auth-context";
import { AuthShell, AuthField, AuthErrorBanner } from "./auth-shell";
import { ActionErrorPopup } from "./action-error-popup";
import { getHostedSiteUrl, isNativePlatform } from "@/lib/mobile/capacitor";
import {
  Mail,
  Lock,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Check,
  ShieldCheck,
} from "lucide-react";

type Step = "request" | "sent" | "password";

export function AuthOtpResetScreen() {
  const {
    supabase,
    requestPasswordReset,
    completePasswordReset,
    goToScreen,
  } = useAuth();

  const [step, setStep] = useState<Step>("request");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [popupError, setPopupError] = useState<{
    title: string;
    message: string;
    hint?: string;
    details?: string;
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [shakingField, setShakingField] = useState<string | null>(null);
  const exchangedCodeRef = useRef<string | null>(null);

  // Detect when user clicks the reset link in their email
  useEffect(() => {
    if (!supabase) return;

    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setStep("password");
        setNotice("Identity verified from reset link. Please enter your new password.");
      }
    });

    if (typeof window !== "undefined") {
      queueMicrotask(() => {
        const hash = window.location.hash;
        const search = window.location.search;
        const params = new URLSearchParams(search);
        const code = params.get("code");

        if (code && exchangedCodeRef.current !== code) {
          exchangedCodeRef.current = code;
          void (async () => {
            const { data: sessionData } = await supabase.auth.getSession();
            if (!sessionData.session) {
              const { error: exchangeError } =
                await supabase.auth.exchangeCodeForSession(code);
              if (exchangeError) {
                setError(
                  "This reset link is invalid or has expired. Please request a new password reset link."
                );
                setNotice(null);
                setStep("request");
                return;
              }
            }
            setStep("password");
            setNotice(
              "Identity verified from reset link. Please enter your new password."
            );
          })();
        } else if (
          hash.includes("type=recovery") ||
          search.includes("type=recovery")
        ) {
          setStep("password");
          setNotice("Identity verified from reset link. Please enter your new password.");
        }
      });
    }

    return () => {
      listener?.subscription.unsubscribe();
    };
  }, [supabase]);

  const triggerShake = (field: string) => {
    setShakingField(field);
    setTimeout(() => setShakingField(null), 400);
  };

  const handleSendResetLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError("Please enter your university email address.");
      triggerShake("email");
      return;
    }

    setIsSubmitting(true);
    const result = await requestPasswordReset(cleanEmail);
    setIsSubmitting(false);

    if (!result.ok) {
      const errMessage =
        result.error ?? "Unable to send a reset link. Please verify your email.";
      setError(errMessage);
      setPopupError({
        title: "Password Reset Request Failed",
        message: errMessage,
        hint: isNativePlatform()
          ? `Make sure ${getHostedSiteUrl()}/forgot-password is added in Supabase Dashboard → Authentication → URL Configuration → Redirect URLs, and check your internet connection.`
          : "Check your internet connection and verify that your site redirect URL is configured in Supabase Authentication settings.",
      });
      triggerShake("email");
      return;
    }

    setError(null);
    setStep("sent");
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      triggerShake("password");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      triggerShake("confirmPassword");
      return;
    }

    setIsSubmitting(true);
    const result = await completePasswordReset(password);

    if (!result.ok) {
      setError(result.error ?? "Unable to reset your password.");
      setIsSubmitting(false);
      triggerShake("password");
    } else {
      setIsSuccess(true);
      setTimeout(() => {
        goToScreen("login");
      }, 800);
    }
  };

  // State 2: Reset Link Sent Confirmation
  if (step === "sent") {
    return (
      <AuthShell
        eyebrow="Check Your Inbox"
        title="Reset link sent"
        subtitle="We will send a link to your email to reset your password."
        formWidth="sm"
        footer={
          <span>
            Remember your password?{" "}
            <button
              type="button"
              onClick={() => goToScreen("login")}
              className="font-bold text-[#7C1D26] hover:underline cursor-pointer whitespace-nowrap"
            >
              Sign in
            </button>
          </span>
        }
      >
        <div className="space-y-6 py-2 animate-in fade-in duration-200">
          <div className="w-16 h-16 mx-auto rounded-3xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 shadow-xs">
            <CheckCircle2 className="w-8 h-8" />
          </div>

          <div className="space-y-1.5 text-center">
            <h3 className="text-lg font-black text-zinc-950">
              Check Your University Email
            </h3>
            <p className="text-sm text-zinc-600 max-w-sm mx-auto leading-relaxed">
              We have sent a password reset link to{" "}
              <span className="font-semibold text-zinc-900">{email.trim()}</span>. Click the link in your email to choose a new password.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-zinc-50 border border-zinc-200 text-xs text-zinc-600 space-y-2">
            <div className="flex items-center gap-1.5 font-bold text-zinc-900">
              <Mail className="w-4 h-4 text-[#7C1D26]" />
              <span>Next Steps:</span>
            </div>
            <ol className="list-decimal list-inside space-y-1.5 pl-1 text-[11px] text-zinc-500">
              <li>Open your University of Bohol inbox.</li>
              <li>Click the password reset link inside the email.</li>
              <li>Enter your new password to regain access to your account.</li>
            </ol>
          </div>

          <div className="space-y-2 pt-1">
            <button
              type="button"
              onClick={() => goToScreen("login")}
              className="w-full flex items-center justify-center gap-2 h-12 px-6 rounded-2xl bg-[#7C1D26] hover:bg-[#5E141B] text-white text-sm font-bold shadow-md shadow-[#7C1D26]/20 transition cursor-pointer whitespace-nowrap"
            >
              <span>Return to Sign In</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                setStep("request");
                setError(null);
              }}
              className="w-full flex items-center justify-center gap-1.5 text-xs font-semibold text-zinc-400 hover:text-zinc-700 transition cursor-pointer pt-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Use a different email</span>
            </button>
          </div>
        </div>
      </AuthShell>
    );
  }

  // State 3: Enter New Password (when link in email was clicked)
  if (step === "password") {
    return (
      <AuthShell
        eyebrow="Account Recovery"
        title="Set new password"
        subtitle="Create a new password for your university account."
        formWidth="sm"
        footer={
          <button
            type="button"
            onClick={() => goToScreen("login")}
            className="font-bold text-[#7C1D26] hover:underline cursor-pointer whitespace-nowrap text-sm"
          >
            Return to sign in
          </button>
        }
      >
        <form onSubmit={handleResetPassword} noValidate className="space-y-4">
          <AuthErrorBanner message={error} />

          {notice && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium animate-in fade-in">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          <AuthField
            label="New Password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="Min. 8 characters"
            icon={<Lock className="w-5 h-5" />}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            isShaking={shakingField === "password"}
            rightElement={
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="p-1.5 text-zinc-400 hover:text-zinc-700 transition cursor-pointer"
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
              >
                {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            }
            required
          />

          <AuthField
            label="Confirm New Password"
            type={showConfirmPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="Re-enter new password"
            icon={<Lock className="w-5 h-5" />}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            isShaking={shakingField === "confirmPassword"}
            rightElement={
              <button
                type="button"
                onClick={() => setShowConfirmPassword((v) => !v)}
                className="p-1.5 text-zinc-400 hover:text-zinc-700 transition cursor-pointer"
                aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                aria-pressed={showConfirmPassword}
              >
                {showConfirmPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            }
            required
          />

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
            {isSubmitting && !isSuccess && (
              <span
                className="absolute inset-0 w-1/2 bg-gradient-to-r from-transparent via-white/25 to-transparent pointer-events-none animate-button-sheen"
                aria-hidden="true"
              />
            )}

            <div className="relative h-5 overflow-hidden w-full flex items-center justify-center">
              {isSuccess ? (
                <span className="flex items-center gap-1.5 animate-in slide-in-from-bottom-2 duration-200">
                  <Check className="w-4 h-4 stroke-[2.5]" />
                  <span>Password Updated</span>
                </span>
              ) : isSubmitting ? (
                <span className="flex items-center gap-1.5 animate-in slide-in-from-bottom-2 duration-200">
                  <div className="w-4 h-4 rounded-full border-2 border-white/40 border-t-white animate-spin mr-1" />
                  <span>Updating Password...</span>
                </span>
              ) : (
                <span className="flex items-center gap-1.5 transition-transform duration-200">
                  <span>Save New Password</span>
                  <ArrowRight className="w-4 h-4" />
                </span>
              )}
            </div>
          </button>
        </form>
      </AuthShell>
    );
  }

  // State 1: Default Email Request Form
  return (
    <AuthShell
      eyebrow="Account Recovery"
      title="Forgot password?"
      subtitle="Enter your registered university email and we will send a link to your email to reset your password."
      formWidth="sm"
      footer={
        <span>
          Remember your password?{" "}
          <button
            type="button"
            onClick={() => goToScreen("login")}
            className="font-bold text-[#7C1D26] hover:underline cursor-pointer whitespace-nowrap"
          >
            Sign in
          </button>
        </span>
      }
    >
      <form onSubmit={handleSendResetLink} noValidate className="space-y-4">
        <AuthErrorBanner message={error} />

        <AuthField
          label="University Email"
          type="email"
          autoComplete="email"
          placeholder="you@universityofbohol.edu.ph"
          icon={<Mail className="w-5 h-5" />}
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (error) setError(null);
          }}
          isShaking={shakingField === "email"}
          required
        />

        <button
          type="submit"
          disabled={isSubmitting}
          className={`relative w-full overflow-hidden flex items-center justify-center h-12 px-6 rounded-2xl text-sm font-bold shadow-md transition-all cursor-pointer select-none ${
            isSubmitting
              ? "bg-[#7C1D26] text-white opacity-95 cursor-wait"
              : "bg-[#7C1D26] hover:bg-[#5E141B] text-white shadow-[#7C1D26]/20 active:scale-[0.99]"
          }`}
        >
          {isSubmitting && (
            <span
              className="absolute inset-0 w-1/2 bg-gradient-to-r from-transparent via-white/25 to-transparent pointer-events-none animate-button-sheen"
              aria-hidden="true"
            />
          )}

          <div className="relative h-5 overflow-hidden w-full flex items-center justify-center">
            {isSubmitting ? (
              <span className="flex items-center gap-1.5 animate-in slide-in-from-bottom-2 duration-200">
                <div className="w-4 h-4 rounded-full border-2 border-white/40 border-t-white animate-spin mr-1" />
                <span>Sending Reset Link...</span>
              </span>
            ) : (
              <span className="flex items-center gap-1.5 transition-transform duration-200">
                <span>Send Reset Link</span>
                <ArrowRight className="w-4 h-4" />
              </span>
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={() => goToScreen("login")}
          className="w-full flex items-center justify-center gap-1.5 text-xs font-semibold text-zinc-400 hover:text-zinc-700 transition cursor-pointer pt-2"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to sign in</span>
        </button>
      </form>

      <ActionErrorPopup
        isOpen={Boolean(popupError)}
        title={popupError?.title || "Password Reset Error"}
        message={popupError?.message || "Unable to process password reset."}
        hint={popupError?.hint}
        details={popupError?.details}
        onClose={() => setPopupError(null)}
      />
    </AuthShell>
  );
}

export default AuthOtpResetScreen;
