-- NagarPramaan Phase 0A Base Migration
-- Tables, Google OAuth profile integration, anti-escalation constraints,
-- non-recursive RLS helpers, RLS policies, and private evidence storage bucket.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. TABLES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.wards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text,
  full_name text,
  avatar_url text,
  role text NOT NULL DEFAULT 'CITIZEN'
    CHECK (role IN ('CITIZEN', 'CONTRACTOR', 'OFFICER', 'ADMIN')),
  ward_id uuid REFERENCES public.wards(id),
  approved boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Prevent duplicate profiles for the same email address (case-insensitive)
CREATE UNIQUE INDEX IF NOT EXISTS profiles_email_lower_unique
  ON public.profiles (lower(email))
  WHERE email IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.complaints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  citizen_id uuid NOT NULL REFERENCES public.profiles(id),
  title text NOT NULL,
  description text NOT NULL,
  category text NOT NULL
    CHECK (category IN ('ROAD', 'DRAINAGE', 'FOOTPATH', 'STREETLIGHT')),
  ward_id uuid NOT NULL REFERENCES public.wards(id),
  latitude double precision,
  longitude double precision,
  status text NOT NULL DEFAULT 'SUBMITTED'
    CHECK (status IN (
      'SUBMITTED',
      'ASSIGNED',
      'IN_PROGRESS',
      'EVIDENCE_SUBMITTED',
      'AI_ASSESSED',
      'AWAITING_CITIZEN',
      'CITIZEN_ACCEPTS',
      'CITIZEN_REJECTS',
      'OFFICER_REVIEW',
      'DISPUTE_REVIEW',
      'FURTHER_REPAIR_REQUIRED',
      'REASSIGNED',
      'VERIFIED_COMPLETE'
    )),
  is_simulated boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id uuid NOT NULL REFERENCES public.complaints(id) ON DELETE CASCADE,
  uploaded_by uuid NOT NULL REFERENCES public.profiles(id),
  evidence_type text NOT NULL CHECK (evidence_type IN ('REPORT', 'BEFORE', 'AFTER')),
  image_path text NOT NULL,
  image_hash text NOT NULL,
  latitude double precision,
  longitude double precision,
  gps_accuracy double precision,
  captured_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  idempotency_key uuid NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS public.assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id uuid NOT NULL REFERENCES public.complaints(id) ON DELETE CASCADE,
  contractor_id uuid NOT NULL REFERENCES public.profiles(id),
  officer_id uuid NOT NULL REFERENCES public.profiles(id),
  assigned_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.ai_assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id uuid NOT NULL REFERENCES public.complaints(id) ON DELETE CASCADE,
  before_evidence_id uuid NOT NULL REFERENCES public.evidence(id),
  after_evidence_id uuid NOT NULL REFERENCES public.evidence(id),
  outcome text NOT NULL
    CHECK (outcome IN (
      'VISIBLE_IMPROVEMENT',
      'PARTIAL_IMPROVEMENT',
      'NO_CLEAR_IMPROVEMENT',
      'UNABLE_TO_COMPARE'
    )),
  reason text NOT NULL,
  same_location_confidence text NOT NULL
    CHECK (same_location_confidence IN ('LOW', 'MEDIUM', 'HIGH')),
  image_quality jsonb NOT NULL,
  limitations jsonb NOT NULL DEFAULT '[]'::jsonb,
  severity text CHECK (severity IS NULL OR severity IN ('SMALL', 'MEDIUM', 'SEVERE')),
  model text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.citizen_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id uuid NOT NULL REFERENCES public.complaints(id) ON DELETE CASCADE,
  citizen_id uuid NOT NULL REFERENCES public.profiles(id),
  response text NOT NULL CHECK (response IN ('FIXED', 'PARTIALLY_FIXED', 'NOT_FIXED')),
  comment text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.officer_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id uuid NOT NULL REFERENCES public.complaints(id) ON DELETE CASCADE,
  officer_id uuid NOT NULL REFERENCES public.profiles(id),
  decision text NOT NULL
    CHECK (decision IN (
      'VERIFIED_COMPLETE',
      'FURTHER_REPAIR_REQUIRED',
      'EVIDENCE_INSUFFICIENT',
      'DISPUTE_UNDER_REVIEW'
    )),
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.reopen_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id uuid NOT NULL REFERENCES public.complaints(id) ON DELETE CASCADE,
  officer_id uuid NOT NULL REFERENCES public.profiles(id),
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.consent_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id),
  purpose text NOT NULL,
  version text NOT NULL,
  consented_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id uuid NOT NULL REFERENCES public.complaints(id) ON DELETE CASCADE,
  sequence integer NOT NULL CHECK (sequence > 0),
  actor_id uuid NOT NULL REFERENCES public.profiles(id),
  actor_role text NOT NULL CHECK (actor_role IN ('CITIZEN', 'CONTRACTOR', 'OFFICER', 'ADMIN')),
  action text NOT NULL,
  payload_hash text NOT NULL,
  previous_hash text NOT NULL,
  current_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (complaint_id, sequence)
);

