"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ClipboardCheck, ShieldCheck, UserCheck, Wrench } from "lucide-react";
import { INTENDED_ROLE_STORAGE_KEY } from "@/components/auth/RoleLoginView";
import { Skeleton } from "@/components/shared/Skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { USE_MOCKS_MASTER } from "@/lib/client/api-config";
import { ROLE_HOME_ROUTE, ROLE_LABELS } from "@/lib/client/navigation";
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
    subtitle: "Report civic issues with photos and confirm repairs.",
    note: "Instant citizen access — no admin approval required.",
    icon: UserCheck,
  },
  {
    role: "CONTRACTOR",
    label: "Contractor",
    subtitle: "View assigned ward repairs and upload live BEFORE & AFTER photos.",
    note: "Instant contractor onboarding for your account.",
    icon: Wrench,
  },
  {
    role: "OFFICER",
    label: "Ward Officer",
    subtitle: "Assign repairs in your ward and issue final closure decisions.",
    note: "Requires an official email (.gov.in, .nic.in, .ac.in, or .edu.in).",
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

  const activeTab = PUBLIC_TABS.find((t) => t.role === selectedRole) ?? PUBLIC_TABS[0]!;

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
              {activeTab.label}
            </span>
          </div>

          <div className="my-8 space-y-5">
            <svg
              viewBox="0 0 120 72"
              className="h-16 w-28"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M14 62L36 14H84L106 62"
                stroke="currentColor"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.35"
              />
              <path
                d="M60 22V30M60 40V48"
                stroke="currentColor"
                strokeWidth="3.5"
                strokeLinecap="round"
                opacity="0.45"
              />
              <circle cx="88" cy="24" r="14" fill="#0D9488" />
              <path
                d="M82 24L86 28L95 19"
                stroke="#FFFFFF"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>

            <h1 className="font-heading text-2xl font-bold tracking-tight sm:text-3xl">
              Say it. Fix it. Prove it.
            </h1>
            <p className="text-sm leading-relaxed text-white/85">
              {activeTab.subtitle}
            </p>
            <p className="rounded-xl bg-white/10 px-3.5 py-2.5 text-xs leading-relaxed text-white/90">
              {activeTab.note}
            </p>
          </div>

          <p className="text-xs text-white/65">
            Civic Complaint Closure Verification
          </p>
        </section>

        <Card className="rounded-none border-0 shadow-none">
          <CardContent className="flex h-full flex-col justify-center p-6 sm:p-8">
            {/* 3 Role Tabs at the top (Citizen, Contractor, Ward Officer — no Admin) */}
            <div
              role="tablist"
              aria-label="Select your role"
              className="mb-5 grid grid-cols-3 gap-1.5 rounded-xl bg-muted p-1"
            >
              {PUBLIC_TABS.map((tab) => {
                const Icon = tab.icon;
                const active = selectedRole === tab.role;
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
                      "flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-colors cursor-pointer",
                      active
                        ? "bg-surface text-primary shadow-sm"
                        : "text-foreground-secondary hover:text-foreground",
                    )}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Prominent Sign in / Create account segmented switcher */}
            <div className="mb-5 space-y-3">
              <div
                role="tablist"
                aria-label="Authentication mode"
                className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-muted/60 p-1.5"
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
                    "h-10 rounded-lg text-sm font-semibold transition-all cursor-pointer",
                    mode === "signin"
                      ? "bg-primary text-white shadow-sm"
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
                    "h-10 rounded-lg text-sm font-semibold transition-all cursor-pointer",
                    mode === "signup"
                      ? "bg-primary text-white shadow-sm"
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
                    ? "Enter your email and password, or continue with Google."
                    : "Sign up instantly with your name, email, and password — no email confirmation link required."}
                </p>
              </div>
            </div>

            {signedInMismatch && currentRole ? (
              <div className="mb-4 space-y-2.5 rounded-xl border border-status-amber-border bg-status-amber-bg p-3.5 text-xs text-status-amber-fg">
                <p className="font-medium">
                  Currently signed in as{" "}
                  <strong>{ROLE_LABELS[currentRole]}</strong>. Switch accounts
                  to continue as {activeTab.label}.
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
                    className="block text-sm font-medium text-foreground"
                  >
                    Full name
                  </label>
                  <input
                    id="login-name"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Your full name"
                    className="h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 text-sm text-foreground placeholder:text-foreground-muted focus-visible:outline-2 focus-visible:outline-primary"
                  />
                </div>
              ) : null}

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
                  className="block text-sm font-medium text-foreground"
                >
                  Password
                </label>
                <input
                  id="login-password"
                  type="password"
                  autoComplete={
                    mode === "signup" ? "new-password" : "current-password"
                  }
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

              {infoMessage ? (
                <p
                  role="status"
                  className="rounded-xl border border-status-green-border bg-status-green-bg px-3 py-2 text-xs font-medium text-status-green-fg"
                >
                  {infoMessage}
                </p>
              ) : null}

              <Button
                type="submit"
                disabled={submitting || googleSubmitting}
                className="w-full"
              >
                {submitting
                  ? mode === "signup"
                    ? "Creating account..."
                    : "Signing in..."
                  : mode === "signup"
                    ? `Create ${activeTab.label} account`
                    : `Sign in as ${activeTab.label}`}
              </Button>
            </form>

            <div className="mt-4">
              <div className="relative my-3.5 flex items-center">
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
                onClick={handleGoogleAuth}
                className="w-full"
              >
                {googleSubmitting
                  ? "Redirecting to Google..."
                  : `Continue with Google (${activeTab.label})`}
              </Button>
            </div>

            {USE_MOCKS_MASTER ? (
              <div className="mt-5 border-t border-border pt-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-foreground-muted">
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
        <main className="mx-auto flex min-h-[calc(100vh-2rem)] max-w-4xl items-center px-4 py-8">
          <Skeleton className="h-96 w-full" />
        </main>
      }
    >
      <UnifiedLoginInner />
    </React.Suspense>
  );
}
