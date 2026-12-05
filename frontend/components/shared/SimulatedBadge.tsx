import { FlaskConical } from "lucide-react";
import { cn } from "@/lib/utils";

export function SimulatedBadge({
  label = "Simulated",
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-status-amber-border bg-status-amber-bg px-2.5 py-0.5 text-xs font-semibold text-status-amber-fg",
        className,
      )}
    >
      <FlaskConical className="h-3 w-3" aria-hidden="true" />
      {label}
    </span>
  );
}
