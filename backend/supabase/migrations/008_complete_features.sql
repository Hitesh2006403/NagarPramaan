-- NagarPramaan Complete Feature Integration Migration (008)
-- Adds:
-- 1. Configurable Ward geo-boundaries, centroids, radius, and area keywords
-- 2. AI issue classification, department mapping (PWD, BWSSB, ELECTRICAL, MUNICIPAL),
--    manual-review flagging, SLA deadlines, and immutable assignment/department history
-- 3. Citizen nearby-issue voting with atomic 7-day cooldown & concurrency locking
-- 4. Server-managed Ward Performance Ratings & Contractor Performance Ratings
-- 5. Strict Row Level Security (RLS) preventing unauthorized voting or rating edits

-- ============================================================================
-- 1. WARD GEO-BOUNDARIES & PROFILE DEPARTMENT
-- ============================================================================

ALTER TABLE public.wards
  ADD COLUMN IF NOT EXISTS center_lat double precision,
  ADD COLUMN IF NOT EXISTS center_lng double precision,
  ADD COLUMN IF NOT EXISTS radius_m double precision,
  ADD COLUMN IF NOT EXISTS boundary_geojson jsonb,
  ADD COLUMN IF NOT EXISTS keywords jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS department text
    CHECK (department IS NULL OR department IN ('PWD', 'BWSSB', 'ELECTRICAL', 'MUNICIPAL'));

-- Update profile tamper guard to also lock department changes from clients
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
       OR NEW.department IS DISTINCT FROM OLD.department
       OR NEW.email IS DISTINCT FROM OLD.email THEN
      RAISE EXCEPTION 'Authenticated users cannot modify role, approved, ward_id, department, or email directly';
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 2. COMPLAINT CLASSIFICATION, DEPARTMENT, PRIORITY, VOTES & DEADLINES
-- ============================================================================

ALTER TABLE public.complaints
  ADD COLUMN IF NOT EXISTS department text
    CHECK (department IS NULL OR department IN ('PWD', 'BWSSB', 'ELECTRICAL', 'MUNICIPAL', 'MANUAL_REVIEW')),
  ADD COLUMN IF NOT EXISTS ai_predicted_category text
    CHECK (ai_predicted_category IS NULL OR ai_predicted_category IN ('ROAD', 'DRAINAGE', 'FOOTPATH', 'STREETLIGHT')),
  ADD COLUMN IF NOT EXISTS ai_category_confidence integer
    CHECK (ai_category_confidence IS NULL OR (ai_category_confidence >= 0 AND ai_category_confidence <= 100)),
  ADD COLUMN IF NOT EXISTS ai_classification_reason text,
  ADD COLUMN IF NOT EXISTS needs_manual_review boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'LOW'
    CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH')),
  ADD COLUMN IF NOT EXISTS vote_count integer NOT NULL DEFAULT 0
    CHECK (vote_count >= 0),
  ADD COLUMN IF NOT EXISTS last_voted_at timestamptz,
  ADD COLUMN IF NOT EXISTS sla_deadline_at timestamptz NOT NULL DEFAULT (now() + interval '72 hours'),
  ADD COLUMN IF NOT EXISTS resolved_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_complaints_department ON public.complaints (department);
CREATE INDEX IF NOT EXISTS idx_complaints_priority ON public.complaints (priority);
CREATE INDEX IF NOT EXISTS idx_complaints_needs_manual_review ON public.complaints (needs_manual_review);

ALTER TABLE public.assignments
  ADD COLUMN IF NOT EXISTS deadline_at timestamptz NOT NULL DEFAULT (now() + interval '72 hours');

ALTER TABLE public.citizen_responses
  ADD COLUMN IF NOT EXISTS quality_rating integer
    CHECK (quality_rating IS NULL OR (quality_rating >= 1 AND quality_rating <= 5));

