import { Sparkles } from "lucide-react";
import { AdvisoryBadge } from "@/components/shared/AdvisoryBadge";
import { SimulatedBadge } from "@/components/shared/SimulatedBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { USE_MOCKS_MASTER } from "@/lib/client/api-config";
import { type AiAssessment, type AiOutcome } from "@/lib/client/contract";
import { formatTimestamp } from "@/lib/client/format";

const OUTCOME_LABELS: Record<AiOutcome, string> = {
  VISIBLE_IMPROVEMENT: "Visible improvement",
  PARTIAL_IMPROVEMENT: "Partial improvement",
  NO_CLEAR_IMPROVEMENT: "No clear improvement",
  UNABLE_TO_COMPARE: "Unable to compare",
};

export function AiResultCard({ assessment }: { assessment: AiAssessment }) {
  const isMock = USE_MOCKS_MASTER || /\bMOCK\b/i.test(assessment.model);

  return (
    <Card className="animate-ai-settle border-status-violet-border bg-status-violet-bg/35">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
        <CardTitle className="flex items-center gap-2 text-base text-status-violet-fg">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          {OUTCOME_LABELS[assessment.outcome]}
        </CardTitle>
        <div className="flex items-center gap-1.5">
          <AdvisoryBadge />
          {isMock ? <SimulatedBadge label="MOCK" /> : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="leading-relaxed text-foreground">{assessment.reason}</p>

        <div className="grid grid-cols-2 gap-2 rounded-xl border border-status-violet-border/70 bg-surface p-3 text-xs sm:grid-cols-3">
          <div>
            <span className="block text-foreground-muted">Same location</span>
            <span className="font-semibold text-foreground">
              {assessment.same_location_confidence}
            </span>
          </div>
          <div>
            <span className="block text-foreground-muted">Photo quality</span>
            <span className="font-semibold text-foreground">
              Before: {assessment.image_quality.before} · After:{" "}
              {assessment.image_quality.after}
            </span>
          </div>
          {assessment.severity !== null ? (
            <div>
              <span className="block text-foreground-muted">Severity</span>
              <span className="font-semibold text-foreground">
                {assessment.severity}
              </span>
            </div>
          ) : null}
        </div>

        {assessment.limitations.length > 0 ? (
          <div className="space-y-1">
            <p className="text-xs font-semibold text-foreground-secondary">
              Limitations
            </p>
            <ul className="list-disc space-y-1 pl-4 text-xs text-foreground-secondary">
              {assessment.limitations.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-status-violet-border/50 pt-2.5 text-xs text-foreground-secondary">
          <span>
            Advisory only — a human officer makes the final decision.
          </span>
          <span className="font-mono text-[11px] text-foreground-muted">
            {assessment.model} · {formatTimestamp(assessment.created_at)}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

export function AiPendingCard({
  onRunCheck,
  running,
  errorMessage,
}: {
  onRunCheck?: () => void;
  running?: boolean;
  errorMessage?: string | null;
}) {
  return (
    <Card className="border-status-violet-border bg-status-violet-bg/30">
      <CardContent className="flex flex-col items-start justify-between gap-3 p-5 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <p className="font-heading text-sm font-semibold text-status-violet-fg">
              {errorMessage ? "AI check pending, try again" : "AI check pending"}
            </p>
            <AdvisoryBadge />
          </div>
          <p className="mt-1 text-xs text-foreground-secondary">
            {errorMessage ??
              "The automated visual comparison has not completed yet."}
          </p>
        </div>
        {onRunCheck ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={running}
            onClick={onRunCheck}
            className="bg-surface"
          >
            {running ? "Running check..." : "Run AI check"}
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
