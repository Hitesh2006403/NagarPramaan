"use client";

import * as React from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Link2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import useSWR from "swr";
import { Skeleton } from "@/components/shared/Skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getAuditTrail } from "@/lib/client/api";
import { formatTimestamp } from "@/lib/client/format";
import { ROLE_LABELS } from "@/lib/client/navigation";

function shortenHash(hash: string): string {
  if (hash.length <= 20) return hash;
  return `${hash.slice(0, 8)}...${hash.slice(-8)}`;
}

function HashValue({ label, value }: { label: string; value: string }) {
  const [expanded, setExpanded] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setExpanded(true);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
      <span className="text-foreground-muted">{label}:</span>
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="font-mono text-foreground hover:underline cursor-pointer"
        title={expanded ? "Collapse hash" : "Show full hash"}
      >
        {expanded ? value : shortenHash(value)}
      </button>
      <button
        type="button"
        onClick={handleCopy}
        aria-label={`Copy ${label}`}
        className="inline-flex h-6 w-6 items-center justify-center rounded-md text-foreground-muted hover:bg-muted hover:text-foreground cursor-pointer"
      >
        {copied ? (
          <Check className="h-3 w-3 text-status-green-accent" aria-hidden="true" />
        ) : (
          <Copy className="h-3 w-3" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}

export function AuditTimeline({
  complaintId,
  defaultCollapsed = false,
}: {
  complaintId: string;
  defaultCollapsed?: boolean;
}) {
  const [collapsed, setCollapsed] = React.useState(defaultCollapsed);
  const { data, error, isLoading, mutate } = useSWR(
    complaintId ? ["audit.list", complaintId] : null,
    ([, id]) => getAuditTrail(id),
  );

  const events = [...(data?.events ?? [])].sort(
    (a, b) => a.sequence - b.sequence,
  );

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <div>
          <CardTitle className="text-base">Audit Log</CardTitle>
          <p className="text-xs text-foreground-secondary">
            Tamper-evident hash-linked log
          </p>
        </div>

        <div className="flex items-center gap-2">
          {data ? (
            data.chain_valid ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-status-green-border bg-status-green-bg px-2.5 py-0.5 text-xs font-semibold text-status-green-fg">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Chain verified
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-status-red-border bg-status-red-bg px-2.5 py-0.5 text-xs font-semibold text-status-red-fg">
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                Chain broken
              </span>
            )
          ) : null}

          {defaultCollapsed ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setCollapsed((v) => !v)}
              aria-expanded={!collapsed}
            >
              {collapsed ? (
                <>
                  Show <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                </>
              ) : (
                <>
                  Hide <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                </>
              )}
            </Button>
          ) : null}
        </div>
      </CardHeader>

      {!collapsed ? (
        <CardContent className="space-y-2 pt-0">
          {isLoading ? (
            <Skeleton className="h-28 w-full" />
          ) : error ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-status-red-border bg-status-red-bg p-3 text-xs text-status-red-fg">
              <span>{error.message}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => mutate()}
                className="bg-surface"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                Retry
              </Button>
            </div>
          ) : events.length === 0 ? (
            <p className="text-xs text-foreground-muted">
              No audit events recorded yet.
            </p>
          ) : (
            <div className="space-y-1">
              {events.map((evt, index) => (
                <React.Fragment key={`${evt.sequence}-${evt.current_hash}`}>
                  {index > 0 ? (
                    <div
                      className="flex justify-center py-0.5 text-foreground-muted"
                      aria-hidden="true"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                    </div>
                  ) : null}
                  <div className="rounded-xl border border-border bg-background/70 p-3.5 transition-colors hover:bg-background">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-xs font-semibold text-foreground">
                        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-muted px-1.5 font-mono text-[10px] font-bold text-foreground-secondary">
                          #{evt.sequence}
                        </span>
                        <span>{evt.action.replaceAll("_", " ")}</span>
                      </span>
                      <span className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11px] font-medium text-foreground-secondary">
                        {ROLE_LABELS[evt.actor_role] ?? evt.actor_role}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] tabular-nums text-foreground-muted">
                      {formatTimestamp(evt.created_at)}
                    </p>
                    <div className="mt-2 space-y-0.5 border-t border-border/80 pt-2">
                      <HashValue label="Prev" value={evt.previous_hash} />
                      <HashValue label="Curr" value={evt.current_hash} />
                    </div>
                  </div>
                </React.Fragment>
              ))}
            </div>
          )}
        </CardContent>
      ) : null}
    </Card>
  );
}
