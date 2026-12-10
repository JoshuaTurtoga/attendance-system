"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Role, UserProfile } from "@/types";
import { getAvailableViews, switchActiveView } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/client";
import { ensureFreshSupabaseSession } from "@/lib/supabase/session-guard";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import {
  fetchProfile,
  setActiveView as persistActiveView,
  checkEmailRegistered,
} from "@/lib/data/profiles";
import { getRoleDefaultRoute } from "@/lib/routing/routes";
import { getAuthRedirectUrl } from "@/lib/mobile/capacitor";
import {
  getCachedUserProfile,
  setCachedUserProfile,
  clearCachedUserProfile,
  appCache,
} from "@/lib/cache/data-cache";
import {
  isUniversityEmail,
  normalizeEmail,
  universityEmailErrorMessage,
  validateEmail,
  validatePassword,
  friendlyAuthError,
  type AuthScreen,
} from "@/lib/auth/auth-engine";

export interface StudentRegistrationInput {
  firstName: string;
  middleName?: string;
  lastName: string;
  studentNumber: string;
  email: string;
  password: string;
  department: string;
}

export interface AuthResult {
  ok: boolean;
  error?: string;
  requiresEmailConfirmation?: boolean;
  role?: Role;
}

interface AuthContextType {
  supabase: SupabaseClient | null;
  isConfigured: boolean;
  isLoading: boolean;
  currentUser: UserProfile | null;
  activeView: Role;
  availableViews: Role[];
  isAuthenticated: boolean;
  checkEmailAvailability: (email: string) => Promise<boolean>;

  authScreen: AuthScreen;
  authNotice: string | null;
  goToScreen: (screen: AuthScreen) => void;
  clearNotice: () => void;

  switchView: (view: Role) => void;
  signIn: (
    email: string,
    password: string,
    keepSignedIn?: boolean
  ) => Promise<AuthResult>;
  signOut: () => Promise<void>;
  registerStudent: (input: StudentRegistrationInput) => Promise<AuthResult>;
  requestPasswordReset: (email: string) => Promise<AuthResult>;
  verifyPasswordResetOtp: (email: string, code: string) => Promise<AuthResult>;
  resetPassword: (
    email: string,
    code: string,
    newPassword: string
  ) => Promise<AuthResult>;
  completePasswordReset: (newPassword: string) => Promise<AuthResult>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function isSameUserProfile(
  a: UserProfile | null,
  b: UserProfile | null
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.email === b.email &&
    a.firstName === b.firstName &&
    a.middleName === b.middleName &&
    a.lastName === b.lastName &&
    a.activeView === b.activeView &&
    a.department === b.department &&
    a.studentNumber === b.studentNumber &&
    a.avatarUrl === b.avatarUrl &&
    a.ubIdUrl === b.ubIdUrl &&
    a.isSuspended === b.isSuspended &&
    a.mustResetPassword === b.mustResetPassword &&
    a.roles.join(",") === b.roles.join(",")
  );
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const configured = isSupabaseConfigured();

  const [isLoading, setIsLoading] = useState(Boolean(configured && supabase));
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [activeView, setActiveView] = useState<Role>("student");
  const [authScreen, setAuthScreen] = useState<AuthScreen>("landing");
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const hydrateProfile = useCallback(
    async (client: SupabaseClient, userId: string): Promise<UserProfile | null> => {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return null;
      }
      // The profile row is created by a DB trigger on sign-up; retry briefly
      // so a brand-new account is not shown as missing.
      for (let attempt = 0; attempt < 3; attempt++) {
        const profile = await fetchProfile(client, userId);
        if (profile) {
          try {
            const { data } = await client.auth.getUser();
            if (data?.user?.user_metadata?.must_reset_password !== undefined) {
              profile.mustResetPassword = Boolean(data.user.user_metadata.must_reset_password);
            }
          } catch {
            // non-fatal
          }
          return profile;
        }
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
      return null;
    },
    []
  );

