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
      page.getByRole("status").filter({ hasText: "pattern selected for your robot" })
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

test.describe("robot appearance source of truth", () => {
  test("signed-in arcade uses the DB robot over a stale device copy and syncs localStorage", async ({ page }) => {
    const state = makeState({
      patternPreset: "hazard-stripes",
      robotShape: "bulwark",
      patternScale: 25,
      patternBg: "#112233",
      patternFg: "#aabbcc",
    });
    await mockApi(page, state);
    // Stale device copy from a previous pick / another session.
    await page.addInitScript(() => {
      localStorage.setItem("robits_pattern_preset:mockrobot", "grid");
      localStorage.setItem("robits_robot_shape:mockrobot", "dart");
      localStorage.setItem(
        "robits_pattern_style:mockrobot",
        JSON.stringify({ patternScale: -40, patternBg: "#000000", patternFg: "#ffffff" })
      );
    });
    await page.goto("/arcade?test=true&gridSize=4&coinsToWin=2&botCount=1&forceNew=true");
    const robot = page.getByTestId("robot-player-mock-user-1");
    await expect(robot).toBeVisible({ timeout: 30000 });
    // DB shape (Bulwark clip) + preset pattern, not stale Dart.
    await expect
      .poll(async () => robot.locator("span[style]").first().getAttribute("style"), { timeout: 15000 })
      .toContain("92% 18%");
    const style = await robot.locator("span[style] span[style]").first().getAttribute("style");
    expect(style).toContain("data:image/svg+xml");
    // localStorage cache overwritten from the DB (user + guest keys).
    const cached = await page.evaluate(() => ({
      preset: localStorage.getItem("robits_pattern_preset:mockrobot"),
      shape: localStorage.getItem("robits_robot_shape:mockrobot"),
      guestPreset: localStorage.getItem("robits_pattern_preset:operator"),
      guestShape: localStorage.getItem("robits_robot_shape:operator"),
      style: localStorage.getItem("robits_pattern_style:mockrobot"),
    }));
    expect(cached.preset).toBe("hazard-stripes");
    expect(cached.shape).toBe("bulwark");
    expect(cached.guestPreset).toBe("hazard-stripes");
    expect(cached.guestShape).toBe("bulwark");
    expect(JSON.parse(cached.style!)).toEqual({
      patternScale: 25,
      patternBg: "#112233",
      patternFg: "#aabbcc",
    });
  });

  test("signed-out arcade uses the device copy", async ({ page }) => {
    const state = makeState({
      patternPreset: "hazard-stripes",
      robotShape: "bulwark",
    });
    await mockApi(page, state);
    await page.addInitScript(() => {
      localStorage.removeItem("authToken");
      localStorage.setItem("robits_pattern_preset:operator", "grid");
      localStorage.setItem("robits_robot_shape:operator", "dart");
    });
    await page.goto("/arcade?test=true&gridSize=4&coinsToWin=2&botCount=1&forceNew=true");
    const robot = page.getByTestId("robot-guest-player");
    await expect(robot).toBeVisible({ timeout: 15000 });
    await expect
      .poll(async () => robot.locator("span[style]").first().getAttribute("style"), { timeout: 15000 })
      .toContain("82% 62%");
    const style = await robot.locator("span[style] span[style]").first().getAttribute("style");
    expect(style).toContain("data:image/svg+xml");
  });

  test("profile shows the DB robot over a stale device copy", async ({ page }) => {
    const state = makeState({
      patternPreset: "grid",
      robotShape: "dart",
    });
    await mockApi(page, state);
    await page.addInitScript(() => {
      localStorage.setItem("robits_pattern_preset:mockrobot", "hazard-stripes");
      localStorage.setItem("robits_robot_shape:mockrobot", "bulwark");
    });
    await page.goto("/profile");
    await expect(page.getByRole("radio", { name: "Grid" })).toBeChecked({ timeout: 15000 });
    await expect(page.getByRole("radio", { name: "Dart" })).toBeChecked();
    const cached = await page.evaluate(() => ({
      preset: localStorage.getItem("robits_pattern_preset:mockrobot"),
      shape: localStorage.getItem("robits_robot_shape:mockrobot"),
    }));
    expect(cached).toEqual({ preset: "grid", shape: "dart" });
  });
});
