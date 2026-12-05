"use client";

import * as React from "react";
import { useI18n } from "@/components/shared/LanguageProvider";
import { type ComplaintStatus } from "@/lib/client/contract";
import { STATUS_LABELS_I18N } from "@/lib/i18n/translations";
import { cn } from "@/lib/utils";

interface StatusMeta {
  label: string;
  classes: string;
}

const STATUS_MAP: Record<ComplaintStatus, StatusMeta> = {
  SUBMITTED: {
    label: "Submitted",
    classes:
      "bg-status-neutral-bg text-status-neutral-fg border-status-neutral-border",
  },
  ASSIGNED: {
    label: "Assigned",
    classes:
      "bg-status-indigo-bg text-status-indigo-fg border-status-indigo-border",
  },
  IN_PROGRESS: {
    label: "Repair in progress",
    classes:
      "bg-status-teal-bg text-status-teal-fg border-status-teal-border",
  },
  EVIDENCE_SUBMITTED: {
    label: "Evidence submitted",
    classes:
      "bg-status-teal-bg text-status-teal-fg border-status-teal-border",
  },
  AI_ASSESSED: {
    label: "AI checked",
    classes:
      "bg-status-violet-bg text-status-violet-fg border-status-violet-border",
  },
  AWAITING_CITIZEN: {
    label: "Awaiting citizen",
    classes:
      "bg-status-amber-bg text-status-amber-fg border-status-amber-border",
  },
  CITIZEN_ACCEPTS: {
    label: "Citizen says fixed",
    classes:
      "bg-status-teal-bg text-status-teal-fg border-status-teal-border",
  },
  CITIZEN_REJECTS: {
    label: "Citizen disputes",
    classes:
      "bg-status-red-bg text-status-red-fg border-status-red-border",
  },
  OFFICER_REVIEW: {
    label: "Officer review",
    classes:
      "bg-status-indigo-bg text-status-indigo-fg border-status-indigo-border",
  },
  DISPUTE_REVIEW: {
    label: "Dispute under review",
    classes:
      "bg-status-red-bg text-status-red-fg border-status-red-border",
  },
  FURTHER_REPAIR_REQUIRED: {
    label: "Further repair required",
    classes:
      "bg-status-red-bg text-status-red-fg border-status-red-border",
  },
  REASSIGNED: {
    label: "Sent back for repair",
    classes:
      "bg-status-amber-bg text-status-amber-fg border-status-amber-border",
  },
  VERIFIED_COMPLETE: {
    label: "Verified complete",
    classes:
      "bg-status-green-bg text-status-green-fg border-status-green-border",
  },
};

export interface StatusChipProps {
  status: ComplaintStatus | string;
  className?: string;
}

export function StatusChip({ status, className }: StatusChipProps) {
  const { lang } = useI18n();
  const meta = (STATUS_MAP as Record<string, StatusMeta | undefined>)[status];
  const label =
    (STATUS_LABELS_I18N[lang] as Record<string, string | undefined>)[status] ??
    meta?.label ??
    status;
  const toneClasses =
    meta?.classes ??
    "bg-status-neutral-bg text-status-neutral-fg border-status-neutral-border";

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap transition-colors duration-200",
        toneClasses,
        className,
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {label}
    </span>
  );
}
