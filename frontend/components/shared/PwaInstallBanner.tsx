"use client";

import * as React from "react";
import { Download, Share, Smartphone, X } from "lucide-react";
import { useI18n } from "@/components/shared/LanguageProvider";
import { Button } from "@/components/ui/button";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "nagarpramaan_pwa_dismissed_v1";

export function PwaInstallBanner() {
  const { lang } = useI18n();
  const [deferredPrompt, setDeferredPrompt] =
    React.useState<BeforeInstallPromptEvent | null>(null);
  const [showIosGuide, setShowIosGuide] = React.useState(false);
  const [dismissed, setDismissed] = React.useState(true);
  const [iosModalOpen, setIosModalOpen] = React.useState(false);

  React.useEffect(() => {
    if (typeof window === "undefined") return;

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    if (isStandalone) return;

    try {
      if (window.sessionStorage.getItem(DISMISS_KEY) === "true") {
        return;
      }
    } catch {
      // ignore storage failure
    }

    setDismissed(false);

    const ua = window.navigator.userAgent || "";
    const isIos = /iPhone|iPad|iPod/i.test(ua) && !/CriOS|FxiOS/i.test(ua);
    if (isIos) {
      setShowIosGuide(true);
    }

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const dismiss = () => {
    setDismissed(true);
    setIosModalOpen(false);
    try {
      window.sessionStorage.setItem(DISMISS_KEY, "true");
    } catch {
      // ignore
    }
  };

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt().catch(() => {});
    const choice = await deferredPrompt.userChoice.catch(() => ({ outcome: "dismissed" }));
    if (choice.outcome === "accepted") {
      setDeferredPrompt(null);
      dismiss();
    }
  };

  if (dismissed || (!deferredPrompt && !showIosGuide)) {
    return null;
  }

  return (
    <>
      <div
        role="region"
        aria-label="Install NagarPramaan App"
        className="border-b border-primary/20 bg-primary-soft/80 px-4 py-2 text-xs text-foreground backdrop-blur"
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary text-white">
              <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <p className="truncate font-medium">
              {lang === "kn"
                ? "ತ್ವರಿತ ಕ್ಯಾಮೆರಾ ಮತ್ತು GPS ಪ್ರವೇಶಕ್ಕಾಗಿ ನಗರಪ್ರಮಾಣ್ ಆ್ಯಪ್ ಇನ್‌ಸ್ಟಾಲ್ ಮಾಡಿ"
                : "Install NagarPramaan on your phone for instant camera & GPS access"}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {deferredPrompt ? (
              <Button
                type="button"
                size="sm"
                onClick={() => void handleInstall()}
                className="h-8 min-h-0 px-3 text-xs"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {lang === "kn" ? "ಇನ್‌ಸ್ಟಾಲ್" : "Install"}
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setIosModalOpen(true)}
                className="h-8 min-h-0 bg-surface px-3 text-xs"
              >
                <Share className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {lang === "kn" ? "ಹೋಮ್ ಸ್ಕ್ರೀನ್‌ಗೆ ಸೇರಿಸಿ" : "Add to Home Screen"}
              </Button>
            )}
            <button
              type="button"
              onClick={dismiss}
              aria-label="Dismiss install banner"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-foreground-secondary hover:bg-muted hover:text-foreground"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {iosModalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Add NagarPramaan to iPhone Home Screen"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-4 sm:items-center"
        >
          <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-5 shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-base font-bold text-foreground">
                Add to iPhone Home Screen
              </h3>
              <button
                type="button"
                onClick={() => setIosModalOpen(false)}
                aria-label="Close instructions"
                className="rounded-lg p-1.5 text-foreground-muted hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ol className="list-decimal space-y-2 pl-5 text-xs leading-relaxed text-foreground-secondary">
              <li>
                Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
              </li>
              <li>
                Scroll down and tap <strong>Add to Home Screen</strong>.
              </li>
              <li>
                Tap <strong>Add</strong> to launch NagarPramaan full-screen like an app.
              </li>
            </ol>
            <Button
              type="button"
              className="w-full"
              onClick={() => setIosModalOpen(false)}
            >
              Got it
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );
}
