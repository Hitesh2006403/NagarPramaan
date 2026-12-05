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

  return (
    <Card className="border-border/80">
      <CardContent className={cn("space-y-3", compact ? "p-3.5" : "p-4")}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-foreground-muted">
              {kind === "ward" ? "Ward Performance Rating" : "Contractor Performance Rating"}
            </p>
            <h3 className="truncate font-heading text-sm font-semibold text-foreground">
              {name}
            </h3>
          </div>

          {starVal !== null ? (
            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-900">
              <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" aria-hidden="true" />
              <span className="tabular-nums">{starVal.toFixed(2)} / 5</span>
            </div>
          ) : (
            <span className="inline-flex items-center rounded-full border border-border-strong bg-muted px-2.5 py-1 text-[11px] font-semibold text-foreground-secondary">
              Insufficient data ({rating.completed_complaints}/{rating.min_sample_threshold})
            </span>
          )}
        </div>

        {/* Visual star bar */}
        {starVal !== null ? (
          <div className="flex items-center gap-1" aria-label={`Rated ${starVal.toFixed(2)} out of 5 stars`}>
            {[1, 2, 3, 4, 5].map((i) => (
              <Star
                key={i}
                className={cn(
                  "h-3.5 w-3.5",
                  i <= Math.round(starVal)
                    ? "fill-amber-400 text-amber-500"
                    : "text-border-strong",
                )}
                aria-hidden="true"
              />
            ))}
            <span className="ml-1.5 text-[11px] text-foreground-muted">
              Based on {rating.ratings_count} citizen response{rating.ratings_count === 1 ? "" : "s"}
            </span>
          </div>
        ) : (
          <p className="text-[11px] text-foreground-muted">
            Needs {rating.min_sample_threshold} verified completions before publishing a star score ({rating.ratings_count} citizen feedback{rating.ratings_count === 1 ? "" : "s"} recorded).
          </p>
        )}

        <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <div className="rounded-lg bg-muted/50 px-2.5 py-1.5">
            <p className="text-[10px] text-foreground-muted">Completed</p>
            <p className="font-semibold tabular-nums text-foreground">
              {rating.completed_complaints}
            </p>
          </div>
          <div className="rounded-lg bg-muted/50 px-2.5 py-1.5">
            <p className="text-[10px] text-foreground-muted">Verified %</p>
            <p className="font-semibold tabular-nums text-foreground">
              {rating.verification_pct !== null ? `${rating.verification_pct}%` : "—"}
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
              {kind === "contractor" ? "On-Time %" : "Satisfaction"}
            </p>
            <p className="font-semibold tabular-nums text-foreground">
              {kind === "contractor"
                ? onTimePct !== null
                  ? `${onTimePct}%`
                  : "—"
                : rating.satisfaction_pct !== null
                  ? `${rating.satisfaction_pct}%`
                  : "—"}
            </p>
          </div>
        </div>

        {(rating.overdue_complaints > 0 ||
          rating.disputed_complaints > 0 ||
          rating.unanswered_complaints > 0) && (
          <div className="flex flex-wrap gap-2 text-[11px] text-foreground-secondary">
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
            {rating.unanswered_complaints > 0 ? (
              <span className="rounded bg-muted px-2 py-0.5 text-foreground-muted">
                Unanswered: {rating.unanswered_complaints} (not penalized)
              </span>
            ) : null}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
