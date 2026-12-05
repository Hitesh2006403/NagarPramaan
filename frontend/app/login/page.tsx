"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  ClipboardCheck,
  Eye,
  EyeOff,
  Lock,
  UserCheck,
  Wrench,
} from "lucide-react";
import { GoogleIcon } from "@/components/auth/GoogleIcon";
import { INTENDED_ROLE_STORAGE_KEY } from "@/components/auth/RoleLoginView";
import { BrandLogo } from "@/components/shared/BrandLogo";
import { Skeleton } from "@/components/shared/Skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { USE_MOCKS_MASTER } from "@/lib/client/api-config";
import { ROLE_HOME_ROUTE, ROLE_LABELS } from "@/lib/client/navigation";
import { ROLE_THEMES } from "@/lib/client/role-theme";
import { type PublicRole, useSession } from "@/lib/client/session";
import { cn } from "@/lib/utils";

const PUBLIC_TABS: Array<{
  role: PublicRole;
  label: string;
  subtitle: string;
  note: string;
  icon: typeof UserCheck;
}> = [
  {
    role: "CITIZEN",
    label: "Citizen",
    subtitle: "Report civic issues with live camera GPS proof and confirm completed repairs.",
    note: "Instant citizen access — no administrative approval required.",
    icon: UserCheck,
  },
  {
    role: "CONTRACTOR",
    label: "Contractor",
    subtitle: "Receive municipal work orders and upload live BEFORE & AFTER field evidence.",
    note: "Approved contractor workspace with GPS & timestamp verification.",
    icon: Wrench,
  },
  {
    role: "OFFICER",
    label: "Ward Officer",
    subtitle: "Dispatch ward repairs, inspect photographic evidence, and record final decisions.",
    note: "Requires an official email domain (.gov.in, .nic.in, .ac.in, or .edu.in).",
    icon: ClipboardCheck,
  },
];

function isPublicRole(value: string | null): value is PublicRole {
  return value === "CITIZEN" || value === "CONTRACTOR" || value === "OFFICER";
}

function UnifiedLoginInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    role: currentRole,
    isLoading,
    signInWithPassword,
    signUpWithPassword,
    signInWithGoogle,
    signInAsMockRole,
    signOut,
  } = useSession();

  const initialRoleParam = searchParams.get("role");
  const initialErrorParam = searchParams.get("error");

  const [selectedRole, setSelectedRole] = React.useState<PublicRole>(
    isPublicRole(initialRoleParam) ? initialRoleParam : "CITIZEN",
  );
  const [mode, setMode] = React.useState<"signin" | "signup">("signin");
  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [error, setError] = React.useState<string | null>(initialErrorParam);
  const [infoMessage, setInfoMessage] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [googleSubmitting, setGoogleSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (isPublicRole(initialRoleParam)) {
      setSelectedRole(initialRoleParam);
    }
  }, [initialRoleParam]);

  React.useEffect(() => {
    if (initialErrorParam) {
      setError(initialErrorParam);
    }
  }, [initialErrorParam]);

  React.useEffect(() => {
    if (isLoading || !currentRole || error) {
      return;
    }
    if (currentRole === selectedRole || currentRole === "ADMIN") {
      router.replace(ROLE_HOME_ROUTE[currentRole]);
    }
  }, [currentRole, error, isLoading, router, selectedRole]);

  const activeTab =
    PUBLIC_TABS.find((t) => t.role === selectedRole) ?? PUBLIC_TABS[0]!;
  const roleTheme = ROLE_THEMES[selectedRole];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setSubmitting(true);

    try {
      if (mode === "signup") {
        const result = await signUpWithPassword(
          email,
          password,
          fullName,
          selectedRole,
        );
        if (result.status === "confirm_email") {
          setInfoMessage(result.message);
          setMode("signin");
          return;
        }
        router.replace(ROLE_HOME_ROUTE[result.role]);
        return;
      }

      const signedInRole = await signInWithPassword(email, password, selectedRole);
      if (signedInRole !== selectedRole) {
        setError(
          `This account is registered as "${ROLE_LABELS[signedInRole]}", not "${ROLE_LABELS[selectedRole]}".`,
        );
        return;
      }
      router.replace(ROLE_HOME_ROUTE[signedInRole]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Authentication failed right now.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleAuth = async () => {
    setError(null);
    setInfoMessage(null);
    setGoogleSubmitting(true);
    try {
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(INTENDED_ROLE_STORAGE_KEY, selectedRole);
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

  const handleQuickMock = (chosen: PublicRole) => {
    setError(null);
    signInAsMockRole(chosen);
    router.replace(ROLE_HOME_ROUTE[chosen]);
  };

  const signedInMismatch =
    !isLoading &&
    currentRole !== null &&
    currentRole !== selectedRole &&
    currentRole !== "ADMIN";

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl items-center px-4 py-8 sm:px-6">
      <div className="grid w-full overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_8px_30px_rgb(15,23,42,0.06)] md:grid-cols-12">
        {/* Left role-themed Gov-Tech identity panel */}
        <section
          className={cn(
            "flex flex-col justify-between p-7 text-white transition-colors duration-300 sm:p-9 md:col-span-5",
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
                {roleTheme.portalName}
              </span>
            </div>

            <div className="space-y-3 pt-2">
              <p className="text-xs font-semibold uppercase tracking-widest text-white/65">
                Say it. Fix it. Prove it.
              </p>
              <h1 className="font-heading text-2xl font-bold tracking-tight sm:text-[28px] leading-snug">
                Verified Civic Accountability
              </h1>
              <p className="text-sm leading-relaxed text-white/85">
                {activeTab.subtitle}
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
              <span>{activeTab.note}</span>
            </div>
            <p className="text-[11px] text-white/55">
              Backed by tamper-evident SHA-256 audit logging & role-scoped database policies.
            </p>
          </div>
        </section>

        {/* Right authentication card */}
        <Card className="rounded-none border-0 shadow-none md:col-span-7">
          <CardContent className="flex h-full flex-col justify-center p-6 sm:p-9">
            {/* Role switcher tabs (Citizen / Contractor / Ward Officer) */}
            <div className="mb-5">
              <span className="mb-2 block text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">
                Select Portal
              </span>
              <div
                role="tablist"
                aria-label="Select your role"
                className="grid grid-cols-3 gap-1.5 rounded-xl border border-border bg-muted/70 p-1"
              >
                {PUBLIC_TABS.map((tab) => {
                  const Icon = tab.icon;
                  const active = selectedRole === tab.role;
                  const theme = ROLE_THEMES[tab.role];
                  return (
                    <button
                      key={tab.role}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setSelectedRole(tab.role);
                        setError(null);
                        setInfoMessage(null);
                      }}
                      className={cn(
                        "flex items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-xs font-semibold transition-all cursor-pointer",
                        active
                          ? cn("bg-surface shadow-xs", theme.accentText)
                          : "text-foreground-secondary hover:text-foreground",
                      )}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Sign in | Create account switcher */}
            <div className="mb-5 space-y-3">
              <div
                role="tablist"
                aria-label="Authentication mode"
                className="grid grid-cols-2 gap-1.5 rounded-xl border border-border bg-muted/50 p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "signin"}
                  onClick={() => {
                    setMode("signin");
                    setError(null);
                    setInfoMessage(null);
                  }}
                  className={cn(
                    "h-9 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer",
                    mode === "signin"
                      ? cn("text-white shadow-xs", roleTheme.primaryBg)
                      : "text-foreground-secondary hover:bg-surface/60 hover:text-foreground",
                  )}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "signup"}
                  onClick={() => {
                    setMode("signup");
                    setError(null);
                    setInfoMessage(null);
                  }}
                  className={cn(
                    "h-9 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer",
                    mode === "signup"
                      ? cn("text-white shadow-xs", roleTheme.primaryBg)
                      : "text-foreground-secondary hover:bg-surface/60 hover:text-foreground",
                  )}
                >
                  Create account
                </button>
              </div>

              <div>
                <h2 className="font-heading text-xl font-bold text-foreground">
                  {mode === "signin"
                    ? `${activeTab.label} Sign in`
                    : `Create ${activeTab.label} account`}
                </h2>
                <p className="mt-0.5 text-xs text-foreground-secondary">
                  {mode === "signin"
                    ? "Enter your registered credentials or continue with Google."
                    : "Register instantly with your name, email, and password — no email confirmation wait."}
                </p>
              </div>
            </div>

            {signedInMismatch && currentRole ? (
              <div className="mb-4 space-y-2.5 rounded-xl border border-status-amber-border bg-status-amber-bg p-3.5 text-xs text-status-amber-fg">
                <p className="font-medium">
                  Currently signed in as{" "}
                  <strong>{ROLE_LABELS[currentRole]}</strong>. Sign out to switch
                  into the {activeTab.label} portal.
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
                    onClick={() => {
                      setError(null);
                      void signOut();
                    }}
                  >
                    Sign out
                  </Button>
                </div>
              </div>
            ) : null}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === "signup" ? (
                <div className="space-y-1.5">
                  <label
                    htmlFor="login-name"
                    className="block text-xs font-semibold uppercase tracking-wider text-foreground-secondary"
                  >
                    Full name
                  </label>
                  <input
                    id="login-name"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Ananya Rao"
                    className="h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 text-sm text-foreground placeholder:text-foreground-muted focus-visible:outline-2 focus-visible:outline-primary"
                  />
                </div>
              ) : null}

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
                  placeholder={
                    selectedRole === "OFFICER"
                      ? "officer@department.gov.in"
                      : "name@example.com"
                  }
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
                    autoComplete={
                      mode === "signup" ? "new-password" : "current-password"
                    }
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

              {infoMessage ? (
                <p
                  role="status"
                  className="rounded-xl border border-status-green-border bg-status-green-bg px-3.5 py-2.5 text-xs font-medium text-status-green-fg"
                >
                  {infoMessage}
                </p>
              ) : null}

              <Button
                type="submit"
                disabled={submitting || googleSubmitting}
                className={cn("w-full text-white", roleTheme.primaryBg, roleTheme.primaryHover)}
              >
                {submitting
                  ? mode === "signup"
                    ? "Creating account..."
                    : "Signing in..."
                  : mode === "signup"
                    ? `Create ${activeTab.label} account`
                    : `Sign in to ${activeTab.label} Portal`}
              </Button>
            </form>

            <div className="mt-4">
              <div className="relative my-3.5 flex items-center">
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
                onClick={handleGoogleAuth}
                className="w-full"
              >
                <GoogleIcon />
                {googleSubmitting
                  ? "Redirecting to Google..."
                  : `Google (${activeTab.label})`}
              </Button>
            </div>

            {USE_MOCKS_MASTER ? (
              <div className="mt-5 border-t border-border pt-4">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">
                  Mock mode — quick sign in
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {PUBLIC_TABS.map((tab) => (
                    <Button
                      key={tab.role}
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleQuickMock(tab.role)}
                    >
                      {tab.label}
                    </Button>
                  ))}
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <React.Suspense
      fallback={
        <main className="mx-auto flex min-h-screen max-w-5xl items-center px-4 py-8">
          <Skeleton className="h-[520px] w-full" />
        </main>
      }
    >
      <UnifiedLoginInner />
    </React.Suspense>
  );
}
