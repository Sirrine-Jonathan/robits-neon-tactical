import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mockApi, makeState } from "./mock-api";

/**
 * Profile image + robot pattern flows against the MSW-mocked API.
 * No S3, no database: upload-profile-image is mocked in
 * src/mocks/handlers.ts and returns a stand-in image URL.
 */

// 2x2 red PNG.
const PNG_2X2 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR42mP8z8DwHwhBMAhUuAUAv1sB9/2p1QAAAABJRU5ErkJggg==",
  "base64"
);
const MOCK_AVATAR =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=";

async function expectNoSeriousAxeViolations(page: any, label: string) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const serious = results.violations.filter(
    (v) => v.impact === "critical" || v.impact === "serious"
  );
  const summary = serious
    .map((v) => `${label}: [${v.impact}] ${v.id} - ${v.help} (${v.nodes.length} nodes)`)
    .join("\n");
  expect(serious, summary).toEqual([]);
}

test.describe("profile images and robot patterns", () => {
  test("own profile shows avatar with alt text and passes axe", async ({ page }) => {
    const state = makeState({ avatarUrl: MOCK_AVATAR });
    await mockApi(page, state);
    await page.goto("/profile");
    await expect(
      page.getByRole("img", { name: /profile image/i }).first()
    ).toBeVisible({ timeout: 15000 });
    await expect(page.getByLabel("Profile image", { exact: true })).toHaveCount(0);
    await expect(page.getByLabel("Upload your own robot pattern")).toHaveCount(0);
    await expectNoSeriousAxeViolations(page, "profile with image editor");
  });

  test("preset pattern picker is a labelled radio group with live feedback", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/profile");
    const hazard = page.getByRole("radio", { name: "Hazard stripes" });
    await expect(hazard).toBeAttached({ timeout: 15000 });
    // All 21 presets plus "Solid" are offered.
    await expect(page.locator('input[name="pattern-preset"]')).toHaveCount(22);
    await expect(page.getByRole("radio", { name: "Solid" })).toBeAttached();
    await page.getByText("Hazard stripes", { exact: true }).click();
    await expect(hazard).toBeChecked();
    await expect(
      page.getByRole("status").filter({ hasText: "Hazard stripes pattern selected" })
    ).toBeVisible({ timeout: 15000 });
    expect(state.patternPreset).toBe("hazard-stripes");
  });

  test("friends list shows robot pieces next to callsigns", async ({ page }) => {
    const state = makeState({
      friends: [{ userId: "u1", username: "Enirrisky", avatarUrl: MOCK_AVATAR }],
    });
    await mockApi(page, state);
    await page.goto("/lobby");
    await expect(page.getByRole("link", { name: "View Enirrisky's profile" }))
      .toBeVisible({ timeout: 15000 });
    const friendsSection = page.locator("section", { hasText: "Friends" });
    await expect(friendsSection.getByRole("link", { name: "View Enirrisky's profile" })).toBeVisible();
  });

  test("chosen pattern becomes the robot background on the board", async ({ page }) => {
    const state = makeState({
      gameStatus: "active",
      playerPatternPreset: "hazard-stripes",
    });
    await mockApi(page, state);
    await page.goto("/game/42");
    const robot = page.getByTestId("robot-p1");
    await expect(robot).toBeVisible({ timeout: 15000 });
    const style = await robot.locator("span[style] span[style]").first().getAttribute("style");
    expect(style).toContain("data:image/svg+xml");
  });
});

test.describe("preset patterns before migration", () => {
  test("preset saves on device with no DB columns, persists reload, skins robot", async ({ page }) => {
    const state = makeState({
      gameStatus: "active",
      profileImageDbAvailable: false,
    });
    await mockApi(page, state);
    await page.goto("/profile");
    const hazard = page.getByRole("radio", { name: "Hazard stripes" });
    await expect(hazard).toBeAttached({ timeout: 15000 });
    await page.getByText("Hazard stripes", { exact: true }).click();
    await expect(hazard).toBeChecked();
    await expect(
      page.getByRole("status").filter({ hasText: "Saved on this device" })
    ).toBeVisible({ timeout: 15000 });
    // Preset pick is not a file upload: no stuck progress bar.
    await expect(page.getByText(/Uploading/)).toHaveCount(0);
    // Nothing was stored server-side.
    expect(state.patternPreset).toBeNull();
    const stored = await page.evaluate(() =>
      localStorage.getItem("robits_pattern_preset:mockrobot")
    );
    expect(stored).toBe("hazard-stripes");

    await page.reload();
    await expect(page.getByRole("radio", { name: "Hazard stripes" }))
      .toBeChecked({ timeout: 15000 });

    await page.goto("/game/42");
    const robot = page.getByTestId("robot-p1");
    await expect(robot).toBeVisible({ timeout: 15000 });
    const style = await robot.locator("span[style] span[style]").first().getAttribute("style");
    expect(style).toContain("data:image/svg+xml");
  });
});
