/**
 * Global E2E teardown: sweep defect reports the suite created.
 *
 * Per-spec cleanup (defect-reporting.spec.ts afterEach) deletes the
 * test account's own reports and fails loudly if it cannot. This
 * teardown is the backstop for crashed/interrupted runs: when
 * E2E_CLEANUP_TOKEN (a test account's auth token) is set, it calls
 * the test-delete-defect endpoint once, which deletes that account's
 * reports plus anonymous rows with the exact E2E test descriptions.
 * Without a token it is a no-op, so local runs never touch a shared
 * database by surprise.
 */
export default async function globalTeardown(): Promise<void> {
  const token = process.env.E2E_CLEANUP_TOKEN;
  if (!token) return;
  const base = (process.env.BASE_URL || "http://localhost:8888").replace(/\/$/, "");
  const res = await fetch(`${base}/.netlify/functions/test-delete-defect`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  }).catch((e) => {
    throw new Error(`E2E defect-report cleanup request failed: ${e}`);
  });
  if (!res.ok) {
    throw new Error(`E2E defect-report cleanup failed with HTTP ${res.status}`);
  }
  const data = await res.json().catch(() => ({}));
  console.log(
    `E2E cleanup: deleted ${data.deleted ?? 0} own and ${data.anonymousDeleted ?? 0} anonymous E2E defect reports.`
  );
}
