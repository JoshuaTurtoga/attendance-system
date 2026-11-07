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
  const [error, setError] = useState<string | null>(null);
  const [emailConflict, setEmailConflict] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [registrationSuccess, setRegistrationSuccess] = useState(false);

  // Debounced email availability check (only triggers if valid university domain to minimize DB load)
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

    if (!validateStudentNumber(studentNumber)) {
      setError("Please enter your student number.");
      return;
    }
    if (!isUniversityEmail(email)) {
      setError(universityEmailErrorMessage());
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    if (emailConflict) {
      setError("This university email is already registered. Please sign in or reset your password.");
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      // Fast final availability check before submitting
      const isAvailable = await checkEmailAvailability(email.trim());
      if (!isAvailable) {
        setEmailConflict(true);
        setError("This university email is already registered. Please sign in or reset your password.");
        setIsSubmitting(false);
        return;
      }

      const result = await registerStudent({
        firstName,
        middleName,
        lastName,
        studentNumber,
        email,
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
        }
        setIsSubmitting(false);
        return;
      }

      // Registration successful!
      if (result.requiresEmailConfirmation) {
        setRegistrationSuccess(true);
        setIsSubmitting(false);
      } else {
        // Active session established - navigate to student hub immediately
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
        title="Check your email"
        subtitle="Your student account has been created."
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
        <div className="space-y-6 text-center py-2">
          <div className="w-16 h-16 mx-auto rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 shadow-xs">
            <CheckCircle2 className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <h3 className="text-lg font-bold text-zinc-900">
              Account Created Successfully!
            </h3>
            <p className="text-xs text-zinc-600 max-w-sm mx-auto leading-relaxed">
              We have sent a verification link to{" "}
              <span className="font-semibold text-zinc-900">{email.trim()}</span>.
              Please verify your university email before signing in.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-zinc-50 border border-zinc-200 text-xs text-zinc-600 text-left space-y-2">
            <div className="flex items-center gap-1.5 font-semibold text-zinc-800">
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
            className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-[#7C1D26] hover:bg-[#5E141B] text-white text-sm font-bold shadow-md shadow-[#7C1D26]/20 transition cursor-pointer whitespace-nowrap"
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
      title="Create your student account"
      subtitle="Register with your university details. Faculty accounts are provisioned by the administration."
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
      <form onSubmit={handleSubmit} className="space-y-4">
        <AuthErrorBanner message={error} />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <AuthField
            label="First Name"
            placeholder="Sofia"
            icon={<User className="w-4 h-4" />}
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            required
          />
          <AuthField
            label="Last Name"
            placeholder="Aquino"
            icon={<User className="w-4 h-4" />}
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            required
          />
        </div>

        <AuthField
          label="Middle Name (optional)"
          placeholder="B."
          value={middleName}
          onChange={(e) => setMiddleName(e.target.value)}
        />

        <AuthField
          label="Student Number"
          placeholder="e.g. 2024-10492 or 2410492"
          icon={<Hash className="w-4 h-4" />}
          value={studentNumber}
          onChange={(e) => setStudentNumber(e.target.value)}
          required
        />

        <div className="space-y-2">
          <AuthField
            label="University Email"
            type="email"
            autoComplete="email"
            placeholder={`you@${UNIVERSITY_EMAIL_DOMAIN}`}
            hint={`Must end with @${UNIVERSITY_EMAIL_DOMAIN}`}
            icon={<Mail className="w-4 h-4" />}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (emailConflict) setEmailConflict(false);
            }}
            onBlur={handleEmailBlur}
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
                    An account with this university email already exists in the system. You can sign in directly or recover your account password.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => goToScreen("login")}
                className="px-3 py-1.5 rounded-xl bg-[#7C1D26] hover:bg-[#5E141B] text-white text-xs font-bold shrink-0 transition cursor-pointer shadow-xs whitespace-nowrap self-center"
              >
                Sign In &rarr;
              </button>
            </div>
          )}
        </div>

        <label className="block">
          <span className="block text-xs font-semibold text-zinc-700 mb-1.5 whitespace-nowrap">
            Academic Department
          </span>
          <div className="relative">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none">
              <Building2 className="w-4 h-4" />
            </span>
            <select
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-zinc-200 bg-white text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-[#7C1D26] focus:border-transparent transition cursor-pointer"
            >
              {UNIVERSITY_DEPARTMENTS.map((d) => (
                <option key={d.code} value={`${d.name}: ${d.code}`}>
                  {d.name} ({d.code})
                </option>
              ))}
            </select>
          </div>
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <AuthField
            label="Password"
            type="password"
            autoComplete="new-password"
            placeholder="Min. 8 characters"
            icon={<Lock className="w-4 h-4" />}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <AuthField
            label="Confirm Password"
            type="password"
            autoComplete="new-password"
            placeholder="Re-enter password"
            icon={<Lock className="w-4 h-4" />}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
          />
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-[#7C1D26] hover:bg-[#5E141B] text-white text-sm font-bold shadow-md shadow-[#7C1D26]/20 transition cursor-pointer whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {isSubmitting ? "Creating Account..." : "Create Account"}
          <ArrowRight className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => goToScreen("landing")}
          className="w-full flex items-center justify-center gap-1.5 text-xs font-semibold text-zinc-500 hover:text-zinc-800 transition cursor-pointer whitespace-nowrap"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to home
        </button>
      </form>
    </AuthShell>
  );
}

export default AuthRegisterScreen;
