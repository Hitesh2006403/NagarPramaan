"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  RefreshCw,
} from "lucide-react";
import useSWR from "swr";
import { AuthenticityBanner } from "@/components/evidence/AuthenticityBanner";
import { CameraCapture } from "@/components/field/CameraCapture";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";
import { Skeleton } from "@/components/shared/Skeleton";
import { StatusChip } from "@/components/shared/StatusChip";
import { useToast } from "@/components/shared/Toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { EvidenceAuthenticity, UploadEvidenceResponse } from "@/lib/client/contract";
import { getContractorJobs, runAiCompare } from "@/lib/client/api";
import { formatComplaintId } from "@/lib/client/format";
import { useWards } from "@/lib/client/use-wards";

export default function ContractorJobDetailPage() {
  const params = useParams<{ id: string }>();
  const jobId = params?.id ?? "";
  const { showToast } = useToast();
  const { getWardName } = useWards();

  const { data, error, isLoading, mutate } = useSWR(
    "contractor.jobs",
    getContractorJobs,
  );

  const [cameraMode, setCameraMode] = React.useState<"BEFORE" | "AFTER" | null>(
    null,
  );
  const [aiPhase, setAiPhase] = React.useState<
    "idle" | "running" | "done" | "failed"
  >("idle");
  const [lastUploadAuth, setLastUploadAuth] = React.useState<{
    type: "BEFORE" | "AFTER";
    authenticity: EvidenceAuthenticity;
  } | null>(null);

  const job = data?.jobs.find((j) => j.id === jobId);

  const triggerAiCompare = async (complaintId: string) => {
    setAiPhase("running");
    try {
      await runAiCompare({ complaint_id: complaintId });
      setAiPhase("done");
      await mutate();
    } catch {
      setAiPhase("failed");
    }
  };

  const handleUploadSuccess = async (
    type: "BEFORE" | "AFTER",
    response?: UploadEvidenceResponse,
  ) => {
    setCameraMode(null);
    if (response?.authenticity) {
      setLastUploadAuth({ type, authenticity: response.authenticity });
    }
    showToast({
      title:
        response?.authenticity?.verification_status === "SUSPICIOUS"
          ? `${type} photo flagged as Suspicious`
          : `${type} geo-tagged evidence uploaded`,
      description: response?.warning,
      tone:
        response?.authenticity?.verification_status === "SUSPICIOUS"
          ? "error"
          : "success",
    });
    await mutate();

    if (type === "AFTER" && job) {
      await triggerAiCompare(job.complaint_id);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error) {
    return (
      <Card className="border-status-red-border">
        <CardContent className="flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-status-red-fg">{error.message}</p>
          <Button variant="outline" size="sm" onClick={() => mutate()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!job) {
    return (
      <EmptyState
        title="Job not found"
        description="This job may have been reassigned or is not in your queue."
        action={
          <Link
            href="/contractor/dashboard"
            className="inline-flex h-10 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-white"
          >
            Back to jobs
          </Link>
        }
      />
    );
  }

  const captureType: "BEFORE" | "AFTER" | null =
    job.status === "ASSIGNED" || job.status === "REASSIGNED"
      ? "BEFORE"
      : job.status === "IN_PROGRESS"
        ? "AFTER"
        : null;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link
        href="/contractor/dashboard"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground-secondary hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        All assigned jobs
      </Link>

      <PageHeader
        title={job.title}
        description={`${formatComplaintId(job.complaint_id)} · ${getWardName(job.ward_id)}`}
        badge={<StatusChip status={job.status} />}
      />

      {job.reopen_reason ? (
        <div className="rounded-2xl border border-status-amber-border bg-status-amber-bg p-4 text-status-amber-fg">
          <p className="flex items-center gap-1.5 text-sm font-bold">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            Sent back for further repair
          </p>
          <p className="mt-1 text-sm">“{job.reopen_reason}”</p>
        </div>
      ) : null}

      {cameraMode ? (
        <CameraCapture
          complaintId={job.complaint_id}
          evidenceType={cameraMode}
          wardName={getWardName(job.ward_id)}
          referencePhotoUrl={job.before_photo_url}
          onSuccess={handleUploadSuccess}
          onCancel={() => setCameraMode(null)}
        />
      ) : (
        <>
          {lastUploadAuth ? (
            <AuthenticityBanner
              authenticity={lastUploadAuth.authenticity}
              label={`${lastUploadAuth.type} Photo & GPS Check`}
            />
          ) : null}
          <Card>
            <CardContent className="space-y-3 p-4 sm:p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-foreground-muted">
                Reference photo
              </p>
              <img
                src={job.before_photo_url}
                alt="Reference photo"
                onError={() => void mutate()}
                className="max-h-72 w-full rounded-xl border border-border object-cover bg-muted"
              />
            </CardContent>
          </Card>

          {aiPhase === "running" ? (
            <Card className="border-status-violet-border bg-status-violet-bg">
              <CardContent className="p-4 text-sm font-medium text-status-violet-fg">
                Running AI check...
              </CardContent>
            </Card>
          ) : aiPhase === "done" ? (
            <Card className="border-status-teal-border bg-status-teal-bg">
              <CardContent className="flex items-start gap-3 p-4 text-sm text-status-teal-fg">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                <span>
                  Evidence submitted. The update has been sent to the citizen
                  and ward officer for review.
                </span>
              </CardContent>
            </Card>
          ) : aiPhase === "failed" ? (
            <Card className="border-status-amber-border bg-status-amber-bg">
              <CardContent className="flex flex-col items-start justify-between gap-3 p-4 sm:flex-row sm:items-center">
                <span className="text-sm font-medium text-status-amber-fg">
                  AI check pending, try again
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void triggerAiCompare(job.complaint_id)}
                  className="bg-surface"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Retry AI check
                </Button>
              </CardContent>
            </Card>
          ) : null}

          {captureType ? (
            <Button
              type="button"
              size="lg"
              onClick={() => setCameraMode(captureType)}
              className="w-full"
            >
              <Camera className="h-5 w-5" aria-hidden="true" />
              {captureType === "BEFORE" ? "Capture BEFORE" : "Capture AFTER"}
            </Button>
          ) : (
            <Card>
              <CardContent className="flex items-center gap-2.5 p-4 text-sm font-medium text-status-teal-fg">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                Evidence submitted — awaiting citizen and officer review.
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
