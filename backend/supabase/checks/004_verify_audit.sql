-- Run this in Supabase SQL Editor after executing 003_audit.sql
-- Verifies the audit functions exist and checks security/execute grants.

SELECT
  p.proname AS function_name,
  CASE WHEN p.prosecdef THEN 'SECURITY DEFINER' ELSE 'SECURITY INVOKER' END AS security_mode,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can_execute,
  has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_role_can_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'format_audit_timestamp',
    'compute_audit_hash',
    'append_audit_event',
    'apply_transition',
    'verify_audit_chain'
  )
ORDER BY p.proname;
