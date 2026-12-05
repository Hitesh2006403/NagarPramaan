"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, Clock, RefreshCw } from "lucide-react";
import useSWR from "swr";
import { AiPendingCard, AiResultCard } from "@/components/ai/AiResultCard";
import { AuditTimeline } from "@/components/audit/AuditTimeline";
import { AuthenticityBanner } from "@/components/evidence/AuthenticityBanner";
import { PageHeader } from "@/components/shared/PageHeader";
import { Skeleton } from "@/components/shared/Skeleton";
import { StatusChip } from "@/components/shared/StatusChip";
import { useToast } from "@/components/shared/Toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ApiError,
  getComplaintById,
  submitCitizenResponse,
} from "@/lib/client/api";
import { type CitizenResponseInput } from "@/lib/client/contract";
import { formatComplaintId, formatTimestamp } from "@/lib/client/format";
import { useOnlineStatus } from "@/lib/client/use-online";
import { cn } from "@/lib/utils";

const RESPONSE_OPTIONS: {
  value: CitizenResponseInput;
  label: string;
  tone: string;
}[] = [
  {
    value: "FIXED",
    label: "Fixed",
    tone: "border-status-green-border bg-status-green-bg text-status-green-fg hover:opacity-90",
  },
  {
    value: "PARTIALLY_FIXED",
    label: "Partially fixed",
    tone: "border-status-amber-border bg-status-amber-bg text-status-amber-fg hover:opacity-90",
  },
  {
    value: "NOT_FIXED",
    label: "Not fixed",
    tone: "border-status-red-border bg-status-red-bg text-status-red-fg hover:opacity-90",
  },
];

