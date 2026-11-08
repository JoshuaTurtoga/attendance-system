"use client";

import React, { useState, useEffect } from "react";
import { useAuth } from "@/features/auth/auth-context";
import { AuthShell, AuthField, AuthErrorBanner } from "./auth-shell";
import { maskEmail, OTP_LENGTH } from "@/lib/auth/auth-engine";
import {
  Mail,
  Lock,
  ShieldCheck,
  KeyRound,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Check,
} from "lucide-react";

type Step = "email" | "otp" | "password";

export function AuthOtpResetScreen() {
  const {
    supabase,
    requestPasswordReset,
    verifyPasswordResetOtp,
    resetPassword,
    completePasswordReset,
    goToScreen,
  } = useAuth();

  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [shakingField, setShakingField] = useState<string | null>(null);

  // Detect when user clicks the reset link in their email
  useEffect(() => {
    if (!supabase) return;

    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setStep("password");
        setNotice("Identity verified from reset link. Please set your new password.");
      }
    });

    if (typeof window !== "undefined") {
      queueMicrotask(() => {
        const hash = window.location.hash;
        const search = window.location.search;
        if (
          hash.includes("type=recovery") ||
          search.includes("type=recovery") ||
          search.includes("code=")
        ) {
          setStep("password");
          setNotice("Identity verified from reset link. Please set your new password.");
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

  const handleRequestOtp = async (e: React.FormEvent) => {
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
      setError(result.error ?? "Unable to send a verification code.");
      triggerShake("email");
      return;
    }

    setError(null);
    setNotice(
      `A password reset email was sent to ${maskEmail(cleanEmail)}. You can enter the 6-digit verification code below or click the reset link in your email.`
    );
    setStep("otp");
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (otp.length < OTP_LENGTH) {
      setError(`Please enter the complete ${OTP_LENGTH}-digit verification code.`);
      triggerShake("otp");
      return;
    }

    setIsSubmitting(true);
    const result = await verifyPasswordResetOtp(email.trim(), otp.trim());
    setIsSubmitting(false);

    if (!result.ok) {
      setError(result.error ?? "Unable to verify the code.");
      triggerShake("otp");
      return;
    }

    setError(null);
    setNotice(null);
    setStep("password");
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
    let result;
    if (otp && email) {
      result = await resetPassword(email.trim(), otp.trim(), password);
    } else {
      result = await completePasswordReset(password);
    }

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

  return (
    <AuthShell
      eyebrow="Account Recovery"
      title="Reset your password"
      subtitle="Verify your identity with a one-time code, then set a new password."
      formWidth="sm"
      footer={
        <button
          type="button"
          onClick={() => goToScreen("login")}
          className="font-bold text-[#7C1D26] hover:underline cursor-pointer whitespace-nowrap"
        >
          Return to sign in
        </button>
      }
    >
      {/* Step Indicator */}
      <div className="flex items-center gap-2 mb-6">
        {(["email", "otp", "password"] as Step[]).map((s, idx) => {
          const order = ["email", "otp", "password"];
          const isDone = order.indexOf(step) > idx;
          const isActive = step === s;
          return (
            <div key={s} className="flex items-center gap-2 flex-1">
              <span
                className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 border transition ${
                  isActive
                    ? "bg-[#7C1D26] text-white border-[#7C1D26]"
                    : isDone
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-white text-zinc-400 border-zinc-200"
                }`}
              >
                {isDone ? <CheckCircle2 className="w-3.5 h-3.5" /> : idx + 1}
              </span>
              {idx < 2 && (
                <span
                  className={`h-0.5 flex-1 rounded-full ${
                    isDone ? "bg-emerald-200" : "bg-zinc-200"
                  }`}
                />
              )}
            </div>
          );
        })}
      </div>

      <AuthErrorBanner message={error} />

      {notice && (
        <div className="mb-4 flex items-start gap-2 p-3 rounded-2xl bg-blue-50 border border-blue-200 text-blue-800 text-xs font-medium animate-in fade-in">
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {/* STEP 1: Enter University Email */}
      {step === "email" && (
        <form onSubmit={handleRequestOtp} noValidate className="space-y-4">
          <AuthField
            label="University Email"
            type="email"
            autoComplete="email"
            placeholder="you@universityofbohol.edu.ph"
            icon={<Mail className="w-5 h-5" />}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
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
                  <span>Sending Code...</span>
                </span>
              ) : (
                <span className="flex items-center gap-1.5 transition-transform duration-200">
                  <span>Send Verification Code</span>
                  <ArrowRight className="w-4 h-4" />
                </span>
              )}
            </div>
          </button>
        </form>
      )}

      {/* STEP 2: Verify OTP Code */}
      {step === "otp" && (
        <form onSubmit={handleVerifyOtp} noValidate className="space-y-4">
          <AuthField
            label="Verification Code"
            inputMode="numeric"
            maxLength={OTP_LENGTH}
            placeholder={"0".repeat(OTP_LENGTH)}
            icon={<KeyRound className="w-5 h-5" />}
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
            isShaking={shakingField === "otp"}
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
                  <span>Verifying Code...</span>
                </span>
              ) : (
                <span className="flex items-center gap-1.5 transition-transform duration-200">
                  <span>Verify Code</span>
                  <ArrowRight className="w-4 h-4" />
                </span>
              )}
            </div>
          </button>

          <div className="p-3 rounded-2xl bg-zinc-50 border border-zinc-200 text-center">
            <p className="text-xs text-zinc-500 leading-relaxed">
              Received a reset link in your email? Click the link directly to choose a new password without typing a code.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setStep("email");
              setOtp("");
              setNotice(null);
              setError(null);
            }}
            className="w-full flex items-center justify-center gap-1.5 text-xs font-semibold text-zinc-400 hover:text-zinc-700 transition cursor-pointer pt-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Use a different email</span>
          </button>
        </form>
      )}

      {/* STEP 3: Set New Password */}
      {step === "password" && (
        <form onSubmit={handleResetPassword} noValidate className="space-y-4">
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
                  <span>Set New Password</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              )}
            </div>
          </button>
        </form>
      )}
    </AuthShell>
  );
}

export default AuthOtpResetScreen;
