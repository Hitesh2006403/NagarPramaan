"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Lock } from "lucide-react";
import { GoogleIcon } from "@/components/auth/GoogleIcon";
import { BrandLogo } from "@/components/shared/BrandLogo";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { USE_MOCKS_MASTER } from "@/lib/client/api-config";
import { type Role } from "@/lib/client/contract";
import { ROLE_HOME_ROUTE, ROLE_LABELS } from "@/lib/client/navigation";
import { ROLE_THEMES } from "@/lib/client/role-theme";
import { useSession } from "@/lib/client/session";
import { cn } from "@/lib/utils";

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
    heading: "Citizen Sign In",
    subtitle:
      "Report civic issues with live camera GPS proof, track repair progress, and confirm fixes.",
    accentNote: "New citizen accounts receive immediate access.",
    showBackToPortals: true,
  },
  CONTRACTOR: {
    badge: "Contractor Portal",
    heading: "Contractor Field Sign In",
    subtitle:
      "View assigned ward jobs and upload live BEFORE and AFTER repair evidence.",
    accentNote:
      "All uploads include automatic GPS verification and immutable audit hashes.",
    showBackToPortals: true,
  },
  OFFICER: {
    badge: "Ward Officer Portal",
    heading: "Ward Officer Sign In",
    subtitle:
      "Assign approved contractors, review photographic evidence, and issue final closure decisions.",
    accentNote: "Access is scoped strictly to your assigned municipal ward.",
    showBackToPortals: true,
  },
  ADMIN: {
    badge: "Restricted Administration",
    heading: "System Administrator Sign In",
    subtitle:
      "Manage user role permissions, allocate municipal wards, and oversee platform accountability.",
    accentNote:
      "Authorized administrators only. All role changes are strictly audited server-side.",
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
  const [showPassword, setShowPassword] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [googleSubmitting, setGoogleSubmitting] = React.useState(false);

  const copy = PORTAL_COPY[portalRole];
  const roleTheme = ROLE_THEMES[portalRole];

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
    <main className="mx-auto flex min-h-screen max-w-5xl items-center px-4 py-8 sm:px-6">
      <div className="grid w-full overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_8px_30px_rgb(15,23,42,0.06)] md:grid-cols-12">
        <section
          className={cn(
            "flex flex-col justify-between p-7 text-white sm:p-9 md:col-span-5",
            roleTheme.heroBg,
          )}
        >
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <BrandLogo dark subtitle="Civic Governance" />
              <span
                className={cn(
                  "rounded-full px-3 py-1 text-[11px] font-semibold tracking-wide",
                  roleTheme.heroPill,
                )}
              >
                {copy.badge}
              </span>
            </div>

            <div className="space-y-3 pt-2">
              <p className="text-xs font-semibold uppercase tracking-widest text-white/65">
                Say it. Fix it. Prove it.
              </p>
              <h1 className="font-heading text-2xl font-bold tracking-tight sm:text-[28px] leading-snug">
                {roleTheme.portalName}
              </h1>
              <p className="text-sm leading-relaxed text-white/85">
                {copy.subtitle}
              </p>
            </div>

            <ul className="space-y-2.5 border-t border-white/15 pt-5 text-xs text-white/90">
              {roleTheme.capabilities.map((cap) => (
                <li key={cap} className="flex items-start gap-2.5">
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-white/80"
                    aria-hidden="true"
                  />
                  <span>{cap}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-8 space-y-3">
            <div className="flex items-start gap-2.5 rounded-xl border border-white/15 bg-white/10 p-3.5 text-xs leading-relaxed text-white/90">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-white/80" aria-hidden="true" />
              <span>{copy.accentNote}</span>
            </div>

            <div className="flex items-center justify-between text-[11px] text-white/65">
              <span>NagarPramaan Verification Platform</span>
              {copy.showBackToPortals ? (
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1 font-semibold text-white hover:underline"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Switch portal
                </Link>
              ) : null}
            </div>
          </div>
        </section>

        <Card className="rounded-none border-0 shadow-none md:col-span-7">
          <CardContent className="flex h-full flex-col justify-center p-6 sm:p-9">
            <div className="mb-6">
              <span
                className={cn(
                  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                  roleTheme.badgeClasses,
                )}
              >
                {copy.badge}
              </span>
              <h2 className="mt-2.5 font-heading text-2xl font-bold text-foreground">
                {copy.heading}
              </h2>
              <p className="mt-1 text-sm text-foreground-secondary">
                Sign in with your authorized email or Google account.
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
                  className="block text-xs font-semibold uppercase tracking-wider text-foreground-secondary"
                >
                  Email address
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
                  className="block text-xs font-semibold uppercase tracking-wider text-foreground-secondary"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="h-11 w-full rounded-xl border border-border-strong bg-surface pr-11 pl-3.5 text-sm text-foreground placeholder:text-foreground-muted focus-visible:outline-2 focus-visible:outline-primary"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1.5 text-foreground-muted hover:bg-muted hover:text-foreground cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {error ? (
                <p
                  role="alert"
                  className="rounded-xl border border-status-red-border bg-status-red-bg px-3.5 py-2.5 text-xs font-medium text-status-red-fg"
                >
                  {error}
                </p>
              ) : null}

              <Button
                type="submit"
                disabled={submitting || googleSubmitting}
                className={cn("w-full text-white", roleTheme.primaryBg, roleTheme.primaryHover)}
              >
                {submitting ? "Signing in..." : `Sign in as ${ROLE_LABELS[portalRole]}`}
              </Button>
            </form>

            <div className="mt-4">
              <div className="relative my-4 flex items-center">
                <div className="flex-grow border-t border-border" />
                <span className="mx-3 text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">
                  or continue with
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
                <GoogleIcon />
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
