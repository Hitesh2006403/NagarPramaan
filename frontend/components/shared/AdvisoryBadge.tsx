import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

export function AdvisoryBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-status-violet-border bg-status-violet-bg px-2.5 py-0.5 text-xs font-semibold text-status-violet-fg",
        className,
      )}
    >
      <Sparkles className="h-3 w-3" aria-hidden="true" />
      Advisory
    </span>
  );
}
