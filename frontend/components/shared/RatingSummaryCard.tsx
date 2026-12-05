import { Star } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import type { ContractorRating, WardRating } from "@/lib/client/contract";
import { cn } from "@/lib/utils";

function formatHours(hours: number | null): string {
  if (hours === null || !Number.isFinite(hours)) return "—";
  if (hours < 24) return `${hours.toFixed(1)} hrs`;
  return `${(hours / 24).toFixed(1)} days`;
}

export function RatingSummaryCard({
  kind,
  name,
  rating,
  compact = false,
}: {
  kind: "ward" | "contractor";
  name: string;
  rating: WardRating | ContractorRating;
  compact?: boolean;
}) {
  const starVal = rating.has_sufficient_data ? rating.star_rating : null;
  const onTimePct =
    kind === "contractor" && "on_time_pct" in rating ? rating.on_time_pct : null;

  const secondaryMetricLabel = kind === "contractor" ? "On-Time" : "Satisfaction";
  const secondaryMetricVal =
    kind === "contractor"
      ? onTimePct !== null
        ? `${onTimePct}%`
        : "—"
      : rating.satisfaction_pct !== null
        ? `${rating.satisfaction_pct}%`
        : "—";

  const hasActivity =
    rating.completed_complaints > 0 ||
    rating.ratings_count > 0 ||
    rating.verification_pct !== null;

  return (
    <Card className="border-border/80">
      <CardContent className={cn("space-y-3", compact ? "p-3.5" : "p-4")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-foreground-muted">
              {kind === "ward" ? "Ward Rating" : "Contractor Rating"}
            </p>
            <h3 className="truncate font-heading text-sm font-semibold text-foreground">
              {name}
            </h3>
          </div>

          {starVal !== null ? (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-900">
              <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" aria-hidden="true" />
              <span className="tabular-nums">{starVal.toFixed(1)} / 5</span>
            </div>
          ) : (
            <span className="inline-flex items-center rounded-full border border-border bg-muted px-2.5 py-0.5 text-[11px] font-medium text-foreground-secondary">
              {rating.completed_complaints}/{rating.min_sample_threshold} verified
            </span>
          )}
        </div>

        {hasActivity ? (
          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="rounded-lg bg-muted/50 px-2.5 py-1.5">
              <p className="text-[10px] text-foreground-muted">Verified</p>
              <p className="font-semibold tabular-nums text-foreground">
                {rating.completed_complaints}
                {rating.verification_pct !== null ? ` (${rating.verification_pct}%)` : ""}
              </p>
            </div>
            <div className="rounded-lg bg-muted/50 px-2.5 py-1.5">
              <p className="text-[10px] text-foreground-muted">Avg Time</p>
              <p className="font-semibold tabular-nums text-foreground">
                {formatHours(rating.avg_completion_hours)}
              </p>
            </div>
            <div className="rounded-lg bg-muted/50 px-2.5 py-1.5">
              <p className="text-[10px] text-foreground-muted">
                {secondaryMetricLabel}
              </p>
              <p className="font-semibold tabular-nums text-foreground">
                {secondaryMetricVal}
              </p>
            </div>
          </div>
        ) : (
          <p className="text-xs text-foreground-muted">
            No completed repairs yet — score publishes after{" "}
            {rating.min_sample_threshold} verified completions.
          </p>
        )}

        {(rating.overdue_complaints > 0 || rating.disputed_complaints > 0) && (
          <div className="flex flex-wrap gap-2 text-[11px]">
            {rating.overdue_complaints > 0 ? (
              <span className="rounded bg-status-red-bg px-2 py-0.5 font-medium text-status-red-fg">
                Overdue: {rating.overdue_complaints}
              </span>
            ) : null}
            {rating.disputed_complaints > 0 ? (
              <span className="rounded bg-status-amber-bg px-2 py-0.5 font-medium text-status-amber-fg">
                Disputed: {rating.disputed_complaints}
              </span>
            ) : null}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
