-- NagarPramaan Phase 8 Migration: Aggregate-Only Accountability Dashboard RPC
-- Enforces OFFICER/ADMIN authorization inside the database function, counts
-- complaints (not child rows) over the last 30 days, and returns zero PII/IDs.

CREATE OR REPLACE FUNCTION public.get_dashboard_metrics(p_ward_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text;
  v_to timestamptz := now();
  v_from timestamptz := v_to - interval '30 days';
  v_total integer := 0;
  v_claimed_complete integer := 0;
  v_verified_complete integer := 0;
  v_further_repair_required integer := 0;
  v_evidence_insufficient integer := 0;
  v_awaiting_citizen_response integer := 0;
  v_disputes_under_review integer := 0;
  v_simulated boolean := false;
  v_percent double precision := 0;
  v_by_ward jsonb := '[]'::jsonb;
BEGIN
  v_role := public.current_user_role();
  IF v_role IS NULL OR v_role NOT IN ('OFFICER', 'ADMIN') THEN
    RAISE EXCEPTION 'Only officers and admins may access dashboard aggregates'
      USING ERRCODE = '42501';
  END IF;

  WITH scoped_complaints AS (
    SELECT
      c.id,
      c.ward_id,
      c.status,
      c.is_simulated,
      EXISTS (
        SELECT 1
        FROM public.evidence e
        WHERE e.complaint_id = c.id
          AND e.evidence_type = 'AFTER'
      ) AS has_after,
      (
        SELECT od.decision
        FROM public.officer_decisions od
        WHERE od.complaint_id = c.id
        ORDER BY od.created_at DESC, od.id DESC
        LIMIT 1
      ) AS latest_decision
    FROM public.complaints c
    WHERE c.created_at >= v_from
      AND c.created_at <= v_to
      AND (p_ward_id IS NULL OR c.ward_id = p_ward_id)
  )
  SELECT
    COUNT(*)::integer,
    COUNT(*) FILTER (WHERE has_after)::integer,
    COUNT(*) FILTER (WHERE status = 'VERIFIED_COMPLETE')::integer,
    COUNT(*) FILTER (WHERE latest_decision = 'FURTHER_REPAIR_REQUIRED')::integer,
    COUNT(*) FILTER (WHERE latest_decision = 'EVIDENCE_INSUFFICIENT')::integer,
    COUNT(*) FILTER (WHERE status = 'AWAITING_CITIZEN')::integer,
    COUNT(*) FILTER (WHERE status = 'DISPUTE_REVIEW')::integer,
    COALESCE(BOOL_OR(is_simulated), false)
  INTO
    v_total,
    v_claimed_complete,
    v_verified_complete,
    v_further_repair_required,
    v_evidence_insufficient,
    v_awaiting_citizen_response,
    v_disputes_under_review,
    v_simulated
  FROM scoped_complaints;

  IF v_claimed_complete = 0 THEN
    v_percent := 0;
  ELSE
    v_percent := ROUND((v_verified_complete::numeric * 100.0) / v_claimed_complete, 1)::double precision;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'ward_id', w.id,
        'ward_name', w.name,
        'numerator', COALESCE(wc.numerator, 0),
        'denominator', COALESCE(wc.denominator, 0)
      )
      ORDER BY w.name ASC
    ),
    '[]'::jsonb
  )
  INTO v_by_ward
  FROM public.wards w
  LEFT JOIN (
    SELECT
      c.ward_id,
      COUNT(*) FILTER (WHERE c.status = 'VERIFIED_COMPLETE')::integer AS numerator,
      COUNT(*) FILTER (
        WHERE EXISTS (
          SELECT 1
          FROM public.evidence e
          WHERE e.complaint_id = c.id
            AND e.evidence_type = 'AFTER'
        )
      )::integer AS denominator
    FROM public.complaints c
    WHERE c.created_at >= v_from
      AND c.created_at <= v_to
    GROUP BY c.ward_id
  ) wc ON wc.ward_id = w.id
  WHERE p_ward_id IS NULL OR w.id = p_ward_id;

  RETURN jsonb_build_object(
    'period', jsonb_build_object(
      'from', to_char(v_from AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'to', to_char(v_to AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
    ),
    'counts', jsonb_build_object(
      'total', v_total,
      'claimed_complete', v_claimed_complete,
      'verified_complete', v_verified_complete,
      'further_repair_required', v_further_repair_required,
      'evidence_insufficient', v_evidence_insufficient,
      'awaiting_citizen_response', v_awaiting_citizen_response,
      'disputes_under_review', v_disputes_under_review
    ),
    'verified_closure_rate', jsonb_build_object(
      'numerator', v_verified_complete,
      'denominator', v_claimed_complete,
      'percent', v_percent
    ),
    'by_ward', v_by_ward,
    'simulated', v_simulated
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_dashboard_metrics(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dashboard_metrics(uuid) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
