"use client";

import * as React from "react";
import { Volume2, VolumeX } from "lucide-react";
import { useI18n } from "@/components/shared/LanguageProvider";
import { isSpeechSynthesisSupported, speakText, stopSpeaking } from "@/lib/client/voice";
import { cn } from "@/lib/utils";

export function VoiceReadAloudButton({
  textEn,
  textKn,
  size = "sm",
  className,
}: {
  textEn: string;
  textKn: string;
  size?: "xs" | "sm";
  className?: string;
}) {
  const { lang, t } = useI18n();
  const [speaking, setSpeaking] = React.useState(false);

  React.useEffect(() => {
    return () => {
      if (speaking) stopSpeaking();
    };
  }, [speaking]);

  const handleToggle = () => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    if (!isSpeechSynthesisSupported()) {
      return;
    }
    const content = lang === "kn" ? textKn : textEn;
    speakText(content, lang, {
      onStart: () => setSpeaking(true),
      onEnd: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      title={speaking ? t("stopSpeaking") : t("listenInKannada")}
      aria-label={speaking ? t("stopSpeaking") : t("listenInKannada")}
      className={cn(
        "inline-flex cursor-pointer items-center gap-1.5 rounded-lg border font-medium transition-colors",
        size === "xs"
          ? "h-7 px-2 text-[11px]"
          : "h-8 px-2.5 text-xs",
        speaking
          ? "border-primary bg-primary text-white"
          : "border-border-strong bg-surface text-foreground-secondary hover:bg-muted hover:text-foreground",
        className,
      )}
    >
      {speaking ? (
        <VolumeX className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <Volume2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
      <span>
        {speaking
          ? t("stopSpeaking")
          : lang === "kn"
            ? t("readAloudLabel")
            : t("listenInKannada")}
      </span>
    </button>
  );
}
