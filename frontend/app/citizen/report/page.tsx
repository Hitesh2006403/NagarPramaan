"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, ImagePlus, MapPin } from "lucide-react";
import { useSWRConfig } from "swr";
import { z } from "zod";
import { PageHeader } from "@/components/shared/PageHeader";
import { useToast } from "@/components/shared/Toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { createComplaint } from "@/lib/client/api";
import {
  COMPLAINT_CATEGORIES,
  CONSENT_VERSION,
} from "@/lib/client/constants";
import { useWards } from "@/lib/client/use-wards";
import { formatComplaintId } from "@/lib/client/format";
import { downscaleImageFile } from "@/lib/client/image";
import { useOnlineStatus } from "@/lib/client/use-online";
import { cn } from "@/lib/utils";

const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

const ReportFormSchema = z.object({
  title: z
    .string()
    .trim()
    .min(5, "Title must be at least 5 characters.")
    .max(120, "Title must be 120 characters or fewer."),
  description: z
    .string()
    .trim()
    .min(10, "Please describe the problem in at least 10 characters.")
    .max(1000, "Description must be 1000 characters or fewer."),
  category: z.string().min(1, "Please choose a category."),
  ward_id: z.string().min(1, "Please select a ward."),
});

export default function CitizenReportPage() {
  const { mutate } = useSWRConfig();
  const { showToast } = useToast();
  const isOnline = useOnlineStatus();
  const { wards } = useWards();

  const [step, setStep] = React.useState<1 | 2>(1);
  const [consentChecked, setConsentChecked] = React.useState(false);

  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [category, setCategory] = React.useState<string>("");
  const [wardId, setWardId] = React.useState<string>("");
  const [photoFile, setPhotoFile] = React.useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = React.useState<string | null>(null);

  const [shareLocation, setShareLocation] = React.useState(false);
  const [coords, setCoords] = React.useState<{ lat: number; lng: number } | null>(
    null,
  );
  const [locationNote, setLocationNote] = React.useState<string | null>(null);

  const [fieldError, setFieldError] = React.useState<string | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [createdId, setCreatedId] = React.useState<string | null>(null);

  React.useEffect(() => {
    return () => {
      if (photoPreview) {
        URL.revokeObjectURL(photoPreview);
      }
    };
  }, [photoPreview]);

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFieldError(null);
    const file = e.target.files?.[0];
    if (!file) {
      return;
    }
    if (!file.type.startsWith("image/")) {
      setFieldError("Please select an image file (JPG, PNG, or WebP).");
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setFieldError("Photo must be 8 MB or smaller.");
      return;
    }

    if (photoPreview) {
      URL.revokeObjectURL(photoPreview);
    }
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const handleLocationToggle = (checked: boolean) => {
    setLocationNote(null);
    if (!checked) {
      setShareLocation(false);
      setCoords(null);
      return;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setShareLocation(false);
      setLocationNote("Location is not supported in this browser. You can submit without it.");
      return;
    }

    setShareLocation(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setLocationNote("Location attached.");
      },
      () => {
        setShareLocation(false);
        setCoords(null);
        setLocationNote("Location permission was denied. You can still submit without it.");
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldError(null);
    setSubmitError(null);

    const parsed = ReportFormSchema.safeParse({
      title,
      description,
      category,
      ward_id: wardId,
    });
    if (!parsed.success) {
      setFieldError(parsed.error.issues[0]?.message ?? "Please check your inputs.");
      return;
    }
    if (!photoFile) {
      setFieldError("Please attach a photo of the issue.");
      return;
    }

    setSubmitting(true);
    try {
      const processedPhoto = await downscaleImageFile(photoFile, 1600, 0.85);
      const formData = new FormData();
      formData.append("title", parsed.data.title);
      formData.append("description", parsed.data.description);
      formData.append("category", parsed.data.category);
      formData.append("ward_id", parsed.data.ward_id);
      formData.append("consent_version", CONSENT_VERSION);
      formData.append("photo", processedPhoto);
      if (shareLocation && coords) {
        formData.append("latitude", String(coords.lat));
        formData.append("longitude", String(coords.lng));
      }

      const res = await createComplaint(formData);
      await mutate("complaints.list");
      setCreatedId(res.id);
      showToast({
        title: "Complaint submitted",
        description: `Reference ${formatComplaintId(res.id)}`,
        tone: "success",
      });
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Could not submit your complaint.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (createdId) {
    return (
      <Card className="mx-auto max-w-lg">
        <CardContent className="flex flex-col items-center p-8 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-status-teal-bg text-status-teal-fg">
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="font-heading text-xl font-bold text-foreground">
            Complaint filed
          </h1>
          <p className="mt-1 text-sm text-foreground-secondary">
            Your reference ID is{" "}
            <span className="font-mono font-semibold text-foreground">
              {formatComplaintId(createdId)}
            </span>
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href={`/citizen/complaints/${createdId}`}
              className="inline-flex h-11 items-center rounded-xl bg-primary px-5 text-sm font-semibold text-white"
            >
              Track status
            </Link>
            <Link
              href="/citizen/dashboard"
              className="inline-flex h-11 items-center rounded-xl border border-border-strong bg-surface px-5 text-sm font-semibold text-foreground"
            >
              My complaints
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <PageHeader
        title="Report an Issue"
        description={
          step === 1
            ? "Step 1 of 2 — Before you share a photo"
            : "Step 2 of 2 — Problem details"
        }
      />

      {step === 1 ? (
        <Card>
          <CardContent className="space-y-5 p-6">
            <ul className="space-y-3 text-sm leading-relaxed text-foreground-secondary">
              <li>
                <strong className="font-semibold text-foreground">
                  Why a photo is needed:
                </strong>{" "}
                A clear photo shows the exact road, drain, footpath, or streetlight
                problem before repair begins.
              </li>
              <li>
                <strong className="font-semibold text-foreground">
                  Location is optional:
                </strong>{" "}
                You choose whether to share GPS coordinates. Your ward selection is
                enough.
              </li>
              <li>
                <strong className="font-semibold text-foreground">
                  Who can see this:
                </strong>{" "}
                Your photo and report are visible to the ward officer, the assigned
                contractor, and the automated advisory comparison check.
              </li>
              <li>
                <strong className="font-semibold text-foreground">
                  Requesting deletion:
                </strong>{" "}
                Contact your ward office with your complaint reference ID to ask for
                removal of uploaded media.
              </li>
            </ul>

            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-background p-4 text-sm text-foreground">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-primary"
              />
              <span>
                I understand how this photo and report will be used and want to
                continue.
              </span>
            </label>

            <div className="flex justify-end">
              <Button
                type="button"
                disabled={!consentChecked}
                onClick={() => setStep(2)}
              >
                Continue
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-6">
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-1.5">
                <label
                  htmlFor="issue-title"
                  className="block text-sm font-medium text-foreground"
                >
                  Short title
                </label>
                <input
                  id="issue-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Deep pothole near bus stop"
                  maxLength={120}
                  className="h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 text-sm text-foreground placeholder:text-foreground-muted focus-visible:outline-2 focus-visible:outline-primary"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="issue-description"
                  className="block text-sm font-medium text-foreground"
                >
                  Description
                </label>
                <textarea
                  id="issue-description"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe the problem and landmark nearby..."
                  maxLength={1000}
                  className="w-full rounded-xl border border-border-strong bg-surface p-3.5 text-sm text-foreground placeholder:text-foreground-muted focus-visible:outline-2 focus-visible:outline-primary"
                />
              </div>

              <div className="space-y-2">
                <span className="block text-sm font-medium text-foreground">
                  Category
                </span>
                <div className="flex flex-wrap gap-2">
                  {COMPLAINT_CATEGORIES.map((cat) => {
                    const selected = category === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategory(cat)}
                        className={cn(
                          "min-h-[44px] rounded-xl border px-4 text-sm font-medium transition-colors cursor-pointer",
                          selected
                            ? "border-primary bg-primary text-white"
                            : "border-border-strong bg-surface text-foreground hover:bg-muted",
                        )}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="issue-ward"
                  className="block text-sm font-medium text-foreground"
                >
                  Ward
                </label>
                <select
                  id="issue-ward"
                  value={wardId}
                  onChange={(e) => setWardId(e.target.value)}
                  className="h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <option value="">Select a ward</option>
                  {wards.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="issue-photo"
                  className="block text-sm font-medium text-foreground"
                >
                  Photo
                </label>
                <label
                  htmlFor="issue-photo"
                  className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border-strong bg-background p-5 text-center hover:border-primary/50"
                >
                  {photoPreview ? (
                    <img
                      src={photoPreview}
                      alt="Selected issue preview"
                      className="max-h-52 rounded-xl object-contain"
                    />
                  ) : (
                    <>
                      <ImagePlus
                        className="h-7 w-7 text-foreground-muted"
                        aria-hidden="true"
                      />
                      <span className="text-sm font-medium text-foreground">
                        Tap to choose a photo
                      </span>
                      <span className="text-xs text-foreground-muted">
                        JPG, PNG or WebP up to 8 MB
                      </span>
                    </>
                  )}
                  <input
                    id="issue-photo"
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoChange}
                    className="sr-only"
                  />
                </label>
              </div>

              <div className="rounded-xl border border-border bg-background p-4">
                <label className="flex cursor-pointer items-center justify-between gap-3">
                  <span className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <MapPin className="h-4 w-4 text-primary" aria-hidden="true" />
                    Share my location (optional)
                  </span>
                  <input
                    type="checkbox"
                    checked={shareLocation}
                    onChange={(e) => handleLocationToggle(e.target.checked)}
                    className="h-4 w-4 accent-primary"
                  />
                </label>
                {locationNote ? (
                  <p className="mt-1.5 text-xs text-foreground-secondary">
                    {locationNote}
                  </p>
                ) : null}
              </div>

              {fieldError || submitError ? (
                <p
                  role="alert"
                  className="rounded-xl border border-status-red-border bg-status-red-bg px-3.5 py-2.5 text-xs font-medium text-status-red-fg"
                >
                  {fieldError ?? submitError}
                </p>
              ) : null}

              {!isOnline ? (
                <p className="text-xs text-status-red-fg">
                  You are offline. Reconnect to submit this report.
                </p>
              ) : null}

              <div className="flex items-center justify-between gap-3">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setStep(1)}
                >
                  Back
                </Button>
                <Button
                  type="submit"
                  disabled={submitting || !isOnline}
                >
                  {submitting ? "Submitting..." : "Submit complaint"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
