import { expect, test } from "@playwright/test";

const setupScenario = async (
  page: any,
  name: string,
  options = ""
) => {
  await page.goto(`/arcade?scenario=${name}&test=true${options}`);
  await page.waitForSelector('[data-neural-link="ready"]', {
    timeout: 20000,
  });
  await expect(page.getByText("Tactical Planning: Turn 1")).toBeVisible({
    timeout: 15000,
  });
};

const queueStayCommands = async (page: any) => {
  await page.getByRole("button", { name: "MOVE" }).click();
  for (let i = 0; i < 6; i++) {
    await page.getByRole("button", { name: "STAY" }).click();
  }
};

test.describe("Hazard and coin UX", () => {
  test("previews scheduled spawner collection and remaining coin locations", async ({
    page,
  }) => {
    await setupScenario(page, "spawner-check");

    await page.getByRole("button", { name: "MOVE" }).click();
    await page.getByRole("checkbox", { name: "Preview planned commands" }).check();
    await expect(
      page.getByText(/Best-effort projection using only your queued commands/)
    ).toBeVisible();
    await expect(
      page.getByText(/Projected position: \[0,\s*1\].*Coins:\s*1/)
    ).toBeVisible();
    await expect(page.getByText("Coins remaining on board: none")).toBeVisible();
    await expect(page.getByText(/Collected Coin/)).toBeVisible();
  });

  test("shows the spawner schedule and automatic-collection rule on its tile", async ({
    page,
  }) => {
    await setupScenario(page, "spawner-check");
    await page.getByTestId("tile-0-1").click();

    const tooltip = page.locator(".absolute.z-50");
    await expect(tooltip).toContainText("CREDIT SPAWNER (Execution opening)");
    await expect(tooltip).toContainText("Next coin in 1 turn");
    await expect(tooltip).toContainText("collects the coin automatically");
  });

  test("keeps playback controls visible and previews an empty command queue when enabled", async ({
    page,
  }) => {
    await setupScenario(page, "spawner-check");

    await expect(page.getByRole("checkbox", { name: "Auto-Skip" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Skip playback" })).toBeVisible();
    const previewToggle = page.getByRole("checkbox", {
      name: "Preview planned commands",
    });
    await expect(page.getByText("Preview planned commands")).not.toBeVisible();
    await previewToggle.check();
    await expect(
      page.getByText("Queue commands to preview their projected outcome.")
    ).toBeVisible();
    await previewToggle.uncheck();
    await expect(page.getByText("Queue commands to preview their projected outcome.")).not.toBeVisible();
  });

  for (const sequencing of ["SEQUENTIAL", "INTERLEAVED"] as const) {
    test(`explains a magnet pull in ${sequencing} mode`, async ({ page }) => {
      await page.addInitScript(() =>
        localStorage.setItem("always_skip_playback", "true")
      );
      await setupScenario(
        page,
        "magnet-sequence",
        `&turnSequencing=${sequencing}`
      );

      await queueStayCommands(page);
      await page.getByRole("button", { name: "LOCK PROGRAM" }).click();

      await expect(page.getByText("Tactical Planning: Turn 2")).toBeVisible({
        timeout: 60000,
      });
      const phase =
        sequencing === "INTERLEAVED"
          ? "After robot command"
          : "After robot sequence";
      const pullEvent = page.getByText(
        new RegExp(`${phase}: GUEST_OP: Magnet Pull`)
      );
      await expect(pullEvent).toContainText("[5,6] → [5,7]");
    });
  }

  test("opens mode-specific Hazard Intel on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setupScenario(
      page,
      "magnet-sequence",
      "&turnSequencing=INTERLEAVED"
    );

    await page.getByRole("button", { name: "Intel" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Hazard Intel")).toBeVisible();
    await expect(dialog.getByText(/After each robot command:/)).toBeVisible();
    await expect(
      dialog.getByText(/change a robot's position between its commands/i)
    ).toBeVisible();
  });
});
