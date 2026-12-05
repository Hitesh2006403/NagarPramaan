"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ClipboardCheck, ShieldCheck, UserCheck, Wrench } from "lucide-react";
import { Skeleton } from "@/components/shared/Skeleton";
import { Card, CardContent } from "@/components/ui/card";
import { ROLE_HOME_ROUTE } from "@/lib/client/navigation";
import { useSession } from "@/lib/client/session";

const PUBLIC_PORTALS = [
  {
    title: "Citizen",
    href: "/login/citizen",
    description:
      "Report civic issues with photo proof, track repair milestones, and confirm whether the fix is complete.",
    cta: "Citizen Sign In",
    icon: UserCheck,
  },
  {
    title: "Contractor",
    href: "/login/contractor",
    description:
      "View assigned ward jobs and upload live BEFORE and AFTER repair photos from the site.",
    cta: "Contractor Sign In",
    icon: Wrench,
  },
  {
    title: "Ward Officer",
    href: "/login/officer",
    description:
      "Assign approved contractors to ward complaints, review evidence, and make final closure decisions.",
    cta: "Ward Officer Sign In",
    icon: ClipboardCheck,
  },
] as const;

export default function HomePage() {
  const router = useRouter();
  const { role, isLoading } = useSession();

  React.useEffect(() => {
    if (!isLoading && role) {
      router.replace(ROLE_HOME_ROUTE[role]);
    }
  }, [isLoading, role, router]);

  if (isLoading || role) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 px-4">
        <Skeleton className="h-8 w-44" />
        <Skeleton className="h-40 w-full" />
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-4 py-12">
      <div className="mb-10 flex flex-col items-center text-center">
        <div className="mb-4 flex items-center gap-2.5">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary text-white shadow-sm">
            <ShieldCheck className="h-6 w-6" aria-hidden="true" />
          </span>
          <span className="font-heading text-2xl font-bold tracking-tight text-foreground">
            NagarPramaan
          </span>
        </div>
        <h1 className="font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
          Say it. Fix it. Prove it.
        </h1>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-foreground-secondary sm:text-base">
          Civic complaint closure verification backed by live site photos,
          citizen confirmation, ward officer accountability, and a tamper-evident
          audit trail.
        </p>
      </div>

      <section aria-label="Sign-in portals" className="grid gap-5 md:grid-cols-3">
        {PUBLIC_PORTALS.map((portal) => {
          const Icon = portal.icon;
          return (
            <Link key={portal.href} href={portal.href} className="group block">
              <Card className="h-full transition-colors group-hover:border-primary/50">
                <CardContent className="flex h-full flex-col justify-between p-6">
                  <div>
                    <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-primary-soft text-primary">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <h2 className="font-heading text-lg font-bold text-foreground">
                      {portal.title}
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-foreground-secondary">
                      {portal.description}
                    </p>
                  </div>

                  <div className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-primary group-hover:underline">
                    <span>{portal.cta}</span>
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                  </div>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </section>
    </main>
  );
}