-- ============================================================================
-- 2. INDEXES
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles (role);
CREATE INDEX IF NOT EXISTS idx_profiles_ward_id ON public.profiles (ward_id);

CREATE INDEX IF NOT EXISTS idx_complaints_citizen_id ON public.complaints (citizen_id);
CREATE INDEX IF NOT EXISTS idx_complaints_ward_id ON public.complaints (ward_id);
CREATE INDEX IF NOT EXISTS idx_complaints_status ON public.complaints (status);
CREATE INDEX IF NOT EXISTS idx_complaints_created_at ON public.complaints (created_at);

CREATE INDEX IF NOT EXISTS idx_evidence_complaint_id ON public.evidence (complaint_id);
CREATE INDEX IF NOT EXISTS idx_assignments_complaint_id ON public.assignments (complaint_id);
CREATE INDEX IF NOT EXISTS idx_assignments_contractor_id ON public.assignments (contractor_id);
CREATE INDEX IF NOT EXISTS idx_ai_assessments_complaint_id ON public.ai_assessments (complaint_id);
CREATE INDEX IF NOT EXISTS idx_citizen_responses_complaint_id ON public.citizen_responses (complaint_id);
CREATE INDEX IF NOT EXISTS idx_officer_decisions_complaint_id ON public.officer_decisions (complaint_id);
CREATE INDEX IF NOT EXISTS idx_reopen_events_complaint_id ON public.reopen_events (complaint_id);
CREATE INDEX IF NOT EXISTS idx_consent_records_user_id ON public.consent_records (user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_complaint_id ON public.audit_logs (complaint_id);

-- ============================================================================
-- 3. SIGN-UP TRIGGER & COLUMN PROTECTION (Google OAuth & Anti-Escalation)
-- ============================================================================

-- Every newly registered user (including first-time Google OAuth users) is
-- assigned role = 'CITIZEN' and approved = false. Client/OAuth metadata
-- cannot grant CONTRACTOR, OFFICER, or ADMIN roles.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_full_name text;
  v_avatar_url text;
BEGIN
  v_full_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''),
    NULLIF(trim(NEW.raw_user_meta_data->>'name'), '')
  );
  v_avatar_url := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data->>'avatar_url'), ''),
    NULLIF(trim(NEW.raw_user_meta_data->>'picture'), '')
  );

  INSERT INTO public.profiles (id, email, full_name, avatar_url, role, ward_id, approved)
  VALUES (NEW.id, NEW.email, v_full_name, v_avatar_url, 'CITIZEN', NULL, false)
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Keep updated_at current and block authenticated clients from altering sensitive columns
CREATE OR REPLACE FUNCTION public.guard_profile_updates()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_user = 'authenticated' THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.approved IS DISTINCT FROM OLD.approved
       OR NEW.ward_id IS DISTINCT FROM OLD.ward_id
       OR NEW.email IS DISTINCT FROM OLD.email THEN
      RAISE EXCEPTION 'Authenticated users cannot modify role, approved, ward_id, or email directly';
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profile_updates ON public.profiles;
CREATE TRIGGER trg_guard_profile_updates
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_profile_updates();

-- Column-level privileges: authenticated users may update ONLY full_name
REVOKE UPDATE ON public.profiles FROM authenticated, anon;
GRANT UPDATE (full_name) ON public.profiles TO authenticated;

