"use client";

import Link from "next/link";
import { Plus, RefreshCw } from "lucide-react";
import useSWR from "swr";
import { AuthenticityChip } from "@/components/evidence/AuthenticityBanner";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { ProfileBannerCard } from "@/components/shared/ProfileBannerCard";
import { Skeleton } from "@/components/shared/Skeleton";
import { StatusChip } from "@/components/shared/StatusChip";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getComplaints } from "@/lib/client/api";
import { formatComplaintId } from "@/lib/client/format";
import { useWards } from "@/lib/client/use-wards";

export default function CitizenDashboardPage() {
  const { getWardName } = useWards();
  const { data, error, isLoading, mutate } = useSWR(
    "complaints.list",
    getComplaints,
  );

  const complaints = data?.complaints ?? [];
  const openCount = complaints.filter(
    (c) => c.status !== "VERIFIED_COMPLETE",
  ).length;
  const awaitingCount = complaints.filter(
    (c) => c.status === "AWAITING_CITIZEN",
  ).length;
  const verifiedCount = complaints.filter(
    (c) => c.status === "VERIFIED_COMPLETE",
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Complaints"
        description="Track your reported civic issues and confirm repairs."
        actions={
          <Link
            href="/citizen/report"
            className="hidden h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-white transition-colors hover:bg-primary-hover sm:inline-flex"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Report issue
          </Link>
        }
      />

      <ProfileBannerCard />

      {/* 3 crisp summary stats */}
      <div className="grid grid-cols-3 gap-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-foreground-secondary">Open</p>
            <p className="mt-1 font-heading text-2xl font-bold text-foreground">
              {isLoading ? "—" : openCount}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-status-amber-fg">
              Awaiting reply
            </p>
            <p className="mt-1 font-heading text-2xl font-bold text-foreground">
              {isLoading ? "—" : awaitingCount}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs font-medium text-status-green-fg">
              Verified fixed
            </p>
            <p className="mt-1 font-heading text-2xl font-bold text-foreground">
              {isLoading ? "—" : verifiedCount}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Complaint list */}
      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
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
      ) : complaints.length === 0 ? (
        <EmptyState
          title="No complaints reported yet"
          description="Tap Report issue to submit a road, drainage, footpath, or streetlight problem with a photo."
          action={
            <Link
              href="/citizen/report"
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-white"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Report issue
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          {complaints.map((item, idx) => (
            <Link
              key={item.id}
              href={`/citizen/complaints/${item.id}`}
              className="block animate-fade-up"
              style={{ animationDelay: `${idx * 60}ms` }}
            >
              <Card className="transition-colors hover:border-primary/40">
                <CardContent className="flex items-center gap-4 p-4">
                  {/* Plain img for expiring signed URLs */}
                  <img
                    src={item.photo_url}
                    alt={item.title}
                    onError={() => void mutate()}
                    className="h-16 w-16 shrink-0 rounded-xl border border-border object-cover bg-muted"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-medium text-foreground-muted">
                        {formatComplaintId(item.id)}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <AuthenticityChip auth={item.geo_verification?.after ?? item.geo_verification?.report} />
                        <StatusChip status={item.status} />
                      </div>
                    </div>
                    <h2 className="mt-1 truncate font-heading text-base font-semibold text-foreground">
                      {item.title}
                    </h2>
                    <p className="mt-0.5 truncate text-xs text-foreground-secondary">
                      {item.category} · {getWardName(item.ward_id)}
                    </p>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}

      {/* Floating action button on mobile, clear of bottom nav */}
      <Link
        href="/citizen/report"
        aria-label="Report issue"
        className="fixed right-4 bottom-20 z-20 inline-flex h-12 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-white shadow-lg transition-transform active:scale-[0.97] sm:hidden"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        Report issue
      </Link>
    </div>
  );
}
