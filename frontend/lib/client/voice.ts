"use client";

import type { AppLanguage } from "@/lib/i18n/translations";

export interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

export interface SpeechRecognitionInstanceLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error: string; message?: string }) => void) | null;
  onend: (() => void) | null;
}

interface SpeechWindow extends Window {
  SpeechRecognition?: new () => SpeechRecognitionInstanceLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionInstanceLike;
}

export function isWebSpeechRecognitionSupported(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as SpeechWindow;
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function createKannadaSpeechRecognizer(): SpeechRecognitionInstanceLike | null {
  if (typeof window === "undefined") return null;
  const w = window as SpeechWindow;
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!Ctor) return null;
  const rec = new Ctor();
  rec.lang = "kn-IN";
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  return rec;
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/**
 * Picks the best available Kannada (`kn-IN`) or Indian English (`en-IN`) TTS voice
 * in the browser and reads `text` aloud with clean cancellation/state callbacks.
 */
export function speakText(
  text: string,
  lang: AppLanguage,
  callbacks?: {
    onStart?: () => void;
    onEnd?: () => void;
    onError?: () => void;
  },
): () => void {
  if (!isSpeechSynthesisSupported() || !text.trim()) {
    callbacks?.onError?.();
    return () => {};
  }

  const synth = window.speechSynthesis;
  synth.cancel();

  const utter = new SpeechSynthesisUtterance(text.trim());
  const targetLang = lang === "kn" ? "kn-IN" : "en-IN";
  utter.lang = targetLang;
  utter.rate = 0.96;

  const voices = synth.getVoices();
  const preferredVoice =
    voices.find((v) => v.lang.toLowerCase().startsWith(lang === "kn" ? "kn" : "en-in")) ??
    voices.find((v) => v.lang.toLowerCase().startsWith(lang === "kn" ? "kn" : "en"));

  if (preferredVoice) {
    utter.voice = preferredVoice;
  }

  utter.onstart = () => callbacks?.onStart?.();
  utter.onend = () => callbacks?.onEnd?.();
  utter.onerror = () => callbacks?.onError?.();

  synth.speak(utter);

  return () => {
    try {
      synth.cancel();
    } catch {
      // ignore cleanup failures
    }
  };
}

export function stopSpeaking(): void {
  if (isSpeechSynthesisSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Could not encode audio recording."));
      }
    };
    reader.onerror = () => reject(new Error("Audio read failed."));
    reader.readAsDataURL(blob);
  });
}