  useEffect(() => {
    if (!supabase) return;

    let cancelled = false;

    const applyProfile = (profile: UserProfile | null) => {
      if (cancelled) return;
      setCurrentUser((prev) =>
        isSameUserProfile(prev, profile) ? prev : profile
      );
      if (profile) {
        setCachedUserProfile(profile);
        setActiveView(profile.activeView);
      }
    };

    void (async () => {
      const { data } = await supabase.auth.getSession();
      const user = data.session?.user ?? null;
      if (user) {
        // Enforce "Keep me signed in" preference:
        // If user chose NOT to stay signed in (keepPreference === "false")
        // and sessionStorage has been cleared (meaning browser was closed and reopened),
        // we sign out the session immediately to require fresh login.
        if (typeof window !== "undefined") {
          const keepPref = localStorage.getItem("acad_keep_signed_in");
          const sessionActive = sessionStorage.getItem("acad_session_active");
          if (keepPref === "false" && !sessionActive) {
            await supabase.auth.signOut();
            clearCachedUserProfile();
            appCache.clear();
            applyProfile(null);
            if (!cancelled) setIsLoading(false);
            return;
          }
          sessionStorage.setItem("acad_session_active", "true");
        }

        // Fast-boot & offline resilience: display cached profile immediately
        const cached = getCachedUserProfile(user.id);
        if (cached) {
          applyProfile(cached);
        }
        const expiresAtMs = data.session?.expires_at
          ? data.session.expires_at * 1000
          : null;
        if (
          expiresAtMs !== null &&
          expiresAtMs <= Date.now() + 30_000 &&
          (typeof navigator === "undefined" || navigator.onLine !== false)
        ) {
          await ensureFreshSupabaseSession(supabase);
        }
        if (cached && !cancelled) {
          setIsLoading(false);
        }
        try {
          const fresh = await hydrateProfile(supabase, user.id);
          if (fresh) {
            applyProfile(fresh);
          }
        } catch {
          // Keep cached profile if device is offline during startup
        }
      }
      if (!cancelled) setIsLoading(false);
    })();

    const { data: subscription } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (event === "SIGNED_OUT") {
          applyProfile(null);
          return;
        }
        if (!session?.user) {
          if (typeof navigator === "undefined" || navigator.onLine !== false) {
            applyProfile(null);
          }
          return;
        }
        if (event === "TOKEN_REFRESHED" && typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("koalify:sync-complete"));
        }
        const cached = getCachedUserProfile(session.user.id);
        if (cached) {
          applyProfile(cached);
        }
        void hydrateProfile(supabase, session.user.id)
          .then((fresh) => {
            if (fresh) applyProfile(fresh);
          })
          .catch(() => {
            // Preserve cached profile if device is offline
          });
      }
    );

    return () => {
      cancelled = true;
      subscription.subscription.unsubscribe();
    };
  }, [supabase, hydrateProfile]);

  const goToScreen = useCallback(
    (screen: AuthScreen) => {
      setAuthScreen(screen);
      const pathMap: Record<AuthScreen, string> = {
        login: "/login",
        register: "/register",
        forgot: "/forgot-password",
        landing: "/",
      };
      const target = pathMap[screen];
      if (target) {
        router.push(target);
      }
    },
    [router]
  );
  const clearNotice = () => setAuthNotice(null);

  const handleSwitchView = (targetView: Role) => {
    if (!currentUser) return;
    try {
      const validated = switchActiveView(currentUser.roles, targetView);
      const updatedUser: UserProfile = { ...currentUser, activeView: validated };
      setCurrentUser(updatedUser);
      setCachedUserProfile(updatedUser);
      setActiveView(validated);
      if (supabase) {
        void persistActiveView(supabase, currentUser.id, validated);
      }
      const dest = getRoleDefaultRoute(validated);
      router.replace(dest);
    } catch (err) {
      console.error("Failed to switch view:", err);
    }
  };

  const signIn = async (
    email: string,
    password: string,
    keepSignedIn = true
  ): Promise<AuthResult> => {
    if (!supabase) {
      return { ok: false, error: "Supabase is not configured for this deployment." };
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return {
        ok: false,
        error: "You are offline. Connect to the internet to sign in.",
      };
    }
    if (!validateEmail(email)) {
      return { ok: false, error: "Please enter a valid email address." };
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: normalizeEmail(email),
      password,
    });
    if (error) {
      return { ok: false, error: friendlyAuthError(error.message) };
    }

    const userId = data.user?.id;
    if (!userId) {
      return { ok: false, error: "Unable to sign in. Please try again." };
    }

    const profile = await hydrateProfile(supabase, userId);
    if (!profile) {
      await supabase.auth.signOut();
      return {
        ok: false,
        error:
          "Account profile not found in the university database. If you just created this account, ensure a matching record exists in public.profiles with role 'admin'.",
      };
    }

    // Persist "Keep me signed in" settings in browser storage
    if (typeof window !== "undefined") {
      if (keepSignedIn) {
        localStorage.setItem("acad_keep_signed_in", "true");
        localStorage.setItem("acad_keep_email", normalizeEmail(email));
        sessionStorage.setItem("acad_session_active", "true");
      } else {
        localStorage.setItem("acad_keep_signed_in", "false");
        localStorage.removeItem("acad_keep_email");
        sessionStorage.setItem("acad_session_active", "true");
      }
    }

    const resolvedView: Role = profile.activeView ?? "student";
    setCachedUserProfile(profile);
    setCurrentUser(profile);
    setActiveView(resolvedView);
    return { ok: true, role: resolvedView };
  };

  const signOut = async (): Promise<void> => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    if (typeof window !== "undefined") {
      sessionStorage.removeItem("acad_session_active");
      const keepPref = localStorage.getItem("acad_keep_signed_in");
      if (keepPref === "false") {
        localStorage.removeItem("acad_keep_email");
      }
    }
    clearCachedUserProfile();
    appCache.clear();
    setCurrentUser(null);
    setAuthScreen("landing");
    router.replace("/login");
  };

  const checkEmailAvailability = useCallback(
    async (email: string): Promise<boolean> => {
      if (!supabase) return true;
      if (!validateEmail(email) || !isUniversityEmail(email)) return true;
      try {
        const isRegistered = await checkEmailRegistered(supabase, email);
        return !isRegistered;
      } catch {
        return true;
      }
    },
    [supabase]
  );

  const registerStudent = async (
    input: StudentRegistrationInput
  ): Promise<AuthResult> => {
    if (!supabase) {
      return { ok: false, error: "Supabase is not configured for this deployment." };
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return {
        ok: false,
        error: "You are offline. Connect to the internet to create an account.",
      };
    }
    if (!validateEmail(input.email)) {
      return { ok: false, error: "Please enter a valid email address." };
    }
    if (!isUniversityEmail(input.email)) {
      return { ok: false, error: universityEmailErrorMessage() };
    }
    const passwordCheck = validatePassword(input.password);
    if (!passwordCheck.valid) {
      return { ok: false, error: passwordCheck.message };
    }

    const emailNorm = normalizeEmail(input.email);

    // Fast pre-check: prevent registration if the email already exists in profiles
    try {
      const isRegistered = await checkEmailRegistered(supabase, emailNorm);
      if (isRegistered) {
        return {
          ok: false,
          error: "An account with this university email already exists. Please sign in or reset your password.",
        };
      }
    } catch {
      // Continue to Supabase Auth which will enforce uniqueness
    }

    const emailRedirectTo = getAuthRedirectUrl("/login");
    const { data, error } = await supabase.auth.signUp({
      email: emailNorm,
      password: input.password,
      options: {
        ...(emailRedirectTo ? { emailRedirectTo } : {}),
        data: {
          role: "student",
          first_name: input.firstName.trim(),
          middle_name: input.middleName?.trim() ?? "",
          last_name: input.lastName.trim(),
          student_number: input.studentNumber.trim(),
          department: input.department,
        },
      },
    });

    if (error) {
      return { ok: false, error: friendlyAuthError(error.message) };
    }

    // Supabase Auth returns an empty identities array when a user with that email already exists
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return {
        ok: false,
        error: "An account with this university email already exists. Please sign in or reset your password.",
      };
    }

    if (!data.session) {
      setAuthNotice(
        "Account created! Please check your university email to confirm your account, then sign in."
      );
      goToScreen("login");
      return { ok: true, requiresEmailConfirmation: true };
    }

    const profile = await hydrateProfile(supabase, data.session.user.id);
    let resolvedView: Role = "student";
    if (!profile) {
      const fallbackProfile: UserProfile = {
        id: data.session.user.id,
        email: emailNorm,
        firstName: input.firstName.trim(),
        middleName: input.middleName?.trim() || undefined,
        lastName: input.lastName.trim(),
        roles: ["student"],
        activeView: "student",
        department: input.department || undefined,
        studentNumber: input.studentNumber.trim() || undefined,
        isSuspended: false,
        mustResetPassword: false,
        createdAt: new Date().toISOString(),
      };
      setCurrentUser(fallbackProfile);
      setCachedUserProfile(fallbackProfile);
      setActiveView("student");
    } else {
      resolvedView = profile.activeView ?? "student";
      setCurrentUser(profile);
      setCachedUserProfile(profile);
      setActiveView(resolvedView);
    }
    return { ok: true, requiresEmailConfirmation: false, role: resolvedView };
  };

  const requestPasswordReset = async (email: string): Promise<AuthResult> => {
    if (!supabase) {
      return { ok: false, error: "Supabase is not configured for this deployment." };
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return {
        ok: false,
        error: "You are offline. Connect to the internet to request a password reset.",
      };
    }
    if (!validateEmail(email)) {
      return { ok: false, error: "Please enter a valid email address." };
    }
    const redirectTo = getAuthRedirectUrl("/forgot-password");

    const { error } = await supabase.auth.resetPasswordForEmail(
      normalizeEmail(email),
      redirectTo ? { redirectTo } : undefined
    );
    if (error) {
      return { ok: false, error: friendlyAuthError(error.message) };
    }
    return { ok: true };
  };

  const verifyPasswordResetOtp = async (
    email: string,
    code: string
  ): Promise<AuthResult> => {
    if (!supabase) {
      return { ok: false, error: "Supabase is not configured for this deployment." };
    }
    const { error } = await supabase.auth.verifyOtp({
      email: normalizeEmail(email),
      token: code.trim(),
      type: "recovery",
    });
    if (error) {
      return { ok: false, error: "Incorrect or expired verification code." };
    }
    return { ok: true };
  };

  const resetPassword = async (
    email: string,
    code: string,
    newPassword: string
  ): Promise<AuthResult> => {
    if (!supabase) {
      return { ok: false, error: "Supabase is not configured for this deployment." };
    }
    const passwordCheck = validatePassword(newPassword);
    if (!passwordCheck.valid) {
      return { ok: false, error: passwordCheck.message };
    }

    const verification = await verifyPasswordResetOtp(email, code);
    if (!verification.ok) return verification;

    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      return { ok: false, error: friendlyAuthError(error.message) };
    }

    await supabase.auth.signOut();
    setAuthScreen("login");
    setAuthNotice("Password updated. Sign in with your new password.");
    return { ok: true };
  };

  const completePasswordReset = async (newPassword: string): Promise<AuthResult> => {
    if (!supabase) {
      return { ok: false, error: "Supabase is not configured for this deployment." };
    }
    const passwordCheck = validatePassword(newPassword);
    if (!passwordCheck.valid) {
      return { ok: false, error: passwordCheck.message };
    }

    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
        data: { must_reset_password: false },
      });
      if (error) {
        return { ok: false, error: friendlyAuthError(error.message) };
      }

      if (currentUser) {
        try {
          await supabase
            .from("profiles")
            .update({ must_reset_password: false })
            .eq("id", currentUser.id);
        } catch {
          // non-blocking if column not yet added
        }
        setCurrentUser({ ...currentUser, mustResetPassword: false });
      }

      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to update password.",
      };
    }
  };

  const availableViews = currentUser ? getAvailableViews(currentUser.roles) : [];
  const isAuthenticated = currentUser !== null;

  return (
    <AuthContext.Provider
      value={{
        supabase,
        isConfigured: configured,
        isLoading,
        currentUser,
        activeView,
        availableViews,
        isAuthenticated,
        checkEmailAvailability,
        authScreen,
        authNotice,
        goToScreen,
        clearNotice,
        switchView: handleSwitchView,
        signIn,
        signOut,
        registerStudent,
        requestPasswordReset,
        verifyPasswordResetOtp,
        resetPassword,
        completePasswordReset,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
