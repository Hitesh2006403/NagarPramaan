"use client";

import * as React from "react";
import {
  CheckCircle2,
  Loader2,
  Mic,
  MicOff,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useI18n } from "@/components/shared/LanguageProvider";
import { DepartmentBadge } from "@/components/shared/PriorityDepartmentChips";
import { useToast } from "@/components/shared/Toast";
import { Button } from "@/components/ui/button";
import { parseKannadaVoiceComplaint } from "@/lib/client/api";
import type { KannadaVoiceParseResponse } from "@/lib/client/contract";
import {
  blobToBase64,
  createKannadaSpeechRecognizer,
  isSpeechSynthesisSupported,
  isWebSpeechRecognitionSupported,
  speakText,
  stopSpeaking,
  type SpeechRecognitionInstanceLike,
} from "@/lib/client/voice";
import { CATEGORY_LABELS_I18N } from "@/lib/i18n/translations";
import { cn } from "@/lib/utils";

const KANNADA_SAMPLE_PHRASES = [
  {
    labelKn: "ರಸ್ತೆ ಗುಂಡಿ (PWD)",
    labelEn: "Road Pothole",
    text: "ಇಂದಿರಾನಗರ ಬಸ್ ನಿಲ್ದಾಣದ ಹತ್ತಿರ ಮುಖ್ಯ ರಸ್ತೆಯಲ್ಲಿ ದೊಡ್ಡ ಗುಂಡಿ ಬಿದ್ದಿದೆ",
  },
  {
    labelKn: "ಚರಂಡಿ ಉಕ್ಕಿ ಹರಿಯುತ್ತಿದೆ (BWSSB)",
    labelEn: "Drainage Overflow",
    text: "ಮಲ್ಲೇಶ್ವರಂ 8ನೇ ಕ್ರಾಸ್ ಬಳಿ ಚರಂಡಿ ಕಟ್ಟಿಕೊಂಡು ಕೊಳಚೆ ನೀರು ರಸ್ತೆಗೆ ಹರಿಯುತ್ತಿದೆ",
  },
  {
    labelKn: "ಬೀದಿ ದೀಪ ಕೆಟ್ಟಿದೆ (ವಿದ್ಯುತ್)",
    labelEn: "Broken Streetlight",
    text: "ಜಯನಗರ ಉದ್ಯಾನವನದ ಹತ್ತಿರ ಬೀದಿ ದೀಪ ಕಳೆದ ಮೂರು ದಿನಗಳಿಂದ ಉರಿಯುತ್ತಿಲ್ಲ",
  },
];

export interface KannadaVoiceAssistantProps {
  onApplyStructured: (structured: {
    title: string;
    description: string;
    category: string;
    parsed: KannadaVoiceParseResponse;
  }) => void;
}

