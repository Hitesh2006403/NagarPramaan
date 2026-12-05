"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { USE_MOCKS_MASTER } from "@/lib/client/api-config";
import { type Role } from "@/lib/client/contract";
import { ROLE_HOME_ROUTE, ROLE_LABELS } from "@/lib/client/navigation";
import { useSession } from "@/lib/client/session";

export const INTENDED_ROLE_STORAGE_KEY = "nagarpramaan_intended_login_role";

interface PortalCopy {
  badge: string;
  heading: string;
  subtitle: string;
  accentNote: string;
  showBackToPortals: boolean;
}

const PORTAL_COPY: Record<Role, PortalCopy> = {
  CITIZEN: {
    badge: "Citizen Portal",
    heading: "Sign in as Citizen",
    subtitle:
      "Report civic issues with live photos, track repair progress, and confirm fixes.",
    accentNote: "New Google accounts are automatically registered as Citizen.",
    showBackToPortals: true,
  },
  CONTRACTOR: {
    badge: "Contractor Portal",
    heading: "Sign in as Contractor",
    subtitle:
      "View assigned ward jobs and upload live BEFORE and AFTER repair evidence.",
    accentNote:
      "Requires Contractor role and administrative approval before accessing jobs.",
    showBackToPortals: true,
  },
  OFFICER: {
    badge: "Ward Officer Portal",
    heading: "Sign in as Ward Officer",
    subtitle:
      "Assign approved contractors, review evidence, and issue final closure decisions.",
    accentNote: "Access is scoped strictly to your assigned municipal ward.",
    showBackToPortals: true,
  },
  ADMIN: {
    badge: "Restricted Administration",
    heading: "Administrator Sign In",
    subtitle:
      "Manage user roles, approve contractors, assign ward officers, and view accountability metrics.",
    accentNote:
      "Authorized administrators only. All role assignments are enforced server-side.",
    showBackToPortals: false,
  },
};

export function RoleLoginView({ portalRole }: { portalRole: Role }) {
  const router = useRouter();
  const {
    role: currentRole,
    isLoading,
    signInWithPassword,
    signInWithGoogle,
    signInAsMockRole,
    signOut,
  } = useSession();

  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [googleSubmitting, setGoogleSubmitting] = React.useState(false);

  const copy = PORTAL_COPY[portalRole];

  React.useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const oauthErr = params.get("error");
      if (oauthErr) {
        setError(oauthErr);
      }
    }
  }, []);

  React.useEffect(() => {
    if (isLoading || !currentRole) {
      return;
    }
    if (currentRole === portalRole) {
      router.replace(ROLE_HOME_ROUTE[currentRole]);
    }
  }, [currentRole, isLoading, portalRole, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const signedInRole = await signInWithPassword(email, password);
      if (signedInRole !== portalRole) {
        setError(
          `This account has role "${ROLE_LABELS[signedInRole]}" and is not authorized for the ${ROLE_LABELS[portalRole]} portal.`,
        );
        return;
      }
      router.replace(ROLE_HOME_ROUTE[signedInRole]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to sign in right now.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setGoogleSubmitting(true);
    try {
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(INTENDED_ROLE_STORAGE_KEY, portalRole);
      }
      await signInWithGoogle();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to start Google sign-in right now.",
      );
      setGoogleSubmitting(false);
    }
  };

  const handleMockRole = () => {
    setError(null);
    signInAsMockRole(portalRole);
    router.replace(ROLE_HOME_ROUTE[portalRole]);
  };

  const signedInMismatch =
    !isLoading && currentRole !== null && currentRole !== portalRole;

  return (
    <main className="mx-auto flex min-h-[calc(100vh-2rem)] max-w-4xl items-center px-4 py-8">
      <div className="grid w-full overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-[var(--shadow-card)] md:grid-cols-2">
        <section className="flex flex-col justify-between bg-primary p-8 text-white">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="font-heading text-lg font-bold">NagarPramaan</span>
            </div>
            <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
              {copy.badge}
            </span>
          </div>

          <div className="my-8 space-y-4">
            <h1 className="font-heading text-2xl font-bold tracking-tight sm:text-3xl">
              Say it. Fix it. Prove it.
            </h1>
            <p className="text-sm leading-relaxed text-white/85">
              {copy.subtitle}
            </p>
            <p className="rounded-xl bg-white/10 px-3.5 py-2.5 text-xs leading-relaxed text-white/90">
              {copy.accentNote}
            </p>
          </div>

          <div className="flex items-center justify-between text-xs text-white/70">
            <span>Civic Complaint Closure Verification</span>
            {copy.showBackToPortals ? (
              <Link
                href="/"
                className="inline-flex items-center gap-1 font-medium text-white hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                All portals
              </Link>
            ) : null}
          </div>
        </section>

        <Card className="rounded-none border-0 shadow-none">
          <CardContent className="flex h-full flex-col justify-center p-8">
            <div className="mb-6">
              <h2 className="font-heading text-xl font-bold text-foreground">
                {copy.heading}
              </h2>
              <p className="mt-1 text-sm text-foreground-secondary">
                Sign in with Google or your registered credentials.
              </p>
            </div>

            {signedInMismatch && currentRole ? (
              <div className="mb-5 space-y-3 rounded-xl border border-status-amber-border bg-status-amber-bg p-4 text-xs text-status-amber-fg">
                <p className="font-medium">
                  You are currently signed in as{" "}
                  <strong>{ROLE_LABELS[currentRole]}</strong>, which cannot access
                  the {ROLE_LABELS[portalRole]} portal.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => router.replace(ROLE_HOME_ROUTE[currentRole])}
                  >
                    Go to {ROLE_LABELS[currentRole]} home
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void signOut()}
                  >
                    Sign out & switch account
                  </Button>
                </div>
              </div>
            ) : null}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="login-email"
                  className="block text-sm font-medium text-foreground"
                >
                  Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 text-sm text-foreground placeholder:text-foreground-muted focus-visible:outline-2 focus-visible:outline-primary"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="login-password"
                  className="block text-sm font-medium text-foreground"
                >
                  Password
                </label>
                <input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 text-sm text-foreground placeholder:text-foreground-muted focus-visible:outline-2 focus-visible:outline-primary"
                />
              </div>

              {error ? (
                <p
                  role="alert"
                  className="rounded-xl border border-status-red-border bg-status-red-bg px-3 py-2 text-xs font-medium text-status-red-fg"
                >
                  {error}
                </p>
              ) : null}

              <Button
                type="submit"
                disabled={submitting || googleSubmitting}
                className="w-full"
              >
                {submitting ? "Signing in..." : "Sign in"}
              </Button>
            </form>

            <div className="mt-4">
              <div className="relative my-4 flex items-center">
                <div className="flex-grow border-t border-border" />
                <span className="mx-3 text-xs uppercase tracking-wider text-foreground-muted">
                  or
                </span>
                <div className="flex-grow border-t border-border" />
              </div>
              <Button
                type="button"
                variant="outline"
                disabled={submitting || googleSubmitting}
                onClick={handleGoogleSignIn}
                className="w-full"
              >
                {googleSubmitting
                  ? "Redirecting to Google..."
                  : "Continue with Google"}
              </Button>
            </div>

            {USE_MOCKS_MASTER ? (
              <div className="mt-6 border-t border-border pt-5">
                <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-foreground-muted">
                  Mock mode — quick sign in
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={handleMockRole}
                >
                  Demo {ROLE_LABELS[portalRole]}
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
