"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Skeleton } from "@/components/shared/Skeleton";

export default function CitizenLoginRedirectPage() {
  const router = useRouter();

  React.useEffect(() => {
    const params =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search)
        : new URLSearchParams();
    params.set("role", "CITIZEN");
    router.replace(`/login?${params.toString()}`);
  }, [router]);

  return (
    <main className="mx-auto flex min-h-[calc(100vh-2rem)] max-w-md items-center px-4">
      <Skeleton className="h-32 w-full" />
    </main>
  );
}
