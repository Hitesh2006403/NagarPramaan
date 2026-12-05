"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { USE_MOCKS_MASTER } from "@/lib/client/api-config";
import { ROLES, type Role } from "@/lib/client/contract";
import { ROLE_HOME_ROUTE, ROLE_LABELS } from "@/lib/client/navigation";
import { useSession } from "@/lib/client/session";

export default function LoginPage() {
  const router = useRouter();
  const { role, isLoading, signInWithPassword, signInAsMockRole } = useSession();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (!isLoading && role) {
      router.replace(ROLE_HOME_ROUTE[role]);
    }
  }, [isLoading, role, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const signedInRole = await signInWithPassword(email, password);
      router.replace(ROLE_HOME_ROUTE[signedInRole]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to sign in right now.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickRole = (chosen: Role) => {
    setError(null);
    signInAsMockRole(chosen);
    router.replace(ROLE_HOME_ROUTE[chosen]);
  };

  return (
    <main className="mx-auto flex min-h-[calc(100vh-2rem)] max-w-4xl items-center px-4 py-8">
      <div className="grid w-full overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-[var(--shadow-card)] md:grid-cols-2">
        <section className="flex flex-col justify-between bg-primary p-8 text-white">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="font-heading text-lg font-bold">NagarPramaan</span>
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
            <p className="text-sm leading-relaxed text-white/80">
              Every civic repair is backed by live photo proof, citizen confirmation,
              and an officer’s verified decision.
            </p>
          </div>

          <p className="text-xs text-white/65">
            Civic Complaint Closure Verification
          </p>
        </section>

        <Card className="rounded-none border-0 shadow-none">
          <CardContent className="flex h-full flex-col justify-center p-8">
            <div className="mb-6">
              <h2 className="font-heading text-xl font-bold text-foreground">
                Sign in
              </h2>
              <p className="mt-1 text-sm text-foreground-secondary">
                Enter your account credentials to continue.
              </p>
            </div>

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

              <Button type="submit" disabled={submitting} className="w-full">
                {submitting ? "Signing in..." : "Sign in"}
              </Button>
            </form>

            {USE_MOCKS_MASTER ? (
              <div className="mt-6 border-t border-border pt-5">
                <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-foreground-muted">
                  Mock mode — quick sign in
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {ROLES.map((r) => (
                    <Button
                      key={r}
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleQuickRole(r)}
                    >
                      {ROLE_LABELS[r]}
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