-- ============================================================================
-- 4. NON-RECURSIVE SECURITY DEFINER HELPERS FOR RLS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.current_user_ward()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT ward_id FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_approved_contractor(uid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = uid
      AND role = 'CONTRACTOR'
      AND approved = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_complaint_owner(cid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.complaints
    WHERE id = cid
      AND citizen_id = auth.uid()
  );
$$;

-- Current contractor is the contractor on the newest assignment row for cid
CREATE OR REPLACE FUNCTION public.is_complaint_assigned_contractor(cid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    public.is_approved_contractor(auth.uid())
    AND (
      SELECT a.contractor_id
      FROM public.assignments a
      WHERE a.complaint_id = cid
      ORDER BY a.assigned_at DESC, a.id DESC
      LIMIT 1
    ) = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_complaint_ward_officer(cid uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.complaints c
    JOIN public.profiles p ON p.id = auth.uid()
    WHERE c.id = cid
      AND p.role = 'OFFICER'
      AND p.ward_id IS NOT NULL
      AND p.ward_id = c.ward_id
  );
$$;

-- Officers cannot read contractor profiles directly under the RLS plan;
-- this helper exposes only id and full_name of approved contractors to officers.
CREATE OR REPLACE FUNCTION public.list_approved_contractors()
RETURNS TABLE (id uuid, full_name text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.current_user_role() <> 'OFFICER' THEN
    RAISE EXCEPTION 'Only officers may list approved contractors' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT p.id, COALESCE(p.full_name, 'Contractor') AS full_name
  FROM public.profiles p
  WHERE p.role = 'CONTRACTOR'
    AND p.approved = true
  ORDER BY p.full_name NULLS LAST, p.id;
END;
$$;

REVOKE ALL ON FUNCTION public.list_approved_contractors() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_approved_contractors() TO authenticated;

-- ============================================================================
-- 5. ENABLE ROW-LEVEL SECURITY ON ALL TABLES
-- ============================================================================

ALTER TABLE public.wards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.citizen_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.officer_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reopen_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consent_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 6. RLS POLICIES
-- ============================================================================

-- wards: readable by any signed-in user
DROP POLICY IF EXISTS wards_select_authenticated ON public.wards;
CREATE POLICY wards_select_authenticated ON public.wards
  FOR SELECT TO authenticated
  USING (true);

-- profiles:
-- - users can read their own profile
-- - officers can read citizen profiles in their ward (or any profile linked to a complaint in their ward)
-- - admins can read all profiles
-- - users can update their own full_name (column privilege enforced above)
DROP POLICY IF EXISTS profiles_select_own ON public.profiles;
CREATE POLICY profiles_select_own ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid());

DROP POLICY IF EXISTS profiles_select_officer_ward ON public.profiles;
CREATE POLICY profiles_select_officer_ward ON public.profiles
  FOR SELECT TO authenticated
  USING (
    public.current_user_role() = 'OFFICER'
    AND ward_id IS NOT NULL
    AND ward_id = public.current_user_ward()
  );

DROP POLICY IF EXISTS profiles_select_admin ON public.profiles;
CREATE POLICY profiles_select_admin ON public.profiles
  FOR SELECT TO authenticated
  USING (public.current_user_role() = 'ADMIN');

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- complaints:
-- - citizens insert own (only as CITIZEN) and read own
-- - approved assigned contractors read assigned complaints
-- - officers read complaints in their ward
-- - no client update or delete policies (transitions happen via server helper)
DROP POLICY IF EXISTS complaints_insert_citizen ON public.complaints;
CREATE POLICY complaints_insert_citizen ON public.complaints
  FOR INSERT TO authenticated
  WITH CHECK (
    public.current_user_role() = 'CITIZEN'
    AND citizen_id = auth.uid()
    AND status = 'SUBMITTED'
  );

DROP POLICY IF EXISTS complaints_select_citizen ON public.complaints;
CREATE POLICY complaints_select_citizen ON public.complaints
  FOR SELECT TO authenticated
  USING (citizen_id = auth.uid());

DROP POLICY IF EXISTS complaints_select_contractor ON public.complaints;
CREATE POLICY complaints_select_contractor ON public.complaints
  FOR SELECT TO authenticated
  USING (public.is_complaint_assigned_contractor(id));

DROP POLICY IF EXISTS complaints_select_officer ON public.complaints;
CREATE POLICY complaints_select_officer ON public.complaints
  FOR SELECT TO authenticated
  USING (public.is_complaint_ward_officer(id));

-- evidence:
-- - citizens read evidence on own complaints, insert REPORT on own complaints
-- - approved assigned contractors read evidence on assigned complaints, insert BEFORE/AFTER
-- - ward officers read evidence on ward complaints
DROP POLICY IF EXISTS evidence_select_via_complaint ON public.evidence;
CREATE POLICY evidence_select_via_complaint ON public.evidence
  FOR SELECT TO authenticated
  USING (
    public.is_complaint_owner(complaint_id)
    OR public.is_complaint_assigned_contractor(complaint_id)
    OR public.is_complaint_ward_officer(complaint_id)
  );

DROP POLICY IF EXISTS evidence_insert_citizen_report ON public.evidence;
CREATE POLICY evidence_insert_citizen_report ON public.evidence
  FOR INSERT TO authenticated
  WITH CHECK (
    public.current_user_role() = 'CITIZEN'
    AND uploaded_by = auth.uid()
    AND evidence_type = 'REPORT'
    AND public.is_complaint_owner(complaint_id)
  );

DROP POLICY IF EXISTS evidence_insert_contractor ON public.evidence;
CREATE POLICY evidence_insert_contractor ON public.evidence
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_approved_contractor(auth.uid())
    AND uploaded_by = auth.uid()
    AND evidence_type IN ('BEFORE', 'AFTER')
    AND public.is_complaint_assigned_contractor(complaint_id)
  );

-- assignments:
-- - citizen reads assignments for own complaints
-- - contractor reads own assignment rows (when approved)
-- - officer reads/inserts assignments for complaints in their ward
-- - admin reads assignments
DROP POLICY IF EXISTS assignments_select_roles ON public.assignments;
CREATE POLICY assignments_select_roles ON public.assignments
  FOR SELECT TO authenticated
  USING (
    public.is_complaint_owner(complaint_id)
    OR (public.is_approved_contractor(auth.uid()) AND contractor_id = auth.uid())
    OR public.is_complaint_ward_officer(complaint_id)
    OR public.current_user_role() = 'ADMIN'
  );

DROP POLICY IF EXISTS assignments_insert_officer ON public.assignments;
CREATE POLICY assignments_insert_officer ON public.assignments
  FOR INSERT TO authenticated
  WITH CHECK (
    public.current_user_role() = 'OFFICER'
    AND officer_id = auth.uid()
    AND public.is_complaint_ward_officer(complaint_id)
    AND public.is_approved_contractor(contractor_id)
  );

-- ai_assessments:
-- - read for complaint owner, assigned contractor, ward officer (insert is service-role only)
DROP POLICY IF EXISTS ai_assessments_select_via_complaint ON public.ai_assessments;
CREATE POLICY ai_assessments_select_via_complaint ON public.ai_assessments
  FOR SELECT TO authenticated
  USING (
    public.is_complaint_owner(complaint_id)
    OR public.is_complaint_assigned_contractor(complaint_id)
    OR public.is_complaint_ward_officer(complaint_id)
  );

-- citizen_responses:
-- - citizen inserts/reads own; ward officer reads; contractor & admin none
DROP POLICY IF EXISTS citizen_responses_select ON public.citizen_responses;
CREATE POLICY citizen_responses_select ON public.citizen_responses
  FOR SELECT TO authenticated
  USING (
    (citizen_id = auth.uid() AND public.is_complaint_owner(complaint_id))
    OR public.is_complaint_ward_officer(complaint_id)
  );

DROP POLICY IF EXISTS citizen_responses_insert_citizen ON public.citizen_responses;
CREATE POLICY citizen_responses_insert_citizen ON public.citizen_responses
  FOR INSERT TO authenticated
  WITH CHECK (
    public.current_user_role() = 'CITIZEN'
    AND citizen_id = auth.uid()
    AND public.is_complaint_owner(complaint_id)
  );

-- officer_decisions:
-- - read for complaint owner, assigned contractor, ward officer; insert for ward officer
DROP POLICY IF EXISTS officer_decisions_select ON public.officer_decisions;
CREATE POLICY officer_decisions_select ON public.officer_decisions
  FOR SELECT TO authenticated
  USING (
    public.is_complaint_owner(complaint_id)
    OR public.is_complaint_assigned_contractor(complaint_id)
    OR public.is_complaint_ward_officer(complaint_id)
  );

DROP POLICY IF EXISTS officer_decisions_insert_officer ON public.officer_decisions;
CREATE POLICY officer_decisions_insert_officer ON public.officer_decisions
  FOR INSERT TO authenticated
  WITH CHECK (
    public.current_user_role() = 'OFFICER'
    AND officer_id = auth.uid()
    AND public.is_complaint_ward_officer(complaint_id)
  );

-- reopen_events:
-- - read for owner, assigned contractor, ward officer; insert for ward officer
DROP POLICY IF EXISTS reopen_events_select ON public.reopen_events;
CREATE POLICY reopen_events_select ON public.reopen_events
  FOR SELECT TO authenticated
  USING (
    public.is_complaint_owner(complaint_id)
    OR public.is_complaint_assigned_contractor(complaint_id)
    OR public.is_complaint_ward_officer(complaint_id)
  );

DROP POLICY IF EXISTS reopen_events_insert_officer ON public.reopen_events;
CREATE POLICY reopen_events_insert_officer ON public.reopen_events
  FOR INSERT TO authenticated
  WITH CHECK (
    public.current_user_role() = 'OFFICER'
    AND officer_id = auth.uid()
    AND public.is_complaint_ward_officer(complaint_id)
  );

-- consent_records:
-- - citizen reads & inserts own; contractor & officer insert own
DROP POLICY IF EXISTS consent_records_select_own ON public.consent_records;
CREATE POLICY consent_records_select_own ON public.consent_records
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() AND public.current_user_role() = 'CITIZEN');

