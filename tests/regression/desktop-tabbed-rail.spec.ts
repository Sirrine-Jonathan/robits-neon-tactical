import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mockApi, makeState, waitForBoardSettled } from "./mock-api";

/**
 * Desktop Tabbed Rail (Figma mock B): at >=1100px the square
 * board is flush left/top/bottom, the right rail holds title,
 * players pinned in 1-2 rows at the top, persistent registers,
 * MENU/PROGRAM/CARDS pill tabs,
 * and LOCK PROGRAM pinned at the bottom (Skip Playback during
 * playback). Below 1100px the mobile layout renders unchanged.
 */
const GAME_URL =
  "/arcade?test=true&gridSize=12&coinsToWin=10&botCount=3&cardHandSize=6&forceNew=true";

test.describe("desktop tabbed rail", () => {
  test("1440x900: board flush, registers and lock persistent across tabs", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockApi(page, makeState());
    await page.goto(GAME_URL);
    await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
    await waitForBoardSettled(page);

    await expect(page.getByTestId("battle-arena")).toHaveAttribute("data-layout", "desktop-rail");
    const rail = page.getByTestId("desktop-rail");
    await expect(rail).toBeVisible();
    const railBox = (await rail.boundingBox())!;
    expect(railBox.x).toBeGreaterThanOrEqual(899);
    expect(railBox.width).toBeGreaterThanOrEqual(400);
    expect(railBox.height).toBeGreaterThanOrEqual(899.5);

    // Board square flush left/top/bottom, sized to viewport height.
    await expect.poll(async () => (await page.getByTestId("game-grid").boundingBox())!.x, { timeout: 15000 }).toBeLessThanOrEqual(1);
    const gridBox = (await page.getByTestId("game-grid").boundingBox())!;
    expect(gridBox.y).toBeLessThanOrEqual(1);
    expect(Math.abs(gridBox.width - 900)).toBeLessThanOrEqual(2);
    expect(Math.abs(gridBox.height - 900)).toBeLessThanOrEqual(2);
    expect(gridBox.x + gridBox.width).toBeLessThanOrEqual(railBox.x + 1);

    // Program tab selected by default; queue two moves.
    await expect(page.getByTestId("circle-program")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("arena-panel-program")).toBeVisible();
    await page.getByRole("button", { name: "FORWARD", exact: true }).click();
    await page.getByRole("button", { name: "RIGHT", exact: true }).click();
    const strip = page.getByTestId("active-program");
    await expect(strip.getByTestId("program-registers").locator("> li")).toHaveCount(7);
    const stripBox = (await strip.boundingBox())!;
    expect(stripBox.x).toBeGreaterThanOrEqual(railBox.x);
    const lock = page.getByTestId("rail-lock-program");
    await expect(lock).toBeVisible();
    await expect(lock).toContainText("2 of 7 registers filled");
    const lockBox = (await lock.boundingBox())!;
    // Pinned at the rail bottom.
    expect(900 - (lockBox.y + lockBox.height)).toBeLessThanOrEqual(24);

    // Zoom controls live in the sidebar, not floating on the board.
    const boardControls = page.getByTestId("rail-board-controls");
    await expect(boardControls).toBeVisible();
    const controlsBox = (await boardControls.boundingBox())!;
    expect(controlsBox.x).toBeGreaterThanOrEqual(railBox.x);
    await expect(page.getByTestId("board-toolbar")).toHaveCount(0);
    await boardControls.getByRole("button", { name: "Zoom in" }).click();
    await boardControls.getByRole("button", { name: "Show whole board" }).click();
    await expect(page.getByTestId("game-grid")).toBeVisible();

    // Players pinned at rail top, no Players tab.
    const pinned = page.getByTestId("desktop-players");
    await expect(pinned).toBeVisible();
    await expect(page.getByTestId("circle-players")).toHaveCount(0);
    await expect(page.getByTestId("arena-panel-players")).toHaveCount(0);
    const pinnedBox = (await pinned.boundingBox())!;
    expect(pinnedBox.x).toBeGreaterThanOrEqual(railBox.x);
    expect(pinnedBox.y).toBeLessThan(stripBox.y);
    const playerChips = pinned.locator('[data-testid^="player-row-"]');
    await expect(playerChips).toHaveCount(4);
    const chipBoxes = await playerChips.evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }));
    // Four players: one row.
    expect(Math.max(...chipBoxes.map((b) => b.y)) - Math.min(...chipBoxes.map((b) => b.y))).toBeLessThanOrEqual(1);
    await expect(playerChips.first()).toContainText(/place, .* coins\. Center view/);

    // Every tab: pinned players, registers + lock stay, board unchanged.
    for (const id of ["cards", "settings", "program"]) {
      await page.getByTestId(`circle-${id}`).click();
      await expect(page.getByTestId(`arena-panel-${id}`)).toBeVisible();
      await expect(page.getByTestId(`circle-${id}`)).toHaveAttribute("aria-selected", "true");
      await expect(pinned).toBeVisible();
      await expect(strip).toBeVisible();
      await expect(lock).toBeVisible();
      const box = (await page.getByTestId("game-grid").boundingBox())!;
      expect(Math.abs(box.width - gridBox.width)).toBeLessThanOrEqual(1);
      expect(Math.abs(box.x - gridBox.x)).toBeLessThanOrEqual(1);
    }

    // Cards tab: hand 3-across with trade-in; players stay pinned above.
    await page.getByTestId("circle-cards").click();
    const cardsPanel = page.getByTestId("arena-panel-cards");
    await expect(cardsPanel.getByTestId("hand-card")).toHaveCount(6);
    await expect(
      cardsPanel.getByRole("button", { name: /Trade in .* card/ }).first(),
    ).toBeVisible();
    await expect(cardsPanel.getByRole("heading", { name: "Players" })).toHaveCount(0);
    await expect(pinned).toBeVisible();
    const firstCard = (await cardsPanel.getByTestId("hand-card").first().boundingBox())!;
    const fourthCard = (await cardsPanel.getByTestId("hand-card").nth(3).boundingBox())!;
    expect(Math.abs(firstCard.x - fourthCard.x)).toBeLessThanOrEqual(1);
    expect(fourthCard.y).toBeGreaterThan(firstCard.y);

    // Tab keyboard: arrows move selection and focus, Home/End jump.
    await page.getByTestId("circle-cards").focus();
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByTestId("circle-program")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("circle-program")).toBeFocused();
    await page.keyboard.press("Home");
    await expect(page.getByTestId("circle-settings")).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("arena-panel-settings")).toBeVisible();
    await page.keyboard.press("End");
    await expect(page.getByTestId("circle-cards")).toHaveAttribute("aria-selected", "true");
    // Clicking the selected tab never closes the panel.
    await page.getByTestId("circle-cards").click();
    await expect(page.getByTestId("arena-panel-cards")).toBeVisible();

    // No critical/serious axe violations in any rail tab.
    for (const id of ["settings", "program", "cards"]) {
      await page.getByTestId(`circle-${id}`).click();
      await expect(page.getByTestId(`arena-panel-${id}`)).toBeVisible();
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      const serious = results.violations.filter(
        (v) => v.impact === "critical" || v.impact === "serious",
      );
      expect(
        serious.map(
          (v) =>
            `${id}: [${v.impact}] ${v.id} (${v.nodes.map((n) => n.target.join(" ")).join("; ")})`,
        ),
      ).toEqual([]);
    }
  });

  test("1280x800 and short/wide windows keep a usable rail", async ({ page }) => {
    await mockApi(page, makeState());
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(GAME_URL);
    await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
    await waitForBoardSettled(page);
    let gridBox = (await page.getByTestId("game-grid").boundingBox())!;
    expect(Math.abs(gridBox.width - 800)).toBeLessThanOrEqual(2);
    let railBox = (await page.getByTestId("desktop-rail").boundingBox())!;
    expect(railBox.width).toBeGreaterThanOrEqual(400);

    // Tall/narrow desktop: board shrinks, rail keeps its minimum.
    await page.setViewportSize({ width: 1100, height: 1000 });
    await page.waitForTimeout(600);
    railBox = (await page.getByTestId("desktop-rail").boundingBox())!;
    expect(railBox.width).toBeGreaterThanOrEqual(399);
    gridBox = (await page.getByTestId("game-grid").boundingBox())!;
    expect(gridBox.x + gridBox.width).toBeLessThanOrEqual(railBox.x + 2);
  });

  test("many players wrap to exactly two pinned rows", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await mockApi(page, makeState());
    await page.goto("/arcade?test=true&gridSize=12&coinsToWin=10&botCount=9&cardHandSize=3&forceNew=true");
    await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
    await waitForBoardSettled(page);
    const pinned = page.getByTestId("desktop-players");
    const chips = pinned.locator('[data-testid^="player-row-"]');
    await expect(chips).toHaveCount(10);
    const boxes = await chips.evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width }; }));
    const rows = [...new Set(boxes.map((b) => Math.round(b.y)))];
    expect(rows).toHaveLength(2);
    expect(boxes.every((b) => b.width >= 64)).toBe(true);
    await expect(page.getByTestId("circle-players")).toHaveCount(0);
    await expect(page.getByTestId("rail-lock-program")).toBeVisible();
  });

  test("playback replaces pinned lock with Skip Playback in the rail", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockApi(page, makeState());
    await page.goto(GAME_URL);
    await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
    await waitForBoardSettled(page);
    await page.getByRole("button", { name: "FORWARD", exact: true }).click();
    await page.getByTestId("rail-lock-program").click();
    const skip = page.getByTestId("rail-skip-playback");
    await expect(skip).toBeVisible({ timeout: 15000 });
    const railBox = (await page.getByTestId("desktop-rail").boundingBox())!;
    const skipBox = (await skip.boundingBox())!;
    expect(skipBox.x).toBeGreaterThanOrEqual(railBox.x);
    expect(900 - (skipBox.y + skipBox.height)).toBeLessThanOrEqual(24);
    await skip.click();
    // After playback the pinned lock returns for the next turn.
    await expect(page.getByTestId("rail-lock-program")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("active-program")).toBeVisible();
  });

  test("refresh during playback restarts playback with last locked program", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockApi(page, makeState());
    await page.goto(GAME_URL);
    await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
    await waitForBoardSettled(page);
    await page.getByRole("button", { name: "FORWARD", exact: true }).click();
    // Double lock click must be idempotent: one execution only.
    // Synchronous double click on the lock element itself (a
    // physical dblclick's second click would land on Skip).
    await page.getByTestId("rail-lock-program").evaluate((el) => {
      (el as HTMLButtonElement).click();
      (el as HTMLButtonElement).click();
    });
    await expect(page.getByTestId("rail-skip-playback")).toBeVisible({ timeout: 15000 });
    await page.reload();
    await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
    // Playback restarted, locked program still in registers.
    await expect(page.getByTestId("active-program")).toContainText(/Forward/);
    const skip = page.getByTestId("rail-skip-playback");
    if (await skip.isVisible().catch(() => false)) await skip.click();
    await expect(page.getByTestId("rail-lock-program")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("desktop-rail")).toContainText("Turn 2");
  });

  test("below the breakpoint the mobile layout renders with no rail", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockApi(page, makeState());
    await page.goto(GAME_URL);
    await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("battle-arena")).toHaveAttribute("data-layout", "mobile");
    await expect(page.getByTestId("desktop-rail")).toHaveCount(0);
    await expect(page.getByRole("tablist")).toHaveCount(0);
    const stripBox = (await page.getByTestId("active-program").boundingBox())!;
    expect(stripBox.width).toBeGreaterThanOrEqual(386);
    expect(stripBox.y).toBeLessThanOrEqual(0.5);
    const barBox = (await page.getByTestId("circle-bar").boundingBox())!;
    expect(barBox.y + barBox.height).toBeGreaterThanOrEqual(843.5);
    await expect(page.getByTestId("desktop-players")).toHaveCount(0);
    await expect(page.getByTestId("circle-players")).toBeVisible();
    // Circle buttons still open and close sheets.
    await page.getByTestId("circle-program").click();
    await expect(page.getByTestId("arena-panel-program")).toBeVisible();
    await page.getByTestId("circle-program").click();
    await expect(page.getByTestId("arena-panel-program")).toBeHidden();
  });
});
