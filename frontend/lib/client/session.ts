"use client";

import * as React from "react";
import { USE_MOCKS_MASTER } from "@/lib/client/api-config";
import { type Role } from "@/lib/client/contract";
import { ROLE_LABELS } from "@/lib/client/navigation";
import {
  getSupabaseBrowserClient,
  signInWithGoogle as startGoogleOAuth,
} from "@/lib/supabase/client";

const MOCK_ROLE_KEY = "nagarpramaan_mock_role";
const MOCK_AUTH_KEY = "nagarpramaan_mock_signed_in";
const SESSION_CHANGE_EVENT = "nagarpramaan:session-change";

export type PublicRole = "CITIZEN" | "CONTRACTOR" | "OFFICER";

export type SignUpResult =
  | { status: "signed_in"; role: Role }
  | { status: "confirm_email"; message: string };

export interface UserProfile {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
  role: Role;
  ward_id: string | null;
  approved: boolean;
  created_at: string;
  updated_at?: string;
}

export interface SessionState {
  role: Role | null;
  displayName: string | null;
  profile: UserProfile | null;
  provider: string | null;
  isLoading: boolean;
  isSignedOut: boolean;
  refreshProfile: () => Promise<void>;
  signInWithPassword: (
    email: string,
    password: string,
    intendedRole?: PublicRole,
  ) => Promise<Role>;
  signUpWithPassword: (
    email: string,
    password: string,
    fullName: string,
    intendedRole: PublicRole,
  ) => Promise<SignUpResult>;
  signInWithGoogle: () => Promise<void>;
  signInAsMockRole: (role: Role) => void;
  signOut: () => Promise<void>;
}

function isValidRole(value: unknown): value is Role {
  return (
    value === "CITIZEN" ||
    value === "CONTRACTOR" ||
    value === "OFFICER" ||
    value === "ADMIN"
  );
}

/**
 * Verifies the active Supabase session against the NagarPramaan backend (`/api/auth/me`)
 * and returns the database-verified role and display name.
 */
async function parseAuthProfileResponse(response: Response): Promise<{
  role: Role;
  displayName: string | null;
  profile: UserProfile;
  provider: string | null;
}> {
  const data = (await response.json()) as {
    user?: { email?: string | null; provider?: string | null };
    profile?: UserProfile & { role?: unknown };
  };

  if (!data?.profile || !isValidRole(data.profile.role)) {
    throw new Error("Invalid role returned by backend");
  }

  return {
    role: data.profile.role,
    displayName:
      data.profile.full_name ?? data.profile.email ?? data.user?.email ?? null,
    profile: data.profile,
    provider: data.user?.provider ?? null,
  };
}

export async function resolveRoleFromSupabaseSession(): Promise<{
  role: Role;
  displayName: string | null;
  profile: UserProfile;
  provider: string | null;
}> {
  const supabase = getSupabaseBrowserClient();
  const { data: sessionData, error: sessionError } =
    await supabase.auth.getSession();

  if (sessionError) {
    throw new Error(sessionError.message);
  }

  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    throw new Error("No active session");
  }

  const response = await fetch("/api/auth/me", {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    let message = "Unable to verify session with backend";
    try {
      const body = (await response.json()) as { error?: string };
      if (body?.error) {
        message = body.error;
      }
    } catch {
      // ignore parse failure
    }
    throw new Error(message);
  }

  return parseAuthProfileResponse(response);
}

/**
 * Finalizes onboarding for Citizen, Contractor, or verified official-domain Ward Officer
 * via `POST /api/auth/onboard`. Never grants ADMIN.
 */
export async function completeRoleOnboarding(
  intendedRole: PublicRole,
  fullName?: string,
): Promise<{
  role: Role;
  displayName: string | null;
  profile: UserProfile;
  provider: string | null;
}> {
  const supabase = getSupabaseBrowserClient();
  const { data: sessionData, error: sessionError } =
    await supabase.auth.getSession();

  if (sessionError) {
    throw new Error(sessionError.message);
  }

  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    throw new Error("No active session");
  }

  const response = await fetch("/api/auth/onboard", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      intended_role: intendedRole,
      ...(fullName?.trim() ? { full_name: fullName.trim() } : {}),
    }),
  });

  if (!response.ok) {
    let message = "Unable to assign role";
    try {
      const body = (await response.json()) as { error?: string };
      if (body?.error) {
        message = body.error;
      }
    } catch {
      // ignore parse failure
    }
    throw new Error(message);
  }

  return parseAuthProfileResponse(response);
}

function readMockSession(): { role: Role | null; isSignedOut: boolean } {
  if (typeof window === "undefined") {
    return { role: null, isSignedOut: true };
  }
  const signedIn = window.sessionStorage.getItem(MOCK_AUTH_KEY) === "true";
  const storedRole = window.sessionStorage.getItem(MOCK_ROLE_KEY);
  if (!signedIn || !isValidRole(storedRole)) {
    return { role: null, isSignedOut: true };
  }
  return { role: storedRole, isSignedOut: false };
}

function notifySessionChange() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(SESSION_CHANGE_EVENT));
  }
}

