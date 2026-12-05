"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Maximize2, RefreshCw, ShieldAlert, X } from "lucide-react";
import useSWR from "swr";
import { AiPendingCard, AiResultCard } from "@/components/ai/AiResultCard";
import { AuditTimeline } from "@/components/audit/AuditTimeline";
import { AuthenticityBanner } from "@/components/evidence/AuthenticityBanner";
import { PageHeader } from "@/components/shared/PageHeader";
import { DepartmentBadge, PriorityChip } from "@/components/shared/PriorityDepartmentChips";
import { Skeleton } from "@/components/shared/Skeleton";
import { StatusChip } from "@/components/shared/StatusChip";
import { useToast } from "@/components/shared/Toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  correctComplaintClassification,
  getComplaintById,
  reopenComplaint,
  runAiCompare,
  submitOfficerDecision,
  verifyComplaintPhotos,
} from "@/lib/client/api";
import {
  COMPLAINT_CATEGORIES,
  DEPARTMENT_LABELS,
  DEPARTMENTS,
  type ComplaintCategory,
  type Department,
  type OfficerDecision,
} from "@/lib/client/contract";
import { formatComplaintId, formatTimestamp } from "@/lib/client/format";
import { useOnlineStatus } from "@/lib/client/use-online";
import { useWards } from "@/lib/client/use-wards";
import { cn } from "@/lib/utils";

const DECISION_OPTIONS: {
  value: OfficerDecision;
  label: string;
  hint: string;
}[] = [
  {
    value: "VERIFIED_COMPLETE",
    label: "Verified Complete",
    hint: "Closes the complaint with verified evidence.",
  },
  {
    value: "FURTHER_REPAIR_REQUIRED",
    label: "Further Repair Required",
    hint: "Records the decision and sends the job back to the contractor.",
  },
  {
    value: "EVIDENCE_INSUFFICIENT",
    label: "Evidence Insufficient",
    hint: "Keeps the case in officer review so you can request rework.",
  },
  {
    value: "DISPUTE_UNDER_REVIEW",
    label: "Dispute Under Review",
    hint: "Marks the complaint as under active dispute investigation.",
  },
];

