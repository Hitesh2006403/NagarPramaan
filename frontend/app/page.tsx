"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Skeleton } from "@/components/shared/Skeleton";
import { ROLE_HOME_ROUTE } from "@/lib/client/navigation";
import { useSession } from "@/lib/client/session";

export default function HomePage() {
  const router = useRouter();
  const { role, isLoading } = useSession();

  React.useEffect(() => {
    if (isLoading) {
      return;
    }
    if (role) {
      router.replace(ROLE_HOME_ROUTE[role]);
    } else {
      router.replace("/login");
    }
  }, [isLoading, role, router]);

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 px-4">
      <Skeleton className="h-8 w-44" />
      <Skeleton className="h-40 w-full" />
    </main>
  );
}
