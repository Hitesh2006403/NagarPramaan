"use client";

import Link from "next/link";
import { AlertTriangle, ChevronRight, RefreshCw } from "lucide-react";
import useSWR from "swr";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { ProfileBannerCard } from "@/components/shared/ProfileBannerCard";
import { Skeleton } from "@/components/shared/Skeleton";
import { StatusChip } from "@/components/shared/StatusChip";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getContractorJobs } from "@/lib/client/api";
import { formatComplaintId } from "@/lib/client/format";
import { useWards } from "@/lib/client/use-wards";

export default function ContractorDashboardPage() {
  const { getWardName } = useWards();
  const { data, error, isLoading, mutate } = useSWR(
    "contractor.jobs",
    getContractorJobs,
  );

  // Put reopened jobs first so urgent rework is immediately visible on mobile
  const jobs = [...(data?.jobs ?? [])].sort((a, b) => {
    const aReopened = Boolean(a.reopen_reason);
    const bReopened = Boolean(b.reopen_reason);
    if (aReopened === bReopened) return 0;
    return aReopened ? -1 : 1;
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Assigned Jobs"
        description="Tap a job to capture live BEFORE and AFTER repair photos."
      />

      <ProfileBannerCard />

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      ) : error ? (
        <Card className="border-status-red-border">
          <CardContent className="flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-status-red-fg">{error.message}</p>
            <Button variant="outline" size="sm" onClick={() => mutate()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : jobs.length === 0 ? (
        <EmptyState
          title="No jobs assigned yet"
          description="Assigned ward repairs will appear here once an officer dispatches a job."
        />
      ) : (
        <div className="space-y-3">
          {jobs.map((job) => (
            <Link
              key={job.id}
              href={`/contractor/jobs/${job.id}`}
              className="block"
            >
              <Card className="transition-colors hover:border-primary/40">
                <CardContent className="space-y-3 p-4">
                  {job.reopen_reason ? (
                    <div className="rounded-xl border border-status-amber-border bg-status-amber-bg p-3 text-status-amber-fg">
                      <p className="flex items-center gap-1.5 text-xs font-bold">
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                        Sent back for further repair
                      </p>
                      <p className="mt-1 text-xs leading-relaxed">
                        “{job.reopen_reason}”
                      </p>
                    </div>
                  ) : null}

                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-foreground-muted">
                          {formatComplaintId(job.complaint_id)}
                        </span>
                        <StatusChip status={job.status} />
                      </div>
                      <h2 className="mt-1 font-heading text-base font-semibold text-foreground">
                        {job.title}
                      </h2>
                      <p className="mt-0.5 text-xs text-foreground-secondary">
                        {getWardName(job.ward_id)}
                      </p>
                    </div>
                    <ChevronRight
                      className="h-5 w-5 shrink-0 text-foreground-muted"
                      aria-hidden="true"
                    />
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