export default function OfficerReviewPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  const { showToast } = useToast();
  const isOnline = useOnlineStatus();
  const { wards, getWardName } = useWards();

  const { data, error, isLoading, mutate } = useSWR(
    id ? ["complaints.detail", id] : null,
    ([, complaintId]) => getComplaintById(complaintId),
  );

  const [lightboxUrl, setLightboxUrl] = React.useState<{
    url: string;
    label: string;
  } | null>(null);

  const [aiRunning, setAiRunning] = React.useState(false);
  const [aiError, setAiError] = React.useState<string | null>(null);
  const [scanningAuth, setScanningAuth] = React.useState(false);

  const [decision, setDecision] =
    React.useState<OfficerDecision>("VERIFIED_COMPLETE");
  const [reason, setReason] = React.useState("");
  const [confirmVerify, setConfirmVerify] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [decisionSavedReopenFailed, setDecisionSavedReopenFailed] =
    React.useState(false);

  const [reopenDraft, setReopenDraft] = React.useState("");
  const [reopening, setReopening] = React.useState(false);

  const [corrCat, setCorrCat] = React.useState<ComplaintCategory>("ROAD");
  const [corrDept, setCorrDept] = React.useState<Department>("PWD");
  const [corrWard, setCorrWard] = React.useState("");
  const [corrReason, setCorrReason] = React.useState("");
  const [savingCorr, setSavingCorr] = React.useState(false);

  React.useEffect(() => {
    if (data?.latest_decision?.reason && !reopenDraft) {
      setReopenDraft(data.latest_decision.reason);
    }
  }, [data?.latest_decision?.reason, reopenDraft]);

  const dataId = data?.id;
  const dataCategory = data?.category;
  const dataDepartment = data?.department;
  const dataWardId = data?.ward_id;

  React.useEffect(() => {
    if (!dataId || !dataCategory) return;
    const catUpper = dataCategory.toUpperCase();
    if (COMPLAINT_CATEGORIES.includes(catUpper as ComplaintCategory)) {
      setCorrCat(catUpper as ComplaintCategory);
    }
    if (dataDepartment) {
      setCorrDept(dataDepartment);
    }
    if (dataWardId) {
      setCorrWard(dataWardId);
    }
  }, [dataId, dataCategory, dataDepartment, dataWardId]);

  const handleCorrectClassification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || !corrReason.trim()) return;
    setSavingCorr(true);
    try {
      await correctComplaintClassification({
        complaint_id: data.id,
        category: corrCat,
        department: corrDept,
        ward_id: corrWard || undefined,
        reason: corrReason.trim(),
      });
      setCorrReason("");
      showToast({ title: "Classification & department updated", tone: "success" });
      await mutate();
    } catch (err) {
      showToast({
        title: "Failed to update classification",
        description: err instanceof Error ? err.message : "Update failed.",
        tone: "error",
      });
    } finally {
      setSavingCorr(false);
    }
  };

  const handleRunAi = async () => {
    if (!data) return;
    setAiRunning(true);
    setAiError(null);
    try {
      await runAiCompare({ complaint_id: data.id });
      showToast({ title: "AI advisory updated", tone: "success" });
      await mutate();
    } catch (err) {
      setAiError(err instanceof Error ? err.message : "AI check failed.");
    } finally {
      setAiRunning(false);
    }
  };

  const handleScanAuthenticity = async () => {
    if (!data) return;
    setScanningAuth(true);
    try {
      await verifyComplaintPhotos(data.id);
      showToast({ title: "Evidence verification refreshed", tone: "success" });
      await mutate();
    } catch (err) {
      showToast({
        title: "Verification scan failed",
        description: err instanceof Error ? err.message : "Could not scan photos.",
        tone: "error",
      });
    } finally {
      setScanningAuth(false);
    }
  };

  const executeDecision = async () => {
    if (!data || !reason.trim()) return;
    setSubmitting(true);
    setDecisionSavedReopenFailed(false);

    try {
      await submitOfficerDecision({
        complaint_id: data.id,
        decision,
        reason: reason.trim(),
      });

      if (decision === "FURTHER_REPAIR_REQUIRED") {
        try {
          await reopenComplaint({
            complaint_id: data.id,
            reason: reason.trim(),
          });
          showToast({
            title: "Decision saved and sent back to contractor",
            tone: "success",
          });
          setReason("");
        } catch {
          setDecisionSavedReopenFailed(true);
          setReopenDraft(reason.trim());
          showToast({
            title: "Decision saved, reopen failed",
            description: "Use Retry send back to notify the contractor.",
            tone: "error",
          });
        }
      } else {
        showToast({ title: "Decision saved", tone: "success" });
        setReason("");
      }

      setConfirmVerify(false);
      await mutate();
    } catch (err) {
      showToast({
        title: "Could not save decision",
        description: err instanceof Error ? err.message : "Request failed.",
        tone: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleReopenOnly = async (reopenReason: string) => {
    if (!data || !reopenReason.trim()) return;
    setReopening(true);
    try {
      await reopenComplaint({
        complaint_id: data.id,
        reason: reopenReason.trim(),
      });
      setDecisionSavedReopenFailed(false);
      showToast({
        title: "Job sent back to contractor",
        tone: "success",
      });
      await mutate();
    } catch (err) {
      showToast({
        title: "Failed to send job back",
        description: err instanceof Error ? err.message : "Request failed.",
        tone: "error",
      });
    } finally {
      setReopening(false);
    }
  };

  if (isLoading) {
    return (
      <div className="grid gap-6 lg:grid-cols-2">
        <Skeleton className="h-80 w-full" />
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  if (error) {
    return (
      <Card className="border-status-red-border">
        <CardContent className="flex items-center justify-between gap-3 p-5">
          <p className="text-sm text-status-red-fg">{error.message}</p>
          <Button variant="outline" size="sm" onClick={() => mutate()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!data) return null;

  const citizenReply = data.citizen_response ?? "AWAITING_RESPONSE";
  const showSendBackBox =
    decisionSavedReopenFailed ||
    ((data.latest_decision?.decision === "FURTHER_REPAIR_REQUIRED" ||
      data.latest_decision?.decision === "EVIDENCE_INSUFFICIENT") &&
      data.status !== "REASSIGNED");

  return (
    <div className="space-y-6">
      <Link
        href="/officer/dashboard"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground-secondary hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to ward queue
      </Link>

      <PageHeader
        eyebrow="Ward Officer Inspection Desk"
        title={data.title}
        description={`${formatComplaintId(data.id)} · ${data.category} · ${getWardName(data.ward_id)}`}
        badge={<StatusChip status={data.status} />}
      />

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left column: complaint details & photos */}
        <div className="space-y-5 lg:col-span-7">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Complaint Details & AI Routing</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-foreground-secondary">
              <div className="flex flex-wrap items-center gap-2">
                <DepartmentBadge
                  department={data.department}
                  needsManualReview={data.needs_manual_review}
                />
                <PriorityChip priority={data.priority} voteCount={data.vote_count} />
                {data.is_overdue ? (
                  <span className="rounded-full border border-status-red-border bg-status-red-bg px-2.5 py-0.5 text-[11px] font-bold text-status-red-fg">
                    OVERDUE
                  </span>
                ) : null}
              </div>
              <p className="leading-relaxed text-foreground">
                {data.description}
              </p>
              {data.ai_classification_reason ? (
                <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-foreground-secondary">
                  AI Triage ({data.ai_category_confidence ?? "—"}% confidence): {data.ai_classification_reason}
                </p>
              ) : null}
              <p className="text-xs text-foreground-muted">
                Filed {formatTimestamp(data.created_at)}
              </p>
            </CardContent>
          </Card>

          {/* Officer classification & department correction form */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">
                Correct Category, Department or Ward
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCorrectClassification} className="space-y-3">
                <div className="grid gap-2 sm:grid-cols-3">
                  <select
                    aria-label="Correct issue category"
                    value={corrCat}
                    onChange={(e) => setCorrCat(e.target.value as ComplaintCategory)}
                    className="h-10 rounded-xl border border-border-strong bg-surface px-3 text-xs font-medium text-foreground"
                  >
                    {COMPLAINT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Correct assigned department"
                    value={corrDept}
                    onChange={(e) => setCorrDept(e.target.value as Department)}
                    className="h-10 rounded-xl border border-border-strong bg-surface px-3 text-xs font-medium text-foreground"
                  >
                    {DEPARTMENTS.map((d) => (
                      <option key={d} value={d}>
                        {DEPARTMENT_LABELS[d]}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Correct assigned ward"
                    value={corrWard}
                    onChange={(e) => setCorrWard(e.target.value)}
                    className="h-10 rounded-xl border border-border-strong bg-surface px-3 text-xs font-medium text-foreground"
                  >
                    {wards.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={corrReason}
                    onChange={(e) => setCorrReason(e.target.value)}
                    placeholder="Reason for correcting AI classification/department..."
                    className="h-10 flex-1 rounded-xl border border-border-strong bg-surface px-3 text-xs text-foreground"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    disabled={savingCorr || !corrReason.trim()}
                    className="h-10 bg-[#0F766E] text-white hover:bg-[#115E59]"
                  >
                    {savingCorr ? "Saving..." : "Save Routing"}
                  </Button>
                </div>

                {data.department_history && data.department_history.length > 0 ? (
                  <div className="space-y-1.5 border-t border-border/60 pt-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">
                      Routing & Assignment History
                    </p>
                    <ul className="space-y-1 text-xs text-foreground-secondary">
                      {data.department_history.map((h) => (
                        <li key={h.id} className="rounded bg-muted/40 px-2.5 py-1.5">
                          <span className="font-semibold text-foreground">
                            {h.new_category} → {h.new_department ?? "—"}
                          </span>{" "}
                          ({h.actor_role}) · {h.reason} · {formatTimestamp(h.created_at)}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Evidence Photos</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {data.latest_ai ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  {[
                    {
                      label: "Before repair",
                      url: data.latest_ai.before_photo_url,
                    },
                    {
                      label: "After repair",
                      url: data.latest_ai.after_photo_url,
                    },
                  ].map((photo) => (
                    <button
                      key={photo.label}
                      type="button"
                      onClick={() => setLightboxUrl(photo)}
                      className="group relative overflow-hidden rounded-xl border border-border bg-muted text-left cursor-pointer"
                    >
                      {photo.url ? (
                        <img
                          src={photo.url}
                          alt={photo.label}
                          onError={() => void mutate()}
                          className="h-60 w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-60 w-full items-center justify-center text-xs text-foreground-muted">
                          Photo unavailable
                        </div>
                      )}
                      <span className="flex items-center justify-between bg-surface px-3 py-2 text-xs font-semibold text-foreground">
                        {photo.label}
                        <Maximize2
                          className="h-3.5 w-3.5 text-foreground-muted"
                          aria-hidden="true"
                        />
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxUrl({
                        label: "Reported problem",
                        url: data.photo_url,
                      })
                    }
                    className="block w-full overflow-hidden rounded-xl border border-border bg-muted text-left cursor-pointer"
                  >
                    {data.photo_url ? (
                      <img
                        src={data.photo_url}
                        alt="Reported problem"
                        onError={() => void mutate()}
                        className="max-h-72 w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-48 w-full items-center justify-center text-xs text-foreground-muted">
                        Photo unavailable
                      </div>
                    )}
                  </button>
                  <p className="text-xs text-foreground-secondary">
                    Comparison before/after photos will appear after the AI check
                    completes.
                  </p>
                </div>
              )}

              <div className="space-y-3 border-t border-border pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-foreground-muted">
                    Photo & GPS Verification
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={scanningAuth || !isOnline}
                    onClick={() => void handleScanAuthenticity()}
                  >
                    <ShieldAlert className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    {scanningAuth ? "Verifying..." : "Re-verify Photos"}
                  </Button>
                </div>
                {data.geo_verification?.report ? (
                  <AuthenticityBanner
                    authenticity={data.geo_verification.report}
                    label="Citizen REPORT Photo"
                  />
                ) : null}
                {data.geo_verification?.before ? (
                  <AuthenticityBanner
                    authenticity={data.geo_verification.before}
                    label="Contractor BEFORE Photo"
                  />
                ) : null}
                {data.geo_verification?.after ? (
                  <AuthenticityBanner
                    authenticity={data.geo_verification.after}
                    label="Contractor AFTER Photo"
                  />
                ) : null}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right column: AI result, citizen response, decision form */}
        <div className="space-y-5 lg:col-span-5">
          {data.latest_ai ? (
            <AiResultCard assessment={data.latest_ai} />
          ) : (
            <AiPendingCard
              onRunCheck={handleRunAi}
              running={aiRunning}
              errorMessage={aiError}
            />
          )}

          {/* Citizen response */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Citizen Response & Community Verification</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">
                  Original Complainant
                </p>
                {citizenReply === "AWAITING_RESPONSE" ? (
                  <span className="inline-flex items-center rounded-full border border-status-amber-border bg-status-amber-bg px-3 py-1 text-xs font-semibold text-status-amber-fg">
                    Awaiting citizen response
                  </span>
                ) : (
                  <span
                    className={cn(
                      "inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold",
                      citizenReply === "FIXED"
                        ? "border-status-teal-border bg-status-teal-bg text-status-teal-fg"
                        : citizenReply === "PARTIALLY_FIXED"
                          ? "border-status-amber-border bg-status-amber-bg text-status-amber-fg"
                          : "border-status-red-border bg-status-red-bg text-status-red-fg",
                    )}
                  >
                    {citizenReply.replaceAll("_", " ")}
                  </span>
                )}
              </div>

              {data.nearby_verification ? (
                <div className="space-y-2 border-t border-border pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-foreground-muted">
                      Independent Nearby Citizens ({data.nearby_verification.total_count})
                    </p>
                    {data.nearby_verification.avg_quality_rating !== null ? (
                      <span className="text-xs font-bold text-amber-700">
                        {data.nearby_verification.avg_quality_rating} / 5 ★
                      </span>
                    ) : null}
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center text-[11px] font-semibold">
                    <div className="rounded-lg bg-status-green-bg px-2 py-1 text-status-green-fg">
                      Fixed: {data.nearby_verification.fixed_count}
                    </div>
                    <div className="rounded-lg bg-status-amber-bg px-2 py-1 text-status-amber-fg">
                      Partial: {data.nearby_verification.partially_fixed_count}
                    </div>
                    <div className="rounded-lg bg-status-red-bg px-2 py-1 text-status-red-fg">
                      Not fixed: {data.nearby_verification.not_fixed_count}
                    </div>
                  </div>
                  {data.nearby_verification.recent_comments.slice(0, 4).map((rc, i) => (
                    <div
                      key={`${rc.created_at}-${i}`}
                      className="rounded-lg border border-border bg-background/60 p-2 text-xs"
                    >
                      <span className="font-semibold text-foreground">
                        {rc.response.replaceAll("_", " ")}
                        {typeof rc.distance_meters === "number" ? ` (${rc.distance_meters}m)` : ""}
                      </span>
                      {rc.comment ? (
                        <p className="mt-0.5 text-foreground-secondary">{rc.comment}</p>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Recoverable / optional Send back to contractor */}
          {showSendBackBox ? (
            <Card className="border-status-amber-border bg-status-amber-bg/40">
              <CardHeader className="pb-2">
                <CardTitle className="text-base text-status-amber-fg">
                  {decisionSavedReopenFailed
                    ? "Decision saved. Sending the job back to the contractor failed."
                    : "Send back to contractor"}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <label className="block text-xs font-medium text-foreground">
                  Reopen instructions
                </label>
                <textarea
                  rows={2}
                  value={reopenDraft}
                  onChange={(e) => setReopenDraft(e.target.value)}
                  className="w-full rounded-xl border border-border-strong bg-surface p-3 text-sm text-foreground"
                />
                <Button
                  type="button"
                  size="sm"
                  disabled={!reopenDraft.trim() || reopening || !isOnline}
                  onClick={() => void handleReopenOnly(reopenDraft)}
                >
                  {reopening ? "Sending..." : "Send back to contractor"}
                </Button>
              </CardContent>
            </Card>
          ) : null}

          {/* Officer decision form */}
          <Card className="border-t-4 border-t-[#0F766E]">
            <CardHeader>
              <CardTitle className="text-base">Officer Decision Console</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                {DECISION_OPTIONS.map((opt) => (
                  <label
                    key={opt.value}
                    className={cn(
                      "flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors",
                      decision === opt.value
                        ? "border-[#0F766E] bg-[#F0FDFA]/60"
                        : "border-border bg-surface hover:bg-muted/50",
                    )}
                  >
                    <input
                      type="radio"
                      name="officer-decision"
                      checked={decision === opt.value}
                      onChange={() => {
                        setDecision(opt.value);
                        setConfirmVerify(false);
                      }}
                      className="mt-1 accent-[#0F766E]"
                    />
                    <div>
                      <span className="block text-sm font-semibold text-foreground">
                        {opt.label}
                      </span>
                      <span className="block text-xs text-foreground-secondary">
                        {opt.hint}
                      </span>
                    </div>
                  </label>
                ))}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="officer-reason"
                  className="block text-xs font-semibold uppercase tracking-wider text-foreground-secondary"
                >
                  Decision reason (recorded in audit log)
                </label>
                <textarea
                  id="officer-reason"
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Explain the evidence supporting this decision..."
                  className="w-full rounded-xl border border-border-strong bg-surface p-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-[#0F766E]"
                />
              </div>

              {confirmVerify ? (
                <div className="space-y-3 rounded-xl border border-status-green-border bg-status-green-bg/50 p-3.5">
                  <p className="text-xs font-medium text-status-green-fg">
                    Confirm marking this complaint Verified Complete? This closes
                    the complaint.
                  </p>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="success"
                      disabled={submitting || !isOnline}
                      onClick={() => void executeDecision()}
                    >
                      {submitting ? "Saving..." : "Confirm close"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={submitting}
                      onClick={() => setConfirmVerify(false)}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <Button
                  type="button"
                  disabled={!reason.trim() || submitting || !isOnline}
                  onClick={() => {
                    if (decision === "VERIFIED_COMPLETE") {
                      setConfirmVerify(true);
                    } else {
                      void executeDecision();
                    }
                  }}
                  className="w-full bg-[#0F766E] text-white hover:bg-[#115E59]"
                >
                  {submitting ? "Saving..." : "Submit decision"}
                </Button>
              )}
            </CardContent>
          </Card>

          {data.latest_decision ? (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Latest Decision</CardTitle>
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
        </div>
      </div>

      {/* Full audit history */}
      <AuditTimeline complaintId={data.id} />

      {/* Full-size photo lightbox */}
      {lightboxUrl ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightboxUrl.label}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <div
            className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-2xl bg-surface"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
              <span className="text-sm font-semibold text-foreground">
                {lightboxUrl.label}
              </span>
              <button
                type="button"
                aria-label="Close full-size image"
                onClick={() => setLightboxUrl(null)}
                className="rounded-lg p-1.5 text-foreground-secondary hover:bg-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={lightboxUrl.url}
              alt={lightboxUrl.label}
              className="max-h-[80vh] w-auto object-contain"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
