-- NagarPramaan Phase 11: Geo-Tag & AI Photo Authenticity Verification
-- Stores deterministic EXIF/GPS forensics and Gemini Vision anti-spoofing results
-- per evidence row (REPORT, BEFORE, AFTER).

CREATE TABLE IF NOT EXISTS public.evidence_authenticity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id uuid NOT NULL REFERENCES public.complaints(id) ON DELETE CASCADE,
  evidence_id uuid NOT NULL UNIQUE REFERENCES public.evidence(id) ON DELETE CASCADE,
  evidence_type text NOT NULL CHECK (evidence_type IN ('REPORT', 'BEFORE', 'AFTER')),
  verdict text NOT NULL CHECK (verdict IN ('AUTHENTIC', 'SUSPICIOUS', 'FAKE', 'UNVERIFIED')),
  confidence integer NOT NULL CHECK (confidence >= 0 AND confidence <= 100),
  is_fake boolean NOT NULL DEFAULT false,
  flags jsonb NOT NULL DEFAULT '[]'::jsonb,
  reasons jsonb NOT NULL DEFAULT '[]'::jsonb,
  summary text NOT NULL,
  exif_summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  distance_from_report_m double precision,
  model text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_evidence_authenticity_complaint_id
  ON public.evidence_authenticity (complaint_id);

CREATE INDEX IF NOT EXISTS idx_evidence_authenticity_verdict
  ON public.evidence_authenticity (verdict);

ALTER TABLE public.evidence_authenticity ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS evidence_authenticity_select_policy ON public.evidence_authenticity;
CREATE POLICY evidence_authenticity_select_policy ON public.evidence_authenticity
  FOR SELECT
  TO authenticated
  USING (
    public.is_complaint_owner(complaint_id)
    OR public.is_complaint_assigned_contractor(complaint_id)
    OR public.is_complaint_ward_officer(complaint_id)
    OR public.current_user_role() = 'ADMIN'
  );
