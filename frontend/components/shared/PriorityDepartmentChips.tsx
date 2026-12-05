import { AlertCircle, Building2, Flame, ShieldAlert } from "lucide-react";
import {
  DEPARTMENT_LABELS,
  type ComplaintPriority,
  type Department,
} from "@/lib/client/contract";
import { cn } from "@/lib/utils";

export function PriorityChip({
  priority = "LOW",
  voteCount,
  compact = false,
}: {
  priority?: ComplaintPriority;
  voteCount?: number;
  compact?: boolean;
}) {
  const styles: Record<ComplaintPriority, string> = {
    HIGH: "border-status-red-border bg-status-red-bg text-status-red-fg",
    MEDIUM: "border-status-amber-border bg-status-amber-bg text-status-amber-fg",
    LOW: "border-border-strong bg-muted text-foreground-secondary",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
        styles[priority],
      )}
    >
      {priority === "HIGH" ? (
        <Flame className="h-3 w-3 shrink-0" aria-hidden="true" />
      ) : priority === "MEDIUM" ? (
        <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
      ) : null}
      <span>
        {compact ? priority : `${priority} priority`}
        {typeof voteCount === "number" ? ` · ${voteCount} vote${voteCount === 1 ? "" : "s"}` : ""}
      </span>
    </span>
  );
}

export function DepartmentBadge({
  department,
  needsManualReview,
}: {
  department?: Department | null;
  needsManualReview?: boolean;
}) {
  if (!department) return null;
  const isManual = needsManualReview || department === "MANUAL_REVIEW";

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold",
        isManual
          ? "border-status-amber-border bg-status-amber-bg text-status-amber-fg"
          : "border-primary/20 bg-primary-soft/60 text-primary",
      )}
    >
      {isManual ? (
        <ShieldAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
      ) : (
        <Building2 className="h-3 w-3 shrink-0" aria-hidden="true" />
      )}
      {DEPARTMENT_LABELS[department] ?? department}
    </span>
  );
}
