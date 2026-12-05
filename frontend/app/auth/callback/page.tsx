"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { INTENDED_ROLE_STORAGE_KEY } from "@/components/auth/RoleLoginView";
import { BrandLogo } from "@/components/shared/BrandLogo";
import { Card, CardContent } from "@/components/ui/card";
import { type Role } from "@/lib/client/contract";
import {
  ROLE_HOME_ROUTE,
  ROLE_LABELS,
  ROLE_LOGIN_ROUTE,
} from "@/lib/client/navigation";
import {
  completeRoleOnboarding,
  type PublicRole,
  resolveRoleFromSupabaseSession,
} from "@/lib/client/session";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

// Deduplicate PKCE code exchanges across React 19 StrictMode double-invocations
const exchangeInFlight = new Map<string, Promise<void>>();

async function exchangeCodeOnce(code: string): Promise<void> {
  const existing = exchangeInFlight.get(code);
  if (existing) {
    return existing;
  }

  const promise = (async () => {
    const supabase = getSupabaseBrowserClient();
    const { data: current } = await supabase.auth.getSession();
    if (current.session) {
      return;
    }

    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      throw new Error(error.message);
    }
  })();

  exchangeInFlight.set(code, promise);
  return promise;
}

function isRole(value: string | null): value is Role {
  return (
    value === "CITIZEN" ||
    value === "CONTRACTOR" ||
    value === "OFFICER" ||
    value === "ADMIN"
  );
}

function isPublicRole(value: Role | null): value is PublicRole {
  return value === "CITIZEN" || value === "CONTRACTOR" || value === "OFFICER";
}

function AuthCallbackInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [backHref, setBackHref] = React.useState<string>("/login");

  React.useEffect(() => {
    let active = true;

    async function handleCallback() {
      const intendedRaw =
        typeof window !== "undefined"
          ? window.sessionStorage.getItem(INTENDED_ROLE_STORAGE_KEY)
          : null;
      const intendedRole = isRole(intendedRaw) ? intendedRaw : null;

      if (intendedRole) {
        setBackHref(ROLE_LOGIN_ROUTE[intendedRole]);
      }

      const oauthError = searchParams.get("error");
      const oauthErrorDescription = searchParams.get("error_description");
      if (oauthError) {
        const msg = oauthErrorDescription || oauthError;
        const target = intendedRole ? ROLE_LOGIN_ROUTE[intendedRole] : "/login";
        const sep = target.includes("?") ? "&" : "?";
        router.replace(`${target}${sep}error=${encodeURIComponent(msg)}`);
        return;
      }

      try {
        const supabase = getSupabaseBrowserClient();
        const code = searchParams.get("code");

        if (code) {
          await exchangeCodeOnce(code);
        } else {
          const { data, error: sessionErr } = await supabase.auth.getSession();
          if (sessionErr) {
            throw new Error(sessionErr.message);
          }
          if (!data.session) {
            throw new Error("Google login did not return a valid session.");
          }
        }

        const verified = isPublicRole(intendedRole)
          ? await completeRoleOnboarding(intendedRole)
          : await resolveRoleFromSupabaseSession();

        if (!active) {
          return;
        }

        if (typeof window !== "undefined") {
          window.sessionStorage.removeItem(INTENDED_ROLE_STORAGE_KEY);
        }

        if (intendedRole && verified.role !== intendedRole) {
          const mismatchMsg = `Your verified account role is "${ROLE_LABELS[verified.role]}", not "${ROLE_LABELS[intendedRole]}".`;
          const target = ROLE_LOGIN_ROUTE[intendedRole];
          const sep = target.includes("?") ? "&" : "?";
          router.replace(`${target}${sep}error=${encodeURIComponent(mismatchMsg)}`);
          return;
        }

        router.replace(ROLE_HOME_ROUTE[verified.role]);
      } catch (err) {
        if (!active) {
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : "Google sign-in could not be verified.";
        if (intendedRole) {
          const target = ROLE_LOGIN_ROUTE[intendedRole];
          const sep = target.includes("?") ? "&" : "?";
          router.replace(`${target}${sep}error=${encodeURIComponent(message)}`);
          return;
        }
        setErrorMessage(message);
      }
    }

    void handleCallback();

    return () => {
      active = false;
    };
  }, [router, searchParams]);

  if (errorMessage) {
    return (
      <main className="mx-auto flex min-h-[calc(100vh-2rem)] max-w-md items-center px-4">
        <Card className="w-full border-status-red-border">
          <CardContent className="flex flex-col items-center p-8 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-status-red-bg text-status-red-fg">
              <ShieldAlert className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="font-heading text-lg font-semibold text-foreground">
              Google Sign-In Failed
            </h1>
            <p className="mt-2 text-sm text-foreground-secondary">
              {errorMessage}
            </p>
            <button
              type="button"
              onClick={() => router.replace(backHref)}
              className="mt-5 inline-flex h-10 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-white"
            >
              Back to Sign in
            </button>
          </CardContent>
        </Card>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md items-center px-4">
      <Card className="w-full">
        <CardContent className="flex flex-col items-center space-y-4 p-8 text-center">
          <BrandLogo />
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary-soft text-primary">
            <ShieldCheck className="h-5 w-5 animate-pulse" aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-heading text-base font-bold text-foreground">
              Verifying account permissions
            </h1>
            <p className="mt-1 text-xs text-foreground-secondary">
              Checking your verified portal role and workspace access...
            </p>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}

export default function AuthCallbackPage() {
  return (
    <React.Suspense
      fallback={
        <main className="mx-auto flex min-h-screen max-w-md items-center px-4">
          <Card className="w-full">
            <CardContent className="p-8 text-center text-sm text-foreground-secondary">
              Loading sign-in session...
            </CardContent>
          </Card>
        </main>
      }
    >
      <AuthCallbackInner />
    </React.Suspense>
  );
}
