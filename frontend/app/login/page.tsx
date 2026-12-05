"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Skeleton } from "@/components/shared/Skeleton";

export default function LoginRedirectPage() {
  const router = useRouter();

  React.useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const err = params.get("error");
      if (err) {
        router.replace(`/login/citizen?error=${encodeURIComponent(err)}`);
        return;
      }
    }
    router.replace("/");
  }, [router]);

  return (
    <main className="mx-auto flex min-h-[calc(100vh-2rem)] max-w-md items-center px-4">
      <div className="w-full space-y-4">
        <Skeleton className="h-8 w-44" />
        <Skeleton className="h-32 w-full" />
      </div>
    </main>
  );
}
