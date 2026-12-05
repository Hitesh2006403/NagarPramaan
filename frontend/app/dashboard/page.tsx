"use client";

import * as React from "react";
import { RefreshCw } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import useSWR from "swr";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { ProfileBannerCard } from "@/components/shared/ProfileBannerCard";
import { SimulatedBadge } from "@/components/shared/SimulatedBadge";
import { Skeleton } from "@/components/shared/Skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getDashboard } from "@/lib/client/api";

function AnimatedNumber({ value, suffix = "" }: { value: number; suffix?: string }) {
  const [display, setDisplay] = React.useState(value);

  React.useEffect(() => {
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setDisplay(value);
      return;
    }

    let raf = 0;
    const start = performance.now();
    const duration = 450;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      setDisplay(Math.round(value * progress));
      if (progress < 1) {
        raf = requestAnimationFrame(tick);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return (
    <span className="tabular-nums">
      {display}
      {suffix}
    </span>
  );
}

function formatPeriod(from: string, to: string): string {
  const fmt = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
    }).format(d);
  };
  return `${fmt(from)} to ${fmt(to)}`;
}

export default function AccountabilityDashboardPage() {
  const [wardFilter, setWardFilter] = React.useState<string>("");
  const [knownWards, setKnownWards] = React.useState<
    { ward_id: string; ward_name: string }[]
  >([]);

  const { data, error, isLoading, mutate } = useSWR(
    ["dashboard.get", wardFilter],
    ([, wardId]) => getDashboard(wardId || undefined),
  );

  React.useEffect(() => {
    if (!wardFilter && data?.by_ward?.length) {
      setKnownWards(
        data.by_ward.map((w) => ({ ward_id: w.ward_id, ward_name: w.ward_name })),
      );
    }
  }, [wardFilter, data?.by_ward]);

  const wardChartData = (data?.by_ward ?? []).map((w) => ({
    ward_name: w.ward_name,
    numerator: w.numerator,
    denominator: w.denominator,
    rate:
      w.denominator > 0
        ? Math.round((w.numerator / w.denominator) * 100)
        : null,
  }));

  const outcomeMix = data
    ? [
        {
          name: "Verified complete",
          value: data.counts.verified_complete,
          color: "#16A34A",
        },
        {
          name: "Awaiting citizen response",
          value: data.counts.awaiting_citizen_response,
          color: "#F59E0B",
        },
        {
          name: "Disputes under review",
          value: data.counts.disputes_under_review,
          color: "#DC2626",
        },
        {
          name: "Further repair required",
          value: data.counts.further_repair_required,
          color: "#EA580C",
        },
        {
          name: "Evidence insufficient",
          value: data.counts.evidence_insufficient,
          color: "#64748B",
        },
      ]
    : [];

  const closurePercent = data?.verified_closure_rate.percent ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Municipal Accountability Analytics"
        title="Accountability Dashboard"
        description="Ward-level verified closure rates. Pending citizen replies are never counted as verified."
        badge={
          data?.simulated ? <SimulatedBadge label="Simulated data" /> : undefined
        }
        actions={
          <label className="flex items-center gap-2 text-xs font-medium text-foreground-secondary">
            <span className="sr-only">Filter by ward</span>
            <select
              aria-label="Filter by ward"
              value={wardFilter}
              onChange={(e) => setWardFilter(e.target.value)}
              className="h-10 rounded-xl border border-border-strong bg-surface px-3 text-xs font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-primary"
            >
              <option value="">All wards</option>
              {knownWards.map((w) => (
                <option key={w.ward_id} value={w.ward_id}>
                  {w.ward_name}
                </option>
              ))}
            </select>
          </label>
        }
      />

      <ProfileBannerCard />

      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-36 w-full" />
          <div className="grid gap-3 sm:grid-cols-4">
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
            <Skeleton className="h-24" />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Skeleton className="h-72" />
            <Skeleton className="h-72" />
          </div>
        </div>
      ) : error ? (
        <Card className="border-status-red-border">
          <CardContent className="flex flex-col items-start justify-between gap-3 p-5 sm:flex-row sm:items-center">
            <p className="text-sm text-status-red-fg">{error.message}</p>
            <Button variant="outline" size="sm" onClick={() => mutate()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : !data || data.counts.total === 0 ? (
        <EmptyState
          title="No complaints in this period"
          description="Try choosing another ward filter or wait for new civic reports."
        />
      ) : (
        <>
          {/* Executive Hero Metric Card */}
          <Card className="border-t-4 border-t-[#0F766E]">
            <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
              <div className="space-y-1.5">
                <p className="text-xs font-bold uppercase tracking-wider text-foreground-muted">
                  Verified Closure Rate
                </p>
                <p className="font-heading text-4xl font-bold text-foreground sm:text-5xl">
                  {data.verified_closure_rate.denominator === 0 ? (
                    "—"
                  ) : (
                    <AnimatedNumber value={closurePercent} suffix="%" />
                  )}
                </p>
                <p className="text-sm text-foreground-secondary">
                  {data.verified_closure_rate.denominator === 0
                    ? "No claimed-complete complaints in this period"
                    : `${data.verified_closure_rate.numerator} of ${data.verified_closure_rate.denominator} claimed-complete complaints verified · ${formatPeriod(data.period.from, data.period.to)}`}
                </p>
              </div>

              {data.verified_closure_rate.denominator > 0 ? (
                <div className="w-full max-w-xs space-y-2 rounded-xl border border-border bg-background p-4">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-foreground-secondary">Verification Progress</span>
                    <span className="tabular-nums text-[#0F766E]">{closurePercent}%</span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-[#0F766E] transition-all duration-500"
                      style={{ width: `${Math.min(100, Math.max(0, closurePercent))}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-foreground-muted">
                    Verified ÷ Claimed Complete
                  </p>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* 7 stat cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
            {[
              { label: "Total", value: data.counts.total, tone: "text-foreground" },
              {
                label: "Claimed complete",
                value: data.counts.claimed_complete,
                tone: "text-foreground",
              },
              {
                label: "Verified complete",
                value: data.counts.verified_complete,
                tone: "text-status-green-fg",
              },
              {
                label: "Awaiting response",
                value: data.counts.awaiting_citizen_response,
                tone: "text-status-amber-fg",
              },
              {
                label: "Disputes",
                value: data.counts.disputes_under_review,
                tone: "text-status-red-fg",
              },
              {
                label: "Further repair",
                value: data.counts.further_repair_required,
                tone: "text-status-red-fg",
              },
              {
                label: "Insufficient",
                value: data.counts.evidence_insufficient,
                tone: "text-foreground-secondary",
              },
            ].map((stat) => (
              <Card key={stat.label}>
                <CardContent className="p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">
                    {stat.label}
                  </p>
                  <p
                    className={`mt-1.5 font-heading text-2xl font-bold ${stat.tone}`}
                  >
                    <AnimatedNumber value={stat.value} />
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Charts */}
          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Closure Rate by Ward</CardTitle>
                <p className="text-xs text-foreground-secondary">
                  Percentage of claimed-complete repairs verified by an officer.
                </p>
              </CardHeader>
              <CardContent>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={wardChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis
                        dataKey="ward_name"
                        tick={{ fontSize: 11, fill: "#475569" }}
                        tickFormatter={(v: string) => v.split("—")[0].trim()}
                      />
                      <YAxis
                        domain={[0, 100]}
                        tick={{ fontSize: 11, fill: "#475569" }}
                        unit="%"
                      />
                      <Tooltip
                        formatter={(_val, _name, item) => {
                          const row = item.payload as {
                            numerator: number;
                            denominator: number;
                            rate: number | null;
                          };
                          if (row.denominator === 0 || row.rate === null) {
                            return ["No data (0 claimed)", "Verified rate"];
                          }
                          return [
                            `${row.rate}% (${row.numerator}/${row.denominator})`,
                            "Verified rate",
                          ];
                        }}
                      />
                      <Bar dataKey="rate" fill="#0F766E" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                {/* Mobile ward breakdown cards */}
                <div className="mt-4 grid gap-2.5 sm:hidden">
                  {wardChartData.map((row) => (
                    <div
                      key={row.ward_name}
                      className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background p-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-foreground">
                          {row.ward_name}
                        </p>
                        <p className="text-[11px] text-foreground-secondary">
                          {row.numerator} verified of {row.denominator} claimed
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full border border-[#0F766E]/25 bg-[#0F766E]/10 px-2.5 py-1 font-bold tabular-nums text-[#0F766E]">
                        {row.denominator === 0 ? "No data" : `${row.rate}%`}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="mt-4 hidden overflow-x-auto sm:block">
                  <table className="w-full text-left text-xs">
                    <caption className="sr-only">Closure rate by ward</caption>
                    <thead>
                      <tr className="border-b border-border text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">
                        <th className="py-2 pr-3">Ward</th>
                        <th className="py-2 px-3">Verified</th>
                        <th className="py-2 px-3">Claimed</th>
                        <th className="py-2 pl-3 text-right">Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {wardChartData.map((row) => (
                        <tr key={row.ward_name}>
                          <td className="py-2 pr-3 font-medium text-foreground">
                            {row.ward_name}
                          </td>
                          <td className="py-2 px-3 tabular-nums text-foreground-secondary">
                            {row.numerator}
                          </td>
                          <td className="py-2 px-3 tabular-nums text-foreground-secondary">
                            {row.denominator}
                          </td>
                          <td className="py-2 pl-3 text-right font-semibold tabular-nums text-[#0F766E]">
                            {row.denominator === 0 ? "No data" : `${row.rate}%`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Outcome Mix</CardTitle>
                <p className="text-xs text-foreground-secondary">
                  Awaiting citizen responses are tracked separately in amber.
                </p>
              </CardHeader>
              <CardContent>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={outcomeMix}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={56}
                        outerRadius={88}
                        paddingAngle={3}
                      >
                        {outcomeMix.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-foreground-secondary">
                  {outcomeMix.map((entry) => (
                    <span
                      key={entry.name}
                      className="inline-flex items-center gap-1.5"
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: entry.color }}
                        aria-hidden="true"
                      />
                      {entry.name}: {entry.value}
                    </span>
                  ))}
                </div>

                <table className="sr-only">
                  <caption>Outcome mix</caption>
                  <thead>
                    <tr>
                      <th>Outcome</th>
                      <th>Count</th>
                    </tr>
                  </thead>
                  <tbody>
                    {outcomeMix.map((entry) => (
                      <tr key={entry.name}>
                        <td>{entry.name}</td>
                        <td>{entry.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