export function useSession(): SessionState {
  const [role, setRole] = React.useState<Role | null>(null);
  const [displayName, setDisplayName] = React.useState<string | null>(null);
  const [profile, setProfile] = React.useState<UserProfile | null>(null);
  const [provider, setProvider] = React.useState<string | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);

  const sync = React.useCallback(async () => {
    if (USE_MOCKS_MASTER) {
      const mock = readMockSession();
      setRole(mock.role);
      setDisplayName(mock.role ? `Demo ${ROLE_LABELS[mock.role]}` : null);
      setProfile(
        mock.role
          ? {
              id: `mock-${mock.role.toLowerCase()}`,
              email: `${mock.role.toLowerCase()}@demo.local`,
              full_name: `Demo ${ROLE_LABELS[mock.role]}`,
              avatar_url: null,
              role: mock.role,
              ward_id: null,
              approved: true,
              created_at: new Date().toISOString(),
            }
          : null,
      );
      setProvider("mock");
      setIsLoading(false);
      return;
    }

    try {
      const real = await resolveRoleFromSupabaseSession();
      setRole(real.role);
      setDisplayName(real.displayName);
      setProfile(real.profile);
      setProvider(real.provider);
    } catch {
      setRole(null);
      setDisplayName(null);
      setProfile(null);
      setProvider(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void sync();
    const handler = () => {
      void sync();
    };
    window.addEventListener(SESSION_CHANGE_EVENT, handler);
    window.addEventListener("storage", handler);

    let unsubscribeAuth: (() => void) | undefined;
    if (
      !USE_MOCKS_MASTER &&
      process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    ) {
      try {
        const supabase = getSupabaseBrowserClient();
        const { data } = supabase.auth.onAuthStateChange(() => {
          void sync();
        });
        unsubscribeAuth = () => data.subscription.unsubscribe();
      } catch {
        // ignore if env not configured yet
      }
    }

    return () => {
      window.removeEventListener(SESSION_CHANGE_EVENT, handler);
      window.removeEventListener("storage", handler);
      unsubscribeAuth?.();
    };
  }, [sync]);

  const signInAsMockRole = React.useCallback((nextRole: Role) => {
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(MOCK_ROLE_KEY, nextRole);
      window.sessionStorage.setItem(MOCK_AUTH_KEY, "true");
      notifySessionChange();
    }
    setRole(nextRole);
    setDisplayName(`Demo ${ROLE_LABELS[nextRole]}`);
    setIsLoading(false);
  }, []);

  const signInWithPassword = React.useCallback(
    async (
      email: string,
      password: string,
      intendedRole?: PublicRole,
    ): Promise<Role> => {
      if (!email.trim() || !password) {
        throw new Error("Please enter both email and password.");
      }
      if (USE_MOCKS_MASTER) {
        const nextRole: Role = intendedRole ?? "CITIZEN";
        signInAsMockRole(nextRole);
        return nextRole;
      }

      const supabase = getSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        throw new Error(error.message || "Invalid email or password.");
      }

      const real = intendedRole
        ? await completeRoleOnboarding(intendedRole)
        : await resolveRoleFromSupabaseSession();
      setRole(real.role);
      setDisplayName(real.displayName);
      setProfile(real.profile);
      setProvider(real.provider);
      notifySessionChange();
      return real.role;
    },
    [signInAsMockRole],
  );

  const signUpWithPassword = React.useCallback(
    async (
      email: string,
      password: string,
      fullName: string,
      intendedRole: PublicRole,
    ): Promise<SignUpResult> => {
      if (!fullName.trim()) {
        throw new Error("Please enter your full name.");
      }
      if (!email.trim() || password.length < 6) {
        throw new Error("Enter a valid email and a password of at least 6 characters.");
      }

      if (USE_MOCKS_MASTER) {
        signInAsMockRole(intendedRole);
        return { status: "signed_in", role: intendedRole };
      }

      const signupResponse = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
          full_name: fullName.trim(),
          intended_role: intendedRole,
        }),
      });

      if (!signupResponse.ok) {
        let message = "Could not create account.";
        try {
          const body = (await signupResponse.json()) as { error?: string };
          if (body?.error) {
            message = body.error;
          }
        } catch {
          // ignore parse failure
        }
        throw new Error(message);
      }

      const supabase = getSupabaseBrowserClient();
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInErr) {
        throw new Error(signInErr.message || "Account created, please sign in.");
      }

      const real = await resolveRoleFromSupabaseSession();
      setRole(real.role);
      setDisplayName(real.displayName);
      setProfile(real.profile);
      setProvider(real.provider);
      notifySessionChange();
      return { status: "signed_in", role: real.role };
    },
    [signInAsMockRole],
  );

  const signInWithGoogle = React.useCallback(async () => {
    if (USE_MOCKS_MASTER) {
      signInAsMockRole("CITIZEN");
      return;
    }
    await startGoogleOAuth();
  }, [signInAsMockRole]);

  const signOut = React.useCallback(async () => {
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(MOCK_AUTH_KEY);
      window.sessionStorage.removeItem(MOCK_ROLE_KEY);
    }

    if (!USE_MOCKS_MASTER) {
      try {
        const supabase = getSupabaseBrowserClient();
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        if (token) {
          await fetch("/api/auth/logout", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
            },
          });
        }
        await supabase.auth.signOut();
      } catch {
        // Ensure local state still clears cleanly
      }
    }

    notifySessionChange();
    setRole(null);
    setDisplayName(null);
    setProfile(null);
    setProvider(null);
  }, []);

  return {
    role,
    displayName,
    profile,
    provider,
    isLoading,
    isSignedOut: !isLoading && role === null,
    refreshProfile: sync,
    signInWithPassword,
    signUpWithPassword,
    signInWithGoogle,
    signInAsMockRole,
    signOut,
  };
}
