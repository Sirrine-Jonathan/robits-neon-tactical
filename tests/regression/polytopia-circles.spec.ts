import { test, expect } from "@playwright/test";
import { mockApi, makeState, waitForBoardSettled } from "./mock-api";

/**
 * Arena layout: below 1100px the Polytopia-style mobile layout
 * (fullscreen grid, program registers floating full width at the
 * top, four circle buttons at the bottom opening lower sheets,
 * active circle a red X that closes its sheet). At >=1100px the
 * desktop Tabbed Rail: square board flush left, right rail with
 * players pinned at the top, registers, MENU/PROGRAM/CARDS pill
 * tabs, and the lock
 * button pinned at the rail bottom. Detailed rail geometry and
 * keyboard coverage lives in desktop-tabbed-rail.spec.ts.
 */
test.describe("polytopia circle buttons", () => {
  test("desktop: tabbed rail, tabs in order, selected tab never closes", async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await mockApi(page, makeState());
    await page.goto("/arcade?test=true&gridSize=12&coinsToWin=10&botCount=3&cardHandSize=3&forceNew=true");
    await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
    await waitForBoardSettled(page);

    const order = await page.getByTestId("circle-bar").locator("button").evaluateAll((els) =>
      els.map((el) => el.getAttribute("data-testid"))
    );
    expect(order).toEqual(["circle-settings", "circle-program", "circle-cards"]);
    await expect(page.getByRole("tablist", { name: "Game panels" })).toBeVisible();
    await expect(page.getByTestId("desktop-players")).toBeVisible();
    await expect(page.getByTestId("circle-players")).toHaveCount(0);

    // Registers live in the rail, same seven slots as mobile.
    const rail = page.getByTestId("desktop-rail");
    const strip = page.getByTestId("active-program");
    const stripBox = (await strip.boundingBox())!;
    const railBox = (await rail.boundingBox())!;
    expect(stripBox.x).toBeGreaterThanOrEqual(railBox.x);
    await expect(strip.getByTestId("program-registers").locator("> li")).toHaveCount(7);
    await expect(page.getByTestId("turn-phase")).toHaveCount(0);

    // Board square flush left/top/bottom at viewport height.
    const gridBox = (await page.getByTestId("game-grid").boundingBox())!;
    expect(gridBox.x).toBeLessThanOrEqual(1);
    expect(gridBox.y).toBeLessThanOrEqual(1);
    expect(Math.abs(gridBox.width - 900)).toBeLessThanOrEqual(2);
    expect(Math.abs(gridBox.height - 900)).toBeLessThanOrEqual(2);
    await page.screenshot({ path: "test-results/polytopia-v3-desktop-board.png" });
    // Show whole board keeps the flush square.
    await page.getByRole("button", { name: "Show whole board" }).click();
    await page.waitForTimeout(600);
    const wholeBox = (await page.getByTestId("game-grid").boundingBox())!;
    expect(Math.abs(wholeBox.width - 900)).toBeLessThanOrEqual(2);
    expect(wholeBox.y).toBeLessThanOrEqual(1);

    // Program tab is selected by default; queue two moves. The
    // lock button is pinned at the rail bottom, below the panel.
    const panel = page.getByTestId("arena-panel-program");
    await expect(panel).toBeVisible();
    await expect(page.getByTestId("circle-program")).toHaveAttribute("aria-selected", "true");
    await page.getByRole("button", { name: "FORWARD", exact: true }).click();
    await page.getByRole("button", { name: "RIGHT", exact: true }).click();
    await expect(strip.getByRole("button", { name: /Forward, click to remove/ })).toBeVisible();
    const lockBox = (await page.getByTestId("rail-lock-program").boundingBox())!;
    expect(900 - (lockBox.y + lockBox.height)).toBeLessThanOrEqual(24);
    await page.screenshot({ path: "test-results/polytopia-v3-desktop-program.png" });

    // Tabs switch directly; clicking the selected tab keeps it open.
    await page.getByTestId("circle-cards").click();
    await expect(page.getByTestId("arena-panel-cards")).toBeVisible();
    await expect(panel).toBeHidden();
    await page.getByTestId("circle-cards").click();
    await expect(page.getByTestId("arena-panel-cards")).toBeVisible();
    await page.getByTestId("circle-program").click();
    await expect(panel).toBeVisible();
    await expect(strip.getByRole("button", { name: /Forward, click to remove/ })).toBeVisible();

    for (const id of ["cards", "settings"]) {
      await page.getByTestId(`circle-${id}`).click();
      const p = page.getByTestId(`arena-panel-${id}`);
      await expect(p).toBeVisible();
      const box = (await p.boundingBox())!;
      // Rail tabpanel: inside the rail, never covering the board.
      expect(box.x).toBeGreaterThanOrEqual(railBox.x);
      expect(box.height).toBeLessThan(900);
      if (id === "settings") {
        await p.getByRole("button", { name: /Game Info/ }).click();
        await expect(p.getByText("Special timing")).toBeVisible();
        await p.getByRole("button", { name: /Intel/ }).click();
        await expect(p.getByText(/Hazard Intel|LIGHTNING|CONVEYOR/i).first()).toBeVisible();
      }
      await page.screenshot({ path: `test-results/polytopia-v3-desktop-${id}.png` });
    }
  });



  test("mobile: whole-board fit, lower panels, active circle is red X, no zoom bar", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockApi(page, makeState());
    await page.goto("/arcade?test=true&gridSize=12&coinsToWin=10&botCount=3&cardHandSize=3&forceNew=true");
    await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
    await waitForBoardSettled(page);

    const stripBox = (await page.getByTestId("active-program").boundingBox())!;
    expect(stripBox.width).toBeGreaterThanOrEqual(388);
    expect(stripBox.y).toBeLessThanOrEqual(0.5);
    const slotBox = (await page.getByTestId("program-registers").locator("> li").first().boundingBox())!;
    expect(slotBox.y).toBeGreaterThanOrEqual(3);
    expect(slotBox.y).toBeLessThanOrEqual(8);
    // Same seven registers as desktop, with side margins.
    await expect(page.getByTestId("program-registers").locator("> li")).toHaveCount(7);
    expect(slotBox.x).toBeGreaterThanOrEqual(11.5);
    const lastSlotBox = (await page.getByTestId("program-registers").locator("> li").last().boundingBox())!;
    expect(390 - (lastSlotBox.x + lastSlotBox.width)).toBeGreaterThanOrEqual(11.5);
    const gridBox = (await page.getByTestId("game-grid").boundingBox())!;
    const barBox = (await page.getByTestId("circle-bar").boundingBox())!;
    // Grid layer fullscreen; board initially spans strip to bar.
    const playBox = (await page.getByTestId("play-area").boundingBox())!;
    expect(playBox.y).toBeLessThanOrEqual(0.5);
    expect(playBox.height).toBeGreaterThanOrEqual(843.5);
    // Intro zoom ends at the whole-board fit: the square board is
    // width-bound on a tall phone, centered between the floating
    // registers and circle buttons (not cropped fill-height).
    expect(gridBox.y).toBeGreaterThanOrEqual(stripBox.y + stripBox.height - 2);
    expect(gridBox.y + gridBox.height).toBeLessThanOrEqual(barBox.y + 2);
    expect(gridBox.width).toBeGreaterThanOrEqual(388);
    expect(Math.abs(gridBox.height - gridBox.width)).toBeLessThanOrEqual(2);
    const availCenter = (stripBox.y + stripBox.height + barBox.y) / 2;
    expect(Math.abs(gridBox.y + gridBox.height / 2 - availCenter)).toBeLessThanOrEqual(4);
    expect(barBox.y + barBox.height).toBeGreaterThanOrEqual(843.5);
    const circleBox = (await page.getByTestId("circle-settings").boundingBox())!;
    expect(circleBox.y + circleBox.height).toBeGreaterThanOrEqual(843.5);
    await expect(page.getByTestId("board-toolbar")).toBeHidden();
    const playBg = await page.getByTestId("play-area").evaluate((el) => getComputedStyle(el).backgroundColor);
    const barBg = await page.getByTestId("circle-bar").evaluate((el) => getComputedStyle(el).backgroundColor);
    const stripBg = await page.getByTestId("active-program").evaluate((el) => getComputedStyle(el).backgroundColor);
    // Floating bars are transparent so the grid shows behind them.
    expect(barBg).toBe("rgba(0, 0, 0, 0)");
    expect(stripBg).toBe("rgba(0, 0, 0, 0)");
    for (const theme of ["neon", "forge", "void", "verdant", "daylight", "blueprint", "solar", "verdant-light"]) {
      const colors = await page.evaluate((t) => {
        document.documentElement.dataset.theme = t;
        return [
          getComputedStyle(document.querySelector('[data-testid="play-area"]')!).backgroundColor,
          getComputedStyle(document.querySelector('[data-testid="circle-bar"]')!).backgroundColor,
          getComputedStyle(document.querySelector('[data-testid="active-program"]')!).backgroundColor,
          getComputedStyle(document.querySelector('[data-testid="tile-0-0"]')!).backgroundColor,
          getComputedStyle(document.querySelector('[data-testid="tile-0-0"]')!).borderTopColor,
          getComputedStyle(document.querySelector('[data-testid="empty-register"]')!).backgroundColor,
        ];
      }, theme);
      expect(colors[1], theme).toBe("rgba(0, 0, 0, 0)");
      expect(colors[2], theme).toBe("rgba(0, 0, 0, 0)");
      expect(colors[3], `${theme} tile`).not.toBe(colors[0]);
      expect(colors[4], `${theme} tile border`).not.toBe(colors[3]);
      expect(colors[5], `${theme} register`).not.toBe(colors[0]);
      await page.screenshot({ path: `test-results/grid-tiles-${theme}.png` });
    }
    // Players circle carries a position badge, not a coin count.
    const positionBadge = page.getByTestId("players-count");
    await expect(positionBadge).toBeVisible();
    await expect(positionBadge).toHaveAttribute("data-position-badge", "true");
    await expect(positionBadge).toHaveText(/^\d+(st|nd|rd|th)$/);
    await expect(page.getByTestId("circle-players")).toHaveAttribute("aria-label", /Players \d+(st|nd|rd|th), you are in \d+(st|nd|rd|th) place/);
    await page.evaluate(() => { document.documentElement.dataset.theme = "neon"; });
    await page.screenshot({ path: "test-results/polytopia-v3-mobile-board.png" });

    await page.getByTestId("circle-program").click();
    await expect(page.getByTestId("arena-panel-program")).toBeVisible();
    await page.getByRole("button", { name: "FORWARD", exact: true }).click();
    await page.screenshot({ path: "test-results/polytopia-v3-mobile-program.png" });
    await expect(page.getByTestId("panel-back")).toHaveCount(0);
    await expect(page.getByTestId("circle-program")).toHaveAttribute("aria-label", "Close program panel");
    await page.getByTestId("circle-program").click();
    await expect(page.getByTestId("arena-panel-program")).toBeHidden();

    await page.getByTestId("circle-cards").click();
    const cards = page.getByTestId("arena-panel-cards");
    await expect(cards).toBeVisible();
    const cardsBox = (await cards.boundingBox())!;
    expect(cardsBox.height).toBeLessThan(844); expect(cardsBox.y).toBeGreaterThan(0);
    // No title on the cards panel, and no "(private)" distinction.
    await expect(cards.locator("h2")).toHaveCount(0);
    await expect(cards).not.toContainText("(private)");
    await expect(page.getByTestId("circle-cards")).toHaveAttribute("aria-label", "Close cards panel");
    const handCard = (await cards.getByTestId("hand-card").first().boundingBox())!;
    expect(Math.abs(handCard.height / handCard.width - 1.4)).toBeLessThanOrEqual(0.03);
    await page.screenshot({ path: "test-results/polytopia-v3-mobile-cards.png" });
    const cardsPad = await page.getByTestId("panel-content").evaluate((el) => {
      const cs = getComputedStyle(el); return [cs.paddingTop, cs.paddingLeft, cs.paddingRight];
    });
    await page.getByTestId("circle-cards").click();
    await expect(cards).toBeHidden();

    // Program and Players panels share the Cards panel padding.
    for (const id of ["program", "players"]) {
      await page.getByTestId(`circle-${id}`).click();
      await expect(page.getByTestId(`arena-panel-${id}`)).toBeVisible();
      const pad = await page.getByTestId("panel-content").evaluate((el) => {
        const cs = getComputedStyle(el); return [cs.paddingTop, cs.paddingLeft, cs.paddingRight];
      });
      expect(pad, id).toEqual(cardsPad);
      if (id === "program") {
        await page.getByTestId("circle-program").click();
        await expect(page.getByTestId("arena-panel-program")).toBeHidden();
      }
    }
    // Players: no title, single column of compact full-width rows.
    const playersPanel = page.getByTestId("arena-panel-players");
    await expect(playersPanel.locator("h2")).toHaveCount(0);
    const rows = playersPanel.locator('[data-testid^="player-row-"]');
    await expect(rows).toHaveCount(4);
    const rowBoxes = await rows.evaluateAll((els) => els.map((el) => {
      const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height };
    }));
    for (let i = 0; i < rowBoxes.length; i++) {
      expect(rowBoxes[i].height).toBeLessThanOrEqual(50);
      expect(Math.abs(rowBoxes[i].x - rowBoxes[0].x)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(rowBoxes[i].width - rowBoxes[0].width)).toBeLessThanOrEqual(0.5);
      if (i > 0) expect(rowBoxes[i].y).toBeGreaterThan(rowBoxes[i - 1].y);
    }
    await page.screenshot({ path: "test-results/polytopia-v3-mobile-players.png" });
    // Tapping a row closes the panel and centers that player.
    // At the whole-board fit the board already fits the width, so
    // centering clamps instead of panning it off-screen: the
    // player ends up fully visible between strip and circle bar.
    const lastRow = rows.nth(3);
    const rowLabel = (await lastRow.evaluate((el) => el.textContent ?? ""))!;
    const playerName = rowLabel.replace(/^.*Center view on /, "").replace(/, .*$/, "");
    await lastRow.click();
    await expect(playersPanel).toBeHidden();
    await page.waitForTimeout(600);
    const tile = page.locator(`[role="gridcell"][aria-label*="${playerName}"]`).first();
    const tileBox = (await tile.boundingBox())!;
    expect(tileBox.x).toBeGreaterThanOrEqual(0);
    expect(tileBox.x + tileBox.width).toBeLessThanOrEqual(390);
    expect(tileBox.y).toBeGreaterThanOrEqual(stripBox.y + stripBox.height - 2);
    expect(tileBox.y + tileBox.height).toBeLessThanOrEqual(barBox.y + 2);
    await page.screenshot({ path: "test-results/polytopia-v3-mobile-player-centered.png" });

    // Panning slides the grid behind the floating registers and
    // behind the circle buttons. One drag moves the board less
    // than the pointer travel at fit scale, so drag until the
    // grid actually passes behind each floating bar.
    const dragBoard = async (fromY: number, toY: number) => {
      await page.mouse.move(195, fromY);
      await page.mouse.down();
      await page.mouse.move(195, toY, { steps: 20 });
      await page.mouse.up();
      await page.waitForTimeout(300);
    };
    let panned = (await page.getByTestId("game-grid").boundingBox())!;
    for (let i = 0; i < 4 && panned.y >= stripBox.y + stripBox.height; i++) {
      await dragBoard(600, 120);
      panned = (await page.getByTestId("game-grid").boundingBox())!;
    }
    expect(panned.y).toBeLessThan(stripBox.y + stripBox.height);
    await page.screenshot({ path: "test-results/polytopia-v3-mobile-pan-behind-registers.png" });
    for (let i = 0; i < 4 && panned.y + panned.height <= barBox.y; i++) {
      await dragBoard(200, 720);
      panned = (await page.getByTestId("game-grid").boundingBox())!;
    }
    expect(panned.y + panned.height).toBeGreaterThan(barBox.y);
    await page.screenshot({ path: "test-results/polytopia-v3-mobile-pan-behind-circles.png" });
  });

  test("mobile: previous moves above registers; playback highlights current and greys played", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => localStorage.setItem("always_skip_playback", "false"));
    await mockApi(page, makeState());
    await page.goto("/arcade?gridSize=12&coinsToWin=10&botCount=1&cardHandSize=3&forceNew=true");
    await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
    await page.getByTestId("circle-program").click();
    await page.getByRole("button", { name: "FORWARD", exact: true }).click();
    await page.getByRole("button", { name: "LEFT", exact: true }).click();
    await page.getByRole("button", { name: "STAY", exact: true }).click();
    // Playback states are transient; record them in-page so a
    // poll sampling either side of a step cannot miss the
    // played/current/upcoming window under load.
    await page.evaluate(() => {
      const seen = { triples: [] as string[], ariaCurrent: false };
      (window as any).__playbackSeen = seen;
      (window as any).__playbackTimer = setInterval(() => {
        const buttons = document.querySelectorAll(
          '[data-testid="program-registers"] button'
        );
        const triple = [...buttons]
          .slice(0, 3)
          .map((el) => el.getAttribute("data-playback-state"))
          .join(",");
        if (triple && !seen.triples.includes(triple)) seen.triples.push(triple);
        const current = document.querySelector(
          '[data-testid="program-registers"] button[aria-current="step"]'
        );
        if (current?.getAttribute("aria-label")?.includes("Turn left")) {
          seen.ariaCurrent = true;
        }
      }, 50);
    });
    await page.getByRole("button", { name: "LOCK PROGRAM", exact: true }).click();

    await expect.poll(async () =>
      page.evaluate(() => (window as any).__playbackSeen.triples as string[]),
      { timeout: 30000 }
    ).toContain("played,current,upcoming");
    await expect.poll(async () =>
      page.evaluate(() => (window as any).__playbackSeen.ariaCurrent as boolean),
      { timeout: 15000 }
    ).toBe(true);
    await page.screenshot({ path: "test-results/previous-playback-mobile-playback.png" });

    await expect(page.getByTestId("previous-program-row")).toBeVisible({ timeout: 30000 });
    const previousBoxes = await page.getByTestId("previous-move").evaluateAll((els) =>
      els.map((el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })
    );
    const registerBoxes = await page.getByTestId("program-registers").locator("> li").evaluateAll((els) =>
      els.map((el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })
    );
    expect(previousBoxes).toHaveLength(7);
    expect(registerBoxes).toHaveLength(7);
    for (let i = 0; i < 7; i++) {
      expect(Math.abs(previousBoxes[i].x - registerBoxes[i].x)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(previousBoxes[i].width - registerBoxes[i].width)).toBeLessThanOrEqual(0.5);
      expect(previousBoxes[i].y + previousBoxes[i].height).toBeLessThanOrEqual(registerBoxes[i].y);
    }
    await expect(page.getByTestId("previous-move").first()).toHaveClass(/grayscale/);
    await page.screenshot({ path: "test-results/previous-playback-mobile-previous.png" });
  });
});