-- ============================================================================
-- 3. ASSIGNMENT / DEPARTMENT / CLASSIFICATION HISTORY
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.complaint_department_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id uuid NOT NULL REFERENCES public.complaints(id) ON DELETE CASCADE,
  previous_category text,
  new_category text NOT NULL,
  previous_department text,
  new_department text,
  previous_ward_id uuid REFERENCES public.wards(id),
  new_ward_id uuid REFERENCES public.wards(id),
  changed_by uuid REFERENCES public.profiles(id),
  actor_role text NOT NULL CHECK (actor_role IN ('SYSTEM', 'CITIZEN', 'CONTRACTOR', 'OFFICER', 'ADMIN')),
  reason text NOT NULL,
  is_ai_auto boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cdh_complaint_id
  ON public.complaint_department_history (complaint_id, created_at DESC);

ALTER TABLE public.complaint_department_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cdh_select_policy ON public.complaint_department_history;
CREATE POLICY cdh_select_policy ON public.complaint_department_history
  FOR SELECT TO authenticated
  USING (
    public.is_complaint_owner(complaint_id)
    OR public.is_complaint_assigned_contractor(complaint_id)
    OR public.is_complaint_ward_officer(complaint_id)
    OR public.current_user_role() = 'ADMIN'
  );

REVOKE INSERT, UPDATE, DELETE ON public.complaint_department_history FROM authenticated, anon;