DROP POLICY IF EXISTS consent_records_insert_own ON public.consent_records;
CREATE POLICY consent_records_insert_own ON public.consent_records
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.current_user_role() IN ('CITIZEN', 'CONTRACTOR', 'OFFICER')
  );

-- audit_logs:
-- - read-only for owner, assigned contractor, ward officer, and admin; no client insert/update/delete
DROP POLICY IF EXISTS audit_logs_select_roles ON public.audit_logs;
CREATE POLICY audit_logs_select_roles ON public.audit_logs
  FOR SELECT TO authenticated
  USING (
    public.is_complaint_owner(complaint_id)
    OR public.is_complaint_assigned_contractor(complaint_id)
    OR public.is_complaint_ward_officer(complaint_id)
    OR public.current_user_role() = 'ADMIN'
  );

-- ============================================================================
-- 7. PRIVATE STORAGE BUCKET ('evidence') & STORAGE POLICIES
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'evidence',
  'evidence',
  false,
  4194304, -- 4 MB limit
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Path format: complaints/<complaint_id>/<evidence_type>/<uuid>.<ext>
DROP POLICY IF EXISTS evidence_storage_select ON storage.objects;
CREATE POLICY evidence_storage_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'evidence'
    AND (storage.foldername(name))[1] = 'complaints'
    AND (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (
      public.is_complaint_owner(((storage.foldername(name))[2])::uuid)
      OR public.is_complaint_assigned_contractor(((storage.foldername(name))[2])::uuid)
      OR public.is_complaint_ward_officer(((storage.foldername(name))[2])::uuid)
    )
  );

DROP POLICY IF EXISTS evidence_storage_insert_citizen ON storage.objects;
CREATE POLICY evidence_storage_insert_citizen ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'evidence'
    AND (storage.foldername(name))[1] = 'complaints'
    AND (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (storage.foldername(name))[3] = 'REPORT'
    AND public.current_user_role() = 'CITIZEN'
    AND public.is_complaint_owner(((storage.foldername(name))[2])::uuid)
  );

DROP POLICY IF EXISTS evidence_storage_insert_contractor ON storage.objects;
CREATE POLICY evidence_storage_insert_contractor ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'evidence'
    AND (storage.foldername(name))[1] = 'complaints'
    AND (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (storage.foldername(name))[3] IN ('BEFORE', 'AFTER')
    AND public.is_approved_contractor(auth.uid())
    AND public.is_complaint_assigned_contractor(((storage.foldername(name))[2])::uuid)
  );
