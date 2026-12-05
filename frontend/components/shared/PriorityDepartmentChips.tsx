"use client";

import { AlertCircle, Building2, Flame, ShieldAlert } from "lucide-react";
import { useI18n } from "@/components/shared/LanguageProvider";
import {
  DEPARTMENT_LABELS,
  type ComplaintPriority,
  type Department,
} from "@/lib/client/contract";
import {
  DEPARTMENT_LABELS_I18N,
  PRIORITY_LABELS_I18N,
} from "@/lib/i18n/translations";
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
  const { lang } = useI18n();
  const styles: Record<ComplaintPriority, string> = {
    HIGH: "border-status-red-border bg-status-red-bg text-status-red-fg",
    MEDIUM: "border-status-amber-border bg-status-amber-bg text-status-amber-fg",
    LOW: "border-border-strong bg-muted text-foreground-secondary",
  };

  const label = PRIORITY_LABELS_I18N[lang][priority] ?? priority;
  const voteSuffix =
    typeof voteCount === "number"
      ? lang === "kn"
        ? ` · ${voteCount} ಮತ${voteCount === 1 ? "" : "ಗಳು"}`
        : ` · ${voteCount} vote${voteCount === 1 ? "" : "s"}`
      : "";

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
        {compact || lang === "kn" ? label : `${label} priority`}
        {voteSuffix}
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
  const { lang } = useI18n();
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
      {DEPARTMENT_LABELS_I18N[lang][department] ?? DEPARTMENT_LABELS[department] ?? department}
    </span>
  );
}
