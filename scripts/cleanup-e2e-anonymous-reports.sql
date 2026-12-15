-- MANUAL / ONE-OFF cleanup: anonymous "E2E Test" defect reports.
--
-- Root cause: tests/integration.spec.ts runs against https://robits.fun
-- by default and submitted a real defect report (description exactly
-- 'E2E Test') while logged out on every run. Those rows have
-- user_id IS NULL, so they show as "Anonymous" in the admin dashboard
-- and per-user cleanup could never reach them. The spec now mocks the
-- submit-defect endpoint, so no new rows are created; this script
-- removes the ones that already accumulated.
--
-- How to use (Neon SQL editor or psql against the production DB):
--   1. Run the SELECTs first and eyeball the counts.
--   2. If they look right, run the DELETE inside the transaction and
--      COMMIT. If anything looks off, ROLLBACK instead.
--
-- Scope is deliberately narrow: ownerless rows only, exact test
-- descriptions only. Real user reports are untouched even if they
-- mention testing. defect_reports has no dependents, so no FK order
-- concerns. (Test *users* like rob_* are handled separately by
-- scripts/cleanup-test-users.ts --dry-run / without the flag.)

-- 1. How many rows would be deleted?
SELECT description, count(*) AS rows_to_delete,
       min(created_at) AS first_seen, max(created_at) AS last_seen
FROM defect_reports
WHERE user_id IS NULL
  AND description IN ('E2E Test', 'E2E Test Bug Report Description')
GROUP BY description;

-- 2. Sanity check: anonymous reports that would be KEPT.
SELECT count(*) AS anonymous_reports_kept
FROM defect_reports
WHERE user_id IS NULL
  AND description NOT IN ('E2E Test', 'E2E Test Bug Report Description');

-- 3. Delete (review the count, then COMMIT or ROLLBACK).
BEGIN;

DELETE FROM defect_reports
WHERE user_id IS NULL
  AND description IN ('E2E Test', 'E2E Test Bug Report Description');

-- COMMIT;
-- ROLLBACK;