export function KannadaVoiceAssistant({
  onApplyStructured,
}: KannadaVoiceAssistantProps) {
  const { lang, t } = useI18n();
  const { showToast } = useToast();

  const [transcript, setTranscript] = React.useState("");
  const [interimText, setInterimText] = React.useState("");
  const [listening, setListening] = React.useState(false);
  const [recordingAudio, setRecordingAudio] = React.useState(false);
  const [converting, setConverting] = React.useState(false);
  const [speaking, setSpeaking] = React.useState(false);
  const [voiceError, setVoiceError] = React.useState<string | null>(null);
  const [parsedResult, setParsedResult] =
    React.useState<KannadaVoiceParseResponse | null>(null);

  const recognizerRef = React.useRef<SpeechRecognitionInstanceLike | null>(null);
  const mediaRecorderRef = React.useRef<MediaRecorder | null>(null);
  const audioChunksRef = React.useRef<Blob[]>([]);

  React.useEffect(() => {
    return () => {
      try {
        recognizerRef.current?.abort();
      } catch {
        // ignore
      }
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        mediaRecorderRef.current.stop();
      }
      stopSpeaking();
    };
  }, []);

  const applyAndSpeak = React.useCallback(
    (result: KannadaVoiceParseResponse, autoSpeak = true) => {
      setParsedResult(result);
      const chosenTitle = lang === "kn" ? result.title_kn : result.title_en;
      const chosenDesc =
        lang === "kn" ? result.description_kn : result.description_en;

      onApplyStructured({
        title: chosenTitle,
        description: chosenDesc,
        category: result.category === "UNCERTAIN" ? "AUTO" : result.category,
        parsed: result,
      });

      if (autoSpeak && isSpeechSynthesisSupported()) {
        const spokenText =
          lang === "kn"
            ? result.spoken_confirmation_kn
            : result.spoken_confirmation_kn;
        speakText(spokenText, "kn", {
          onStart: () => setSpeaking(true),
          onEnd: () => setSpeaking(false),
          onError: () => setSpeaking(false),
        });
      }
    },
    [lang, onApplyStructured],
  );

  const runConversion = async (payload: {
    transcript?: string;
    audio_base64?: string;
    mime_type?: string;
  }) => {
    setVoiceError(null);
    setConverting(true);
    try {
      const res = await parseKannadaVoiceComplaint({
        ...payload,
        preferred_lang: lang,
      });
      if (!transcript.trim() && res.original_transcript) {
        setTranscript(res.original_transcript);
      }
      applyAndSpeak(res, true);
      showToast({
        title:
          lang === "kn"
            ? "ಕನ್ನಡ ಧ್ವನಿ ದೂರಾಗಿ ಪರಿವರ್ತನೆಯಾಗಿದೆ"
            : "Kannada voice converted into structured complaint",
        tone: "success",
      });
    } catch (err) {
      setVoiceError(
        err instanceof Error
          ? err.message
          : "Unable to structure spoken complaint.",
      );
    } finally {
      setConverting(false);
    }
  };

  const handleToggleSpeech = () => {
    setVoiceError(null);
    if (listening) {
      recognizerRef.current?.stop();
      setListening(false);
      return;
    }

    if (!isWebSpeechRecognitionSupported()) {
      setVoiceError(t("speechUnsupportedNote"));
      return;
    }

    const rec = createKannadaSpeechRecognizer();
    if (!rec) {
      setVoiceError(t("speechUnsupportedNote"));
      return;
    }

    let finalAccum = transcript.trim();
    rec.onresult = (ev) => {
      let interim = "";
      for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
        const res = ev.results[i];
        const piece = res?.[0]?.transcript ?? "";
        if (res?.isFinal) {
          finalAccum = `${finalAccum} ${piece}`.trim();
          setTranscript(finalAccum);
        } else {
          interim = `${interim} ${piece}`.trim();
        }
      }
      setInterimText(interim);
    };

    rec.onerror = (ev) => {
      setListening(false);
      setInterimText("");
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        setVoiceError(
          lang === "kn"
            ? "ಮೈಕ್ರೊಫೋನ್ ಅನುಮತಿ ನಿರಾಕರಿಸಲಾಗಿದೆ. ದಯವಿಟ್ಟು ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಮೈಕ್ ಅನುಮತಿ ನೀಡಿ."
            : "Microphone permission was denied. Allow mic access or use audio/text input below.",
        );
      } else if (ev.error !== "aborted" && ev.error !== "no-speech") {
        setVoiceError(`Voice input error (${ev.error}). Try recording audio or typing Kannada.`);
      }
    };

    rec.onend = () => {
      setListening(false);
      setInterimText("");
      if (finalAccum.trim().length >= 3) {
        void runConversion({ transcript: finalAccum.trim() });
      }
    };

    recognizerRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
      setVoiceError(t("speechUnsupportedNote"));
    }
  };

  const handleToggleAudioRecorder = async () => {
    setVoiceError(null);
    if (recordingAudio && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecordingAudio(false);
      return;
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setVoiceError(t("speechUnsupportedNote"));
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };
      recorder.onstop = () => {
        for (const track of stream.getTracks()) track.stop();
        const mimeType = recorder.mimeType || "audio/webm";
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        if (blob.size < 100) return;
        void blobToBase64(blob).then((b64) =>
          runConversion({ audio_base64: b64, mime_type: mimeType }),
        );
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordingAudio(true);
    } catch {
      setVoiceError(
        lang === "kn"
          ? "ಮೈಕ್ರೊಫೋನ್ ಪ್ರವೇಶಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ."
          : "Could not access microphone for audio recording.",
      );
    }
  };

  const handleSpeakConfirmation = () => {
    if (!parsedResult) return;
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    const textToSpeak =
      lang === "kn"
        ? parsedResult.spoken_confirmation_kn
        : parsedResult.spoken_confirmation_kn;
    speakText(textToSpeak, "kn", {
      onStart: () => setSpeaking(true),
      onEnd: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  };

  return (
    <div className="rounded-2xl border border-primary/25 bg-primary-soft/35 p-4 sm:p-5 space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-primary">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {t("voiceCardEyebrow")}
          </p>
          <h3 className="font-heading text-base font-bold text-foreground">
            {t("voiceCardTitle")}
          </h3>
          <p className="text-xs leading-relaxed text-foreground-secondary">
            {t("voiceCardDesc")}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={listening ? "danger" : "primary"}
            onClick={handleToggleSpeech}
            data-testid="kannada-mic-btn"
          >
            {listening ? (
              <>
                <MicOff className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
                {t("stopListening")}
              </>
            ) : (
              <>
                <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                {t("startKannadaVoice")}
              </>
            )}
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void handleToggleAudioRecorder()}
          >
            {recordingAudio ? t("stopAudioRecording") : t("recordVoiceFallback")}
          </Button>
        </div>
      </div>

      {listening ? (
        <div className="flex items-center gap-2 rounded-xl border border-primary/30 bg-surface px-3.5 py-2 text-xs font-medium text-primary">
          <span className="h-2.5 w-2.5 rounded-full bg-red-500 animate-ping" />
          <span>{t("listeningSpeakNow")}</span>
          {interimText ? (
            <span className="ml-1 truncate text-foreground-secondary italic">
              “{interimText}”
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="space-y-2">
        <label
          htmlFor="kannada-voice-transcript"
          className="block text-[11px] font-semibold uppercase tracking-wider text-foreground-secondary"
        >
          {t("voiceTranscriptLabel")}
        </label>
        <textarea
          id="kannada-voice-transcript"
          rows={2}
          value={transcript}
          onChange={(e) => setTranscript(e.target.value)}
          placeholder={t("voiceTranscriptPlaceholder")}
          className="w-full rounded-xl border border-border-strong bg-surface p-3 text-sm text-foreground placeholder:text-foreground-muted focus-visible:outline-2 focus-visible:outline-primary"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-foreground-muted">
              {t("sampleKannadaLabel")}
            </span>
            {KANNADA_SAMPLE_PHRASES.map((sample) => (
              <button
                key={sample.labelEn}
                type="button"
                onClick={() => setTranscript(sample.text)}
                className="cursor-pointer rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11px] font-medium text-foreground-secondary transition-colors hover:border-primary/40 hover:text-primary"
              >
                {lang === "kn" ? sample.labelKn : `${sample.labelKn} · ${sample.labelEn}`}
              </button>
            ))}
          </div>

          <Button
            type="button"
            size="sm"
            disabled={converting || transcript.trim().length < 3}
            onClick={() => void runConversion({ transcript: transcript.trim() })}
            data-testid="convert-kannada-voice-btn"
          >
            {converting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                {t("convertingVoice")}
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                {t("convertToStructured")}
              </>
            )}
          </Button>
        </div>
      </div>

      {voiceError ? (
        <p
          role="alert"
          className="rounded-xl border border-status-amber-border bg-status-amber-bg px-3 py-2 text-xs font-medium text-status-amber-fg"
        >
          {voiceError}
        </p>
      ) : null}

      {parsedResult ? (
        <div
          data-testid="structured-voice-preview"
          className="rounded-xl border border-status-green-border bg-surface p-3.5 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-status-green-fg">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {t("structuredPreviewTitle")} · {t("applyToForm")}
            </span>

            <button
              type="button"
              onClick={handleSpeakConfirmation}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors",
                speaking
                  ? "border-primary bg-primary text-white"
                  : "border-border-strong bg-background text-foreground hover:bg-muted",
              )}
            >
              {speaking ? (
                <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              )}
              {speaking ? t("stopSpeaking") : t("listenInKannada")}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground">
              {t("detectedCategory")}:{" "}
              {CATEGORY_LABELS_I18N[lang][parsedResult.category] ??
                parsedResult.category}
            </span>
            <DepartmentBadge department={parsedResult.suggested_department} />
            {parsedResult.extracted_landmark ? (
              <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] text-foreground-secondary">
                {t("extractedLandmark")}: {parsedResult.extracted_landmark}
              </span>
            ) : null}
          </div>

          <p className="text-xs text-foreground-secondary">
            {parsedResult.spoken_confirmation_kn}
          </p>
        </div>
      ) : null}
    </div>
  );
}