-- ============================================================================
-- 4. CITIZEN VOTES & ATOMIC 7-DAY VOTE CASTING RPC
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.complaint_votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id uuid NOT NULL REFERENCES public.complaints(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_complaint_votes_user_window
  ON public.complaint_votes (complaint_id, user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_complaint_votes_complaint
  ON public.complaint_votes (complaint_id, created_at DESC);

ALTER TABLE public.complaint_votes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS complaint_votes_select_own_or_staff ON public.complaint_votes;
CREATE POLICY complaint_votes_select_own_or_staff ON public.complaint_votes
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_complaint_ward_officer(complaint_id)
    OR public.current_user_role() = 'ADMIN'
  );

REVOKE INSERT, UPDATE, DELETE ON public.complaint_votes FROM authenticated, anon;

-- Atomic server/RPC vote processor preventing race conditions, resolved-complaint votes,
-- priority decreases, or duplicate votes within 7 days by the same citizen.
CREATE OR REPLACE FUNCTION public.cast_complaint_vote(
  p_complaint_id uuid,
  p_citizen_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status text;
  v_old_priority text;
  v_last_vote timestamptz;
  v_vote_id uuid;
  v_vote_ts timestamptz;
  v_total_votes integer;
  v_calc_priority text;
  v_final_priority text;
  v_old_rank integer;
  v_new_rank integer;
BEGIN
  SELECT status, priority
  INTO v_status, v_old_priority
  FROM public.complaints
  WHERE id = p_complaint_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'COMPLAINT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_status = 'VERIFIED_COMPLETE' THEN
    RAISE EXCEPTION 'COMPLAINT_RESOLVED' USING ERRCODE = 'P0001';
  END IF;

  SELECT created_at
  INTO v_last_vote
  FROM public.complaint_votes
  WHERE complaint_id = p_complaint_id
    AND user_id = p_citizen_id
  ORDER BY created_at DESC
  LIMIT 1;

  IF FOUND AND v_last_vote > (now() - interval '7 days') THEN
    RAISE EXCEPTION 'VOTE_COOLDOWN:%', to_char((v_last_vote + interval '7 days') AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
      USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.complaint_votes (complaint_id, user_id)
  VALUES (p_complaint_id, p_citizen_id)
  RETURNING id, created_at INTO v_vote_id, v_vote_ts;

  SELECT COUNT(*)::integer
  INTO v_total_votes
  FROM public.complaint_votes
  WHERE complaint_id = p_complaint_id;

  IF v_total_votes >= 3 THEN
    v_calc_priority := 'HIGH';
  ELSIF v_total_votes = 2 THEN
    v_calc_priority := 'MEDIUM';
  ELSE
    v_calc_priority := 'LOW';
  END IF;

  v_old_rank := CASE v_old_priority WHEN 'HIGH' THEN 3 WHEN 'MEDIUM' THEN 2 ELSE 1 END;
  v_new_rank := CASE v_calc_priority WHEN 'HIGH' THEN 3 WHEN 'MEDIUM' THEN 2 ELSE 1 END;

  -- Priority must never decrease simply because citizens have not voted again
  IF v_new_rank >= v_old_rank THEN
    v_final_priority := v_calc_priority;
  ELSE
    v_final_priority := v_old_priority;
  END IF;

  UPDATE public.complaints
  SET
    vote_count = v_total_votes,
    priority = v_final_priority,
    last_voted_at = v_vote_ts
  WHERE id = p_complaint_id;

  RETURN jsonb_build_object(
    'vote_id', v_vote_id,
    'complaint_id', p_complaint_id,
    'vote_count', v_total_votes,
    'priority', v_final_priority,
    'voted_at', to_char(v_vote_ts AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'next_vote_available_at', to_char((v_vote_ts + interval '7 days') AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cast_complaint_vote(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cast_complaint_vote(uuid, uuid) TO service_role;

-- ============================================================================
-- 5. SEPARATE WARD & CONTRACTOR PERFORMANCE RATINGS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.ward_ratings (
  ward_id uuid PRIMARY KEY REFERENCES public.wards(id) ON DELETE CASCADE,
  star_rating numeric(3,2) CHECK (star_rating IS NULL OR (star_rating >= 1.00 AND star_rating <= 5.00)),
  has_sufficient_data boolean NOT NULL DEFAULT false,
  min_sample_threshold integer NOT NULL DEFAULT 3,
  total_complaints integer NOT NULL DEFAULT 0,
  completed_complaints integer NOT NULL DEFAULT 0,
  verified_repairs integer NOT NULL DEFAULT 0,
  disputed_complaints integer NOT NULL DEFAULT 0,
  overdue_complaints integer NOT NULL DEFAULT 0,
  unanswered_complaints integer NOT NULL DEFAULT 0,
  ratings_count integer NOT NULL DEFAULT 0,
  satisfaction_pct numeric(5,2),
  verification_pct numeric(5,2),
  avg_completion_hours numeric(8,2),
  consistency_pct numeric(5,2),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.contractor_ratings (
  contractor_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  star_rating numeric(3,2) CHECK (star_rating IS NULL OR (star_rating >= 1.00 AND star_rating <= 5.00)),
  has_sufficient_data boolean NOT NULL DEFAULT false,
  min_sample_threshold integer NOT NULL DEFAULT 3,
  total_assignments integer NOT NULL DEFAULT 0,
  completed_complaints integer NOT NULL DEFAULT 0,
  verified_repairs integer NOT NULL DEFAULT 0,
  disputed_complaints integer NOT NULL DEFAULT 0,
  overdue_complaints integer NOT NULL DEFAULT 0,
  unanswered_complaints integer NOT NULL DEFAULT 0,
  ratings_count integer NOT NULL DEFAULT 0,
  satisfaction_pct numeric(5,2),
  verification_pct numeric(5,2),
  on_time_pct numeric(5,2),
  avg_completion_hours numeric(8,2),
  consistency_pct numeric(5,2),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.ward_ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contractor_ratings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ward_ratings_select_authenticated ON public.ward_ratings;
CREATE POLICY ward_ratings_select_authenticated ON public.ward_ratings
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS contractor_ratings_select_authenticated ON public.contractor_ratings;
CREATE POLICY contractor_ratings_select_authenticated ON public.contractor_ratings
  FOR SELECT TO authenticated
  USING (true);

-- Prevent any client-side manual rating manipulation
REVOKE INSERT, UPDATE, DELETE ON public.ward_ratings FROM authenticated, anon;
REVOKE INSERT, UPDATE, DELETE ON public.contractor_ratings FROM authenticated, anon;

NOTIFY pgrst, 'reload schema';
