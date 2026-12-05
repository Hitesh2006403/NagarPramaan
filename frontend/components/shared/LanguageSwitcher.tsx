"use client";

import { Languages } from "lucide-react";
import { useI18n } from "@/components/shared/LanguageProvider";
import { cn } from "@/lib/utils";

export function LanguageSwitcher({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  const { lang, setLang } = useI18n();

  return (
    <div
      role="group"
      aria-label="Select application language"
      className={cn(
        "inline-flex items-center rounded-full border border-border bg-background p-0.5 shadow-2xs",
        className,
      )}
    >
      {!compact ? (
        <Languages
          className="ml-2 mr-1 h-3.5 w-3.5 text-foreground-muted"
          aria-hidden="true"
        />
      ) : null}
      <button
        type="button"
        onClick={() => setLang("en")}
        aria-pressed={lang === "en"}
        data-testid="lang-btn-en"
        className={cn(
          "cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors",
          lang === "en"
            ? "bg-primary text-white"
            : "text-foreground-secondary hover:text-foreground",
        )}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => setLang("kn")}
        aria-pressed={lang === "kn"}
        data-testid="lang-btn-kn"
        className={cn(
          "cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors",
          lang === "kn"
            ? "bg-primary text-white"
            : "text-foreground-secondary hover:text-foreground",
        )}
      >
        ಕನ್ನಡ
      </button>
    </div>
  );
}
