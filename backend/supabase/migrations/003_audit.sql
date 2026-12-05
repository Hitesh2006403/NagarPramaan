-- NagarPramaan Phase 4 Migration: Atomic Hash-Linked Audit Chain & Verification
--
-- IMPORTANT LIMITATIONS TO STATE TO JUDGES:
-- 1. A privileged actor with direct database write access who can rewrite the
--    entire audit_logs table could recompute the hash chain from sequence 1.
-- 2. Truncating/deleting the newest rows at the tail of the chain is not
--    detectable from the table alone without external checkpoints/anchors.

-- ============================================================================
-- 1. DETERMINISTIC TIMESTAMP & CANONICAL SHA-256 HASHING
-- ============================================================================

CREATE OR REPLACE FUNCTION public.format_audit_timestamp(p_ts timestamptz)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT to_char(p_ts AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"');
$$;

CREATE OR REPLACE FUNCTION public.compute_audit_hash(
  p_complaint_id uuid,
  p_sequence integer,
  p_actor_id uuid,
  p_actor_role text,
  p_action text,
  p_payload_hash text,
  p_created_at timestamptz,
  p_previous_hash text
)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT encode(
    sha256(
      convert_to(
        '{"complaint_id":' || to_json(p_complaint_id::text)::text
        || ',"sequence":' || p_sequence::text
        || ',"actor_id":' || to_json(p_actor_id::text)::text
        || ',"actor_role":' || to_json(p_actor_role)::text
        || ',"action":' || to_json(p_action)::text
        || ',"payload_hash":' || to_json(p_payload_hash)::text
        || ',"timestamp":' || to_json(public.format_audit_timestamp(p_created_at))::text
        || ',"previous_hash":' || to_json(p_previous_hash)::text
        || '}',
        'UTF8'
      )
    ),
    'hex'
  );
$$;

-- ============================================================================
-- 2. APPEND AUDIT EVENT (locks complaint row, computes previous_hash & hash)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.append_audit_event(
  p_complaint_id uuid,
  p_actor_id uuid,
  p_actor_role text,
  p_action text,
  p_payload_hash text
)
RETURNS public.audit_logs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_last_sequence integer;
  v_last_hash text;
  v_sequence integer;
  v_previous_hash text;
  v_created_at timestamptz;
  v_current_hash text;
  v_row public.audit_logs;
BEGIN
  -- Lock the parent complaint row so concurrent transactions serialize cleanly
  -- even before the first audit row exists.
  PERFORM 1 FROM public.complaints WHERE id = p_complaint_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'COMPLAINT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  SELECT sequence, current_hash
  INTO v_last_sequence, v_last_hash
  FROM public.audit_logs
  WHERE complaint_id = p_complaint_id
  ORDER BY sequence DESC
  LIMIT 1;

  IF NOT FOUND THEN
    v_sequence := 1;
    v_previous_hash := 'GENESIS';
  ELSE
    v_sequence := v_last_sequence + 1;
    v_previous_hash := v_last_hash;
  END IF;

  v_created_at := clock_timestamp();
  v_current_hash := public.compute_audit_hash(
    p_complaint_id,
    v_sequence,
    p_actor_id,
    p_actor_role,
    p_action,
    p_payload_hash,
    v_created_at,
    v_previous_hash
  );

  INSERT INTO public.audit_logs (
    complaint_id,
    sequence,
    actor_id,
    actor_role,
    action,
    payload_hash,
    previous_hash,
    current_hash,
    created_at
  )
  VALUES (
    p_complaint_id,
    v_sequence,
    p_actor_id,
    p_actor_role,
    p_action,
    p_payload_hash,
    v_previous_hash,
    v_current_hash,
    v_created_at
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

-- ============================================================================
-- 3. ATOMIC APPLY_TRANSITION (locks complaint, checks state, updates + audits)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.apply_transition(
  p_complaint_id uuid,
  p_allowed_from text[],
  p_steps jsonb,
  p_actor_id uuid,
  p_actor_role text,
  p_payload_hash text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_current_status text;
  v_step jsonb;
  v_next_status text;
  v_action text;
BEGIN
  SELECT status
  INTO v_current_status
  FROM public.complaints
  WHERE id = p_complaint_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'COMPLAINT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF NOT (v_current_status = ANY(p_allowed_from)) THEN
    RAISE EXCEPTION 'INVALID_STATE:%', v_current_status USING ERRCODE = 'P0001';
  END IF;

  IF jsonb_typeof(p_steps) <> 'array' OR jsonb_array_length(p_steps) = 0 THEN
    RAISE EXCEPTION 'STEPS_REQUIRED' USING ERRCODE = '22023';
  END IF;

  FOR v_step IN SELECT value FROM jsonb_array_elements(p_steps)
  LOOP
    v_next_status := NULLIF(trim(COALESCE(v_step->>'to_status', '')), '');
    v_action := NULLIF(trim(COALESCE(v_step->>'action', '')), '');

    IF v_action IS NULL THEN
      RAISE EXCEPTION 'STEP_ACTION_REQUIRED' USING ERRCODE = '22023';
    END IF;

    IF v_next_status IS NOT NULL AND v_next_status <> v_current_status THEN
      UPDATE public.complaints
      SET status = v_next_status
      WHERE id = p_complaint_id;
      v_current_status := v_next_status;
    END IF;

    PERFORM public.append_audit_event(
      p_complaint_id,
      p_actor_id,
      p_actor_role,
      v_action,
      p_payload_hash
    );
  END LOOP;

  RETURN v_current_status;
END;
$$;

-- Restrict append_audit_event and apply_transition strictly to service_role
REVOKE ALL ON FUNCTION public.append_audit_event(uuid, uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.append_audit_event(uuid, uuid, text, text, text) TO service_role;

REVOKE ALL ON FUNCTION public.apply_transition(uuid, text[], jsonb, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_transition(uuid, text[], jsonb, uuid, text, text) TO service_role;

-- ============================================================================
-- 4. VERIFY_AUDIT_CHAIN (SECURITY INVOKER so caller RLS still applies)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.verify_audit_chain(p_complaint_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_row public.audit_logs%ROWTYPE;
  v_expected_seq integer := 1;
  v_expected_prev text := 'GENESIS';
  v_recomputed text;
BEGIN
  FOR v_row IN
    SELECT *
    FROM public.audit_logs
    WHERE complaint_id = p_complaint_id
    ORDER BY sequence ASC
  LOOP
    IF v_row.sequence <> v_expected_seq THEN
      RETURN false;
    END IF;

    IF v_row.previous_hash <> v_expected_prev THEN
      RETURN false;
    END IF;

    v_recomputed := public.compute_audit_hash(
      v_row.complaint_id,
      v_row.sequence,
      v_row.actor_id,
      v_row.actor_role,
      v_row.action,
      v_row.payload_hash,
      v_row.created_at,
      v_row.previous_hash
    );

    IF v_row.current_hash <> v_recomputed THEN
      RETURN false;
    END IF;

    v_expected_prev := v_row.current_hash;
    v_expected_seq := v_expected_seq + 1;
  END LOOP;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_audit_chain(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_audit_chain(uuid) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
