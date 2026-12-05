-- NagarPramaan Secure Photo Verification Extensions
-- Adds perceptual hash, SHA-256 hash, trusted server upload timestamp, and
-- civic verification_status ('VERIFIED' | 'SUSPICIOUS' | 'PENDING_REVIEW').

ALTER TABLE public.evidence_authenticity
  ADD COLUMN IF NOT EXISTS verification_status text
    CHECK (verification_status IS NULL OR verification_status IN ('VERIFIED', 'SUSPICIOUS', 'PENDING_REVIEW')),
  ADD COLUMN IF NOT EXISTS sha256_hash text,
  ADD COLUMN IF NOT EXISTS perceptual_hash text,
  ADD COLUMN IF NOT EXISTS server_timestamp timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_evidence_authenticity_perceptual_hash
  ON public.evidence_authenticity (perceptual_hash)
  WHERE perceptual_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_evidence_authenticity_sha256_hash
  ON public.evidence_authenticity (sha256_hash)
  WHERE sha256_hash IS NOT NULL;