export default function CitizenComplaintDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  const { showToast } = useToast();
  const isOnline = useOnlineStatus();

  const { data, error, isLoading, mutate } = useSWR(
    id ? ["complaints.detail", id] : null,
    ([, complaintId]) => getComplaintById(complaintId),
  );

  const [comment, setComment] = React.useState("");
  const [confirmChoice, setConfirmChoice] =
    React.useState<CitizenResponseInput | null>(null);
  const [sending, setSending] = React.useState(false);
  const [justResponded, setJustResponded] = React.useState(false);
  const [responseError, setResponseError] = React.useState<string | null>(null);

  const handleConfirmResponse = async () => {
    if (!confirmChoice || !data) return;
    setSending(true);
    setResponseError(null);
    try {
      await submitCitizenResponse({
        complaint_id: data.id,
        response: confirmChoice,
        comment: comment.trim() || undefined,
      });
      setConfirmChoice(null);
      setJustResponded(true);
      showToast({ title: "Response recorded", tone: "success" });
      await mutate();
    } catch (err) {
      setResponseError(
        err instanceof Error ? err.message : "Could not send response.",
      );
    } finally {
      setSending(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-52 w-full" />
      </div>
    );
  }

  if (error) {
    const isUnavailable =
      error instanceof ApiError && (error.status === 403 || error.status === 404);
    return (
      <Card className="mx-auto max-w-lg border-status-red-border">
        <CardContent className="space-y-4 p-6 text-center">
          <p className="font-heading text-base font-semibold text-foreground">
            {isUnavailable
              ? "This complaint isn't available to you"
              : "Could not load complaint"}
          </p>
          <p className="text-sm text-foreground-secondary">{error.message}</p>
          <div className="flex justify-center gap-3">
            {!isUnavailable ? (
              <Button variant="outline" size="sm" onClick={() => mutate()}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry
              </Button>
            ) : null}
            <Link
              href="/citizen/dashboard"
              className="inline-flex h-9 items-center rounded-xl bg-primary px-4 text-xs font-semibold text-white"
            >
              My complaints
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!data) return null;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link
        href="/citizen/dashboard"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground-secondary hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to my complaints
      </Link>

      <PageHeader
        title={data.title}
        description={`${formatComplaintId(data.id)} · ${data.category}`}
        badge={<StatusChip status={data.status} />}
      />

      {/* Timeline from server array */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Progress</CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="space-y-3">
            {data.timeline.map((entry, idx) => (
              <li
                key={`${entry.step}-${idx}`}
                className="animate-fade-up flex items-start gap-3"
                style={{ animationDelay: `${idx * 50}ms` }}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border",
                    entry.status === "DONE"
                      ? "border-primary bg-primary text-white"
                      : entry.status === "CURRENT"
                        ? "border-primary bg-primary-soft text-primary"
                        : "border-border-strong bg-surface text-foreground-muted",
                  )}
                >
                  {entry.status === "DONE" ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <Clock className="h-3 w-3" />
                  )}
                </span>
                <div className="flex flex-1 flex-wrap items-baseline justify-between gap-2">
                  <span
                    className={cn(
                      "text-sm",
                      entry.status === "CURRENT"
                        ? "font-semibold text-primary"
                        : entry.status === "DONE"
                          ? "font-medium text-foreground"
                          : "text-foreground-muted",
                    )}
                  >
                    {entry.step}
                  </span>
                  {entry.at ? (
                    <span className="text-xs text-foreground-muted">
                      {formatTimestamp(entry.at)}
                    </span>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      {/* Photos */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Photos</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <p className="mb-1.5 text-xs font-medium text-foreground-secondary">
              Reported problem
            </p>
            <img
              src={data.photo_url}
              alt="Reported problem"
              onError={() => void mutate()}
              className="max-h-64 w-full rounded-xl border border-border object-cover bg-muted"
            />
          </div>

          {data.latest_ai ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="mb-1.5 text-xs font-medium text-foreground-secondary">
                  Before repair
                </p>
                <img
                  src={data.latest_ai.before_photo_url}
                  alt="Before repair"
                  onError={() => void mutate()}
                  className="h-48 w-full rounded-xl border border-border object-cover bg-muted"
                />
              </div>
              <div>
                <p className="mb-1.5 text-xs font-medium text-foreground-secondary">
                  After repair
                </p>
                <img
                  src={data.latest_ai.after_photo_url}
                  alt="After repair"
                  onError={() => void mutate()}
                  className="h-48 w-full rounded-xl border border-border object-cover bg-muted"
                />
              </div>
            </div>
          ) : null}

          {data.geo_verification?.report ? (
            <AuthenticityBanner
              authenticity={data.geo_verification.report}
              label="Citizen Report Geo-Tag Check"
            />
          ) : null}
          {data.geo_verification?.before ? (
            <AuthenticityBanner
              authenticity={data.geo_verification.before}
              label="Contractor BEFORE Geo-Tag Check"
            />
          ) : null}
          {data.geo_verification?.after ? (
            <AuthenticityBanner
              authenticity={data.geo_verification.after}
              label="Contractor AFTER Geo-Tag Check"
            />
          ) : null}
        </CardContent>
      </Card>

      {/* AI Result Card */}
      {data.latest_ai ? (
        <AiResultCard assessment={data.latest_ai} />
      ) : data.status === "EVIDENCE_SUBMITTED" ? (
        <AiPendingCard />
      ) : null}

      {/* Citizen Response */}
      {data.status === "AWAITING_CITIZEN" ? (
        <Card className="border-status-amber-border">
          <CardHeader>
            <CardTitle className="text-base text-status-amber-fg">
              Awaiting your response
            </CardTitle>
            <p className="text-xs text-foreground-secondary">
              Tell us if the repair resolved your issue. Your response goes to the
              ward officer for final review—choosing Fixed does not close the
              complaint on its own.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="citizen-comment"
                className="block text-xs font-medium text-foreground"
              >
                Optional note
              </label>
              <textarea
                id="citizen-comment"
                rows={2}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Share any details for the officer..."
                className="w-full rounded-xl border border-border-strong bg-surface p-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary"
              />
            </div>

            {confirmChoice ? (
              <div className="space-y-3 rounded-xl border border-border bg-background p-4">
                <p className="text-sm font-medium text-foreground">
                  Confirm sending{" "}
                  <strong className="font-semibold">
                    {
                      RESPONSE_OPTIONS.find((o) => o.value === confirmChoice)
                        ?.label
                    }
                  </strong>
                  ? This cannot be undone from here.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={sending || !isOnline}
                    onClick={handleConfirmResponse}
                  >
                    {sending ? "Sending..." : "Confirm & send"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={sending}
                    onClick={() => setConfirmChoice(null)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-3">
                {RESPONSE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={!isOnline}
                    onClick={() => setConfirmChoice(opt.value)}
                    className={cn(
                      "min-h-[44px] rounded-xl border px-4 text-sm font-semibold transition-transform active:scale-[0.97] disabled:opacity-50 cursor-pointer",
                      opt.tone,
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {responseError ? (
              <p className="text-xs font-medium text-status-red-fg">
                {responseError}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : justResponded ? (
        <Card className="border-status-teal-border bg-status-teal-bg/40">
          <CardContent className="p-5 text-sm text-status-teal-fg">
            <p className="font-semibold">Thank you for your feedback.</p>
            <p className="mt-1 text-xs">
              The ward officer will review the evidence and your response before
              making the final decision.
            </p>
          </CardContent>
        </Card>
      ) : data.citizen_response &&
        data.citizen_response !== "AWAITING_RESPONSE" ? (
        <Card>
          <CardContent className="p-4 text-sm">
            <span className="text-foreground-secondary">Your response: </span>
            <span className="font-semibold text-foreground">
              {data.citizen_response.replaceAll("_", " ")}
            </span>
          </CardContent>
        </Card>
      ) : null}

      {/* Officer decision */}
      {data.latest_decision ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Officer Decision</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            <p className="font-semibold text-foreground">
              {data.latest_decision.decision.replaceAll("_", " ")}
            </p>
            <p className="text-foreground-secondary">
              {data.latest_decision.reason}
            </p>
            <p className="text-xs text-foreground-muted">
              {formatTimestamp(data.latest_decision.created_at)}
            </p>
          </CardContent>
        </Card>
      ) : null}

      <AuditTimeline complaintId={data.id} defaultCollapsed />

      <p className="text-center text-xs text-foreground-muted">
        If you disagree with the final outcome, you may escalate using the
        official municipal grievance or appeal route.
      </p>
    </div>
  );
}
