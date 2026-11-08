"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/features/auth/auth-context";
import { AuthShell, AuthField, AuthErrorBanner } from "./auth-shell";
import {
  DEPARTMENTS,
  UNIVERSITY_DEPARTMENTS,
  isUniversityEmail,
  universityEmailErrorMessage,
  validateStudentNumber,
  UNIVERSITY_EMAIL_DOMAIN,
} from "@/lib/auth/auth-engine";
import {
  Mail,
  Lock,
  User,
  Hash,
  Building2,
  ArrowRight,
  ArrowLeft,
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
} from "lucide-react";

export function AuthRegisterScreen() {
  const router = useRouter();
  const { registerStudent, checkEmailAvailability, goToScreen } = useAuth();

  const [firstName, setFirstName] = useState("");
  const [middleName, setMiddleName] = useState("");
  const [lastName, setLastName] = useState("");
  const [studentNumber, setStudentNumber] = useState("");
  const [email, setEmail] = useState("");
  const [department, setDepartment] = useState<string>(DEPARTMENTS[0]);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [emailConflict, setEmailConflict] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [registrationSuccess, setRegistrationSuccess] = useState(false);
  const [shakingField, setShakingField] = useState<string | null>(null);

  const triggerShake = (field: string) => {
    setShakingField(field);
    setTimeout(() => setShakingField(null), 400);
  };

  // Debounced email availability check
  useEffect(() => {
    const clean = email.trim().toLowerCase();
    if (!clean || !isUniversityEmail(clean)) {
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      const isAvailable = await checkEmailAvailability(clean);
      if (!cancelled) {
        setEmailConflict(!isAvailable);
      }
    }, 600);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [email, checkEmailAvailability]);

  const handleEmailBlur = async () => {
    const clean = email.trim().toLowerCase();
    if (clean && isUniversityEmail(clean)) {
      const isAvailable = await checkEmailAvailability(clean);
      setEmailConflict(!isAvailable);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!firstName.trim()) {
      setError("Please enter your first name.");
      triggerShake("firstName");
      return;
    }
    if (!lastName.trim()) {
      setError("Please enter your last name.");
      triggerShake("lastName");
      return;
    }
    if (!validateStudentNumber(studentNumber)) {
      setError("Please enter your student number.");
      triggerShake("studentNumber");
      return;
    }
    if (!isUniversityEmail(email)) {
      setError(universityEmailErrorMessage());
      triggerShake("email");
      return;
    }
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

    if (emailConflict) {
      setError("This university email is already registered. Please sign in or reset your password.");
      triggerShake("email");
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const isAvailable = await checkEmailAvailability(email.trim());
      if (!isAvailable) {
        setEmailConflict(true);
        setError("This university email is already registered. Please sign in or reset your password.");
        setIsSubmitting(false);
        triggerShake("email");
        return;
      }

      const result = await registerStudent({
        firstName: firstName.trim(),
        middleName: middleName.trim() || undefined,
        lastName: lastName.trim(),
        studentNumber: studentNumber.trim(),
        email: email.trim(),
        password,
        department,
      });

      if (!result.ok) {
        setError(result.error ?? "Unable to create your account.");
        if (
          result.error?.toLowerCase().includes("already exists") ||
          result.error?.toLowerCase().includes("already registered")
        ) {
          setEmailConflict(true);
          triggerShake("email");
        }
        setIsSubmitting(false);
        return;
      }

      if (result.requiresEmailConfirmation) {
        setRegistrationSuccess(true);
        setIsSubmitting(false);
      } else {
        router.push("/student");
      }
    } catch (err: unknown) {
      setError(
        (err as { message?: string })?.message ||
        (err instanceof Error ? err.message : "An unexpected error occurred during registration.")
      );
      setIsSubmitting(false);
    }
  };

  if (registrationSuccess) {
    return (
      <AuthShell
        eyebrow="Registration Complete"
        title="Check your inbox"
        subtitle="Your student account has been created."
        formWidth="md"
        footer={
          <span>
            Ready to sign in?{" "}
            <button
              type="button"
              onClick={() => goToScreen("login")}
              className="font-bold text-[#7C1D26] hover:underline cursor-pointer whitespace-nowrap"
            >
              Sign in now
            </button>
          </span>
        }
      >
        <div className="space-y-6 text-center py-2 animate-in fade-in duration-200">
          <div className="w-16 h-16 mx-auto rounded-3xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 shadow-xs">
            <CheckCircle2 className="w-8 h-8" />
          </div>

          <div className="space-y-1.5">
            <h3 className="text-lg font-black text-zinc-950">
              Account Created Successfully!
            </h3>
            <p className="text-xs text-zinc-600 max-w-sm mx-auto leading-relaxed">
              We sent a verification link to{" "}
              <span className="font-semibold text-zinc-900">{email.trim()}</span>.
              Please confirm your email before signing in.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-zinc-50 border border-zinc-200 text-xs text-zinc-600 text-left space-y-2">
            <div className="flex items-center gap-1.5 font-bold text-zinc-900">
              <Mail className="w-4 h-4 text-[#7C1D26]" />
              <span>Next Steps:</span>
            </div>
            <ol className="list-decimal list-inside space-y-1.5 pl-1 text-[11px] text-zinc-500">
              <li>Open your University of Bohol inbox.</li>
              <li>Click the confirmation link to activate your student account.</li>
              <li>Return here and sign in with your email and password.</li>
            </ol>
          </div>

          <button
            type="button"
            onClick={() => goToScreen("login")}
            className="w-full flex items-center justify-center gap-2 h-12 px-6 rounded-2xl bg-[#7C1D26] hover:bg-[#5E141B] text-white text-sm font-bold shadow-md shadow-[#7C1D26]/20 transition cursor-pointer whitespace-nowrap"
          >
            <span>Proceed to Sign In</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      eyebrow="Student Registration"
      title="Create your account"
      subtitle="Register with your university details. Faculty accounts are provisioned by administration."
      formWidth="md"
      footer={
        <span>
          Already registered?{" "}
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
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <AuthErrorBanner message={error} />

        {/* Name Fields (Two-Column on sm+) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <AuthField
            label="First Name *"
            placeholder="Sofia"
            icon={<User className="w-5 h-5" />}
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            isShaking={shakingField === "firstName"}
            required
          />
          <AuthField
            label="Last Name *"
            placeholder="Aquino"
            icon={<User className="w-5 h-5" />}
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            isShaking={shakingField === "lastName"}
            required
          />
        </div>

        {/* Middle Name & Student Number */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div>
            <AuthField
              label="Middle Name"
              placeholder="B."
              value={middleName}
              onChange={(e) => setMiddleName(e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <AuthField
              label="Student Number *"
              placeholder="e.g. 2024-10492"
              icon={<Hash className="w-5 h-5" />}
              value={studentNumber}
              onChange={(e) => setStudentNumber(e.target.value)}
              isShaking={shakingField === "studentNumber"}
              required
            />
          </div>
        </div>

        {/* University Email */}
        <div className="space-y-2">
          <AuthField
            label="University Email *"
            type="email"
            autoComplete="email"
            placeholder={`you@${UNIVERSITY_EMAIL_DOMAIN}`}
            hint={`Must end with @${UNIVERSITY_EMAIL_DOMAIN}`}
            icon={<Mail className="w-5 h-5" />}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (emailConflict) setEmailConflict(false);
            }}
            onBlur={handleEmailBlur}
            isShaking={shakingField === "email"}
            className={emailConflict ? "!border-amber-400 !focus:ring-amber-500 bg-amber-50/20" : ""}
            required
          />

          {emailConflict && (
            <div className="flex items-start justify-between gap-3 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs animate-in fade-in">
              <div className="flex items-start gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="font-bold">Email already registered</p>
                  <p className="text-[11px] text-amber-800 leading-relaxed mt-0.5">
                    An account with this email already exists. You can sign in directly.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => goToScreen("login")}
                className="px-3.5 py-2 rounded-xl bg-[#7C1D26] hover:bg-[#5E141B] text-white text-xs font-bold shrink-0 transition cursor-pointer shadow-xs whitespace-nowrap self-center"
              >
                Sign In &rarr;
              </button>
            </div>
          )}
        </div>

        {/* Academic Department */}
        <div className="space-y-1.5">
          <label className="block text-[13px] font-bold text-zinc-800">
            Academic Department *
          </label>
          <div className="relative">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none">
              <Building2 className="w-5 h-5" />
            </span>
            <select
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full h-12 pl-11 pr-4 rounded-2xl border border-zinc-200 bg-white text-sm text-zinc-900 focus:outline-none focus:border-[#7C1D26] focus:ring-[1.5px] focus:ring-[#7C1D26] focus:shadow-[0_0_0_4px_rgba(124,29,38,0.12)] transition-all cursor-pointer"
            >
              {UNIVERSITY_DEPARTMENTS.map((d) => (
                <option key={d.code} value={`${d.name}: ${d.code}`}>
                  {d.name} ({d.code})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Passwords */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <AuthField
            label="Password *"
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
            label="Confirm Password *"
            type={showConfirmPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="Re-enter password"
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
        </div>

        {/* Submit Button with Vertical Slide + Sheen */}
        <button
          type="submit"
          disabled={isSubmitting}
          className={`relative w-full overflow-hidden flex items-center justify-center h-12 px-6 mt-2 rounded-2xl text-sm font-bold shadow-md transition-all cursor-pointer select-none ${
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
                <span>Creating Account...</span>
              </span>
            ) : (
              <span className="flex items-center gap-1.5 transition-transform duration-200">
                <span>Create Account</span>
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

export default AuthRegisterScreen;
