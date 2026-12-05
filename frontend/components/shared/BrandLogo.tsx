import { cn } from "@/lib/utils";

export function BrandLogo({
  dark = false,
  subtitle,
  className,
}: {
  dark?: boolean;
  subtitle?: string;
  className?: string;
}) {
  return (
    <div className={cn("inline-flex items-center gap-2.5", className)}>
      <span
        className={cn(
          "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border",
          dark
            ? "border-white/20 bg-white/10 text-white"
            : "border-primary/20 bg-primary text-white shadow-xs",
        )}
      >
        <svg
          viewBox="0 0 24 24"
          className="h-5 w-5"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M12 2.75L4.5 5.75V11.6C4.5 16.35 7.7 20.65 12 21.75C16.3 20.65 19.5 16.35 19.5 11.6V5.75L12 2.75Z"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <path
            d="M8.75 12.25L10.9 14.4L15.4 9.9"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span className="flex flex-col leading-none">
        <span
          className={cn(
            "font-heading text-base font-bold tracking-tight",
            dark ? "text-white" : "text-foreground",
          )}
        >
          NagarPramaan
        </span>
        {subtitle ? (
          <span
            className={cn(
              "mt-0.5 text-[11px] font-medium",
              dark ? "text-white/70" : "text-foreground-muted",
            )}
          >
            {subtitle}
          </span>
        ) : null}
      </span>
    </div>
  );
}
