-- NagarPramaan Nearby Citizen Verification Migration (009)
-- Adds:
-- 1. Citizen last-known GPS coordinates (`profiles.last_lat`, `last_lng`, `last_location_at`)
-- 2. Independent nearby verification attribution (`citizen_responses.verification_source`, `distance_meters`)
-- 3. `public.citizen_notifications` table for notifying nearby registered citizens after repair
-- 4. Strict RLS policies protecting notification integrity and verification authenticity

-- ============================================================================
-- 1. CITIZEN PROXIMITY COORDINATES
-- ============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS last_lat double precision,
  ADD COLUMN IF NOT EXISTS last_lng double precision,
  ADD COLUMN IF NOT EXISTS last_location_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_profiles_role_ward
  ON public.profiles (role, ward_id);

-- ============================================================================
-- 2. CITIZEN_RESPONSES: OWNER vs INDEPENDENT NEARBY CITIZEN
-- ============================================================================

ALTER TABLE public.citizen_responses
  ADD COLUMN IF NOT EXISTS verification_source text NOT NULL DEFAULT 'OWNER'
    CHECK (verification_source IN ('OWNER', 'NEARBY_CITIZEN')),
  ADD COLUMN IF NOT EXISTS distance_meters integer;

CREATE INDEX IF NOT EXISTS idx_citizen_responses_complaint_source
  ON public.citizen_responses (complaint_id, verification_source, created_at DESC);

DROP POLICY IF EXISTS citizen_responses_select ON public.citizen_responses;
CREATE POLICY citizen_responses_select ON public.citizen_responses
  FOR SELECT TO authenticated
  USING (
    citizen_id = auth.uid()
    OR public.is_complaint_owner(complaint_id)
    OR public.is_complaint_ward_officer(complaint_id)
    OR public.current_user_role() = 'ADMIN'
  );

DROP POLICY IF EXISTS citizen_responses_insert_citizen ON public.citizen_responses;
CREATE POLICY citizen_responses_insert_citizen ON public.citizen_responses
  FOR INSERT TO authenticated
  WITH CHECK (
    public.current_user_role() = 'CITIZEN'
    AND citizen_id = auth.uid()
    AND verification_source = 'OWNER'
    AND public.is_complaint_owner(complaint_id)
  );

-- ============================================================================
-- 3. CITIZEN NOTIFICATIONS FOR COMPLETED NEARBY REPAIRS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.citizen_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  complaint_id uuid NOT NULL REFERENCES public.complaints(id) ON DELETE CASCADE,
  notification_type text NOT NULL
    CHECK (notification_type IN ('NEARBY_REPAIR_READY', 'REPAIR_DISPUTED', 'REPAIR_VERIFIED')),
  repair_round integer NOT NULL DEFAULT 1 CHECK (repair_round >= 1),
  title text NOT NULL,
  message text NOT NULL,
  title_kn text,
  message_kn text,
  distance_meters integer,
  is_read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, complaint_id, notification_type, repair_round)
);

CREATE INDEX IF NOT EXISTS idx_citizen_notifications_user_unread
  ON public.citizen_notifications (user_id, is_read, created_at DESC);

ALTER TABLE public.citizen_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS citizen_notifications_select_own ON public.citizen_notifications;
CREATE POLICY citizen_notifications_select_own ON public.citizen_notifications
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS citizen_notifications_update_read_own ON public.citizen_notifications;
CREATE POLICY citizen_notifications_update_read_own ON public.citizen_notifications
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

REVOKE INSERT, DELETE ON public.citizen_notifications FROM authenticated, anon;
