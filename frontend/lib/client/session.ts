"use client";

import * as React from "react";
import { USE_MOCKS_MASTER } from "@/lib/client/api-config";
import { type Role } from "@/lib/client/contract";
import { ROLE_LABELS } from "@/lib/client/navigation";

const MOCK_ROLE_KEY = "nagarpramaan_mock_role";
const MOCK_AUTH_KEY = "nagarpramaan_mock_signed_in";
const SESSION_CHANGE_EVENT = "nagarpramaan:session-change";

export interface SessionState {
  role: Role | null;
  displayName: string | null;
  isLoading: boolean;
  isSignedOut: boolean;
  signInWithPassword: (email: string, password: string) => Promise<Role>;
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
 * Isolated role lookup for real Supabase sessions (Gap 3).
 * Once Member B delivers `lib/supabase/client.ts` and confirms where the role lives
 * (e.g. `user.app_metadata.role` or a profile lookup), update only this function.
 */
export async function resolveRoleFromSupabaseSession(): Promise<{
  role: Role;
  displayName: string | null;
}> {
  throw new Error(
    "role source not confirmed with backend: lib/supabase/client is not integrated yet",
  );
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
  const [isLoading, setIsLoading] = React.useState(true);

  const sync = React.useCallback(async () => {
    if (USE_MOCKS_MASTER) {
      const mock = readMockSession();
      setRole(mock.role);
      setDisplayName(mock.role ? `Demo ${ROLE_LABELS[mock.role]}` : null);
      setIsLoading(false);
      return;
    }

    try {
      const real = await resolveRoleFromSupabaseSession();
      setRole(real.role);
      setDisplayName(real.displayName);
    } catch {
      setRole(null);
      setDisplayName(null);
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
    return () => {
      window.removeEventListener(SESSION_CHANGE_EVENT, handler);
      window.removeEventListener("storage", handler);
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
    async (email: string, password: string): Promise<Role> => {
      if (!email.trim() || !password) {
        throw new Error("Please enter both email and password.");
      }
      if (USE_MOCKS_MASTER) {
        const lower = email.toLowerCase();
        const inferred: Role = lower.includes("officer")
          ? "OFFICER"
          : lower.includes("contractor")
            ? "CONTRACTOR"
            : lower.includes("admin")
              ? "ADMIN"
              : "CITIZEN";
        signInAsMockRole(inferred);
        return inferred;
      }

      const real = await resolveRoleFromSupabaseSession();
      setRole(real.role);
      setDisplayName(real.displayName);
      return real.role;
    },
    [signInAsMockRole],
  );

  const signOut = React.useCallback(async () => {
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(MOCK_AUTH_KEY);
      window.sessionStorage.removeItem(MOCK_ROLE_KEY);
      notifySessionChange();
    }
    setRole(null);
    setDisplayName(null);
  }, []);

  return {
    role,
    displayName,
    isLoading,
    isSignedOut: !isLoading && role === null,
    signInWithPassword,
    signInAsMockRole,
    signOut,
  };
}
