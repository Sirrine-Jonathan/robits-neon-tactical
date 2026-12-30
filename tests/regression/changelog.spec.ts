import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mockApi, makeState } from "./mock-api";

/**
 * What's new changelog modal. The regression suite runs on
 * localhost, which is not production, so the automatic modal
 * only appears through the dev preview flag
 * (?changelogPreview=1). That also proves the safety property:
 * a preview dismissal records nothing (no database write signed
 * in, no localStorage write signed out), so it can never consume
 * the production announcement. The signed-out production path
 * (localStorage seen-version, queued off game/auth/challenge
 * paths) is covered by unit/component tests with a production
 * hostname seam in src/changelog.test.ts and
 * src/components/__tests__/ChangelogModal.test.tsx, because
 * localhost must never act like production here.
 */

test("preview flag shows the modal in the lobby, axe-clean, dismissal records nothing", async ({
  page,
}) => {
  const state = makeState({ lastSeenChangelogVersion: null });
  await mockApi(page, state);
  await page.goto("/lobby?changelogPreview=1");

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /what's new in robits/i })
  ).toBeVisible();

  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const serious = results.violations.filter(
    (v) => v.impact === "critical" || v.impact === "serious"
  );
  expect(
    serious,
    serious.map((v) => `${v.id}: ${v.help}`).join("\n")
  ).toEqual([]);

  // Past changes expand in place.
  await page.getByRole("button", { name: /see past changes/i }).click();
  await expect(
    page.getByRole("heading", { name: /multiplayer matches with labeled bots/i })
  ).toBeVisible();

  await page.getByRole("button", { name: /got it/i }).click();
  await expect(dialog).toBeHidden();
  expect(state.calls).not.toContain("changelog-seen");
  expect(state.lastSeenChangelogVersion).toBeNull();
});

test("no modal on localhost without the preview flag", async ({ page }) => {
  const state = makeState({ lastSeenChangelogVersion: null });
  await mockApi(page, state);
  await page.goto("/lobby");
  await expect(page.getByRole("heading", { name: /open games/i })).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("queues during a game and shows in the lobby", async ({ page }) => {
  const state = makeState({
    lastSeenChangelogVersion: null,
    gameStatus: "waiting",
  });
  await mockApi(page, state);
  await page.goto("/game/42?changelogPreview=1");
  await expect(page.getByText("GAME ROOM")).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden();

  await page.getByRole("button", { name: /back to lobby/i }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("footer What's new opens past changes on demand", async ({ page }) => {
  const state = makeState();
  await mockApi(page, state);
  await page.goto("/lobby");
  await expect(page.getByRole("heading", { name: /open games/i })).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden();

  await page.getByRole("button", { name: /what's new/i }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /floating registers, circle buttons, and new cards/i })
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  expect(state.calls).not.toContain("changelog-seen");
});

test("signed-out preview shows the modal and dismissal records nothing", async ({
  page,
}) => {
  const state = makeState();
  await mockApi(page, state);
  // Undo mockApi's seeded session: this visitor is signed out.
  await page.addInitScript(() => {
    localStorage.removeItem("authToken");
  });
  await page.goto("/?changelogPreview=1");

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.getByRole("button", { name: /got it/i }).click();
  await expect(dialog).toBeHidden();

  // Preview never records: no localStorage seen-version, no
  // server call, so the production announcement still shows.
  const stored = await page.evaluate(() =>
    localStorage.getItem("robits_last_seen_changelog_version")
  );
  expect(stored).toBeNull();
  expect(state.calls).not.toContain("changelog-seen");

  await page.goto("/?changelogPreview=1");
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("signed out on localhost without preview gets no modal", async ({
  page,
}) => {
  const state = makeState();
  await mockApi(page, state);
  await page.addInitScript(() => {
    localStorage.removeItem("authToken");
  });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "ROBITS", exact: true })
  ).toBeVisible();
  // Localhost is not a production host, so the signed-out
  // once-per-version announcement must not fire here.
  await expect(page.getByRole("dialog")).toBeHidden();
  const stored = await page.evaluate(() =>
    localStorage.getItem("robits_last_seen_changelog_version")
  );
  expect(stored).toBeNull();
});
