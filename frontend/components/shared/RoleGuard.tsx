"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { Skeleton } from "@/components/shared/Skeleton";
import { Card, CardContent } from "@/components/ui/card";
import { type Role } from "@/lib/client/contract";
import { ROLE_HOME_ROUTE, ROLE_LOGIN_ROUTE } from "@/lib/client/navigation";
import { useSession } from "@/lib/client/session";

export function AccessDeniedState({
  message = "You don't have access to this page.",
  backHref,
}: {
  message?: string;
  backHref?: string;
}) {
  return (
    <Card className="mx-auto max-w-md border-status-red-border">
      <CardContent className="flex flex-col items-center p-8 text-center">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-status-red-bg text-status-red-fg">
          <ShieldAlert className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="font-heading text-lg font-semibold text-foreground">
          Access restricted
        </h2>
        <p className="mt-1 text-sm text-foreground-secondary">{message}</p>
        {backHref ? (
          <Link
            href={backHref}
            className="mt-5 inline-flex h-10 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-white"
          >
            Go to your home
          </Link>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function RoleGuard({
  allowedRoles,
  children,
}: {
  allowedRoles: Role[];
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { role, isLoading, isSignedOut } = useSession();

  React.useEffect(() => {
    if (isLoading) {
      return;
    }
    if (isSignedOut) {
      const target =
        allowedRoles.length === 1 && allowedRoles[0]
          ? ROLE_LOGIN_ROUTE[allowedRoles[0]]
          : "/login/officer";
      router.replace(target);
      return;
    }
    if (role && !allowedRoles.includes(role)) {
      router.replace(ROLE_HOME_ROUTE[role]);
    }
  }, [allowedRoles, isLoading, isSignedOut, role, router]);

  if (isLoading || isSignedOut || (role && !allowedRoles.includes(role))) {
    return (
      <div className="space-y-4 py-4">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-36 w-full" />
      </div>
    );
  }

  return <>{children}</>;
}
