/**
 * Contract gaps isolated in one file (see nagarpramaan-phase-prompts.md §3):
 * - Gap 4: Ward list (no wards endpoint in API_CONTRACT.md)
 * - Gap 5: Category values (not listed in contract enums)
 * - Gap 12: Consent version constant
 */

export const CONSENT_VERSION = "v1.0-2026-12";

export interface WardOption {
  id: string;
  name: string;
}

export const WARDS: WardOption[] = [
  { id: "ward-07", name: "Ward 07 — Indiranagar Park" },
  { id: "ward-12", name: "Ward 12 — Malleswaram East" },
  { id: "ward-19", name: "Ward 19 — Jayanagar South" },
  { id: "ward-24", name: "Ward 24 — Koramangala Core" },
];

export const COMPLAINT_CATEGORIES = [
  "Road",
  "Drainage",
  "Footpath",
  "Streetlight",
] as const;

export type ComplaintCategory = (typeof COMPLAINT_CATEGORIES)[number];
