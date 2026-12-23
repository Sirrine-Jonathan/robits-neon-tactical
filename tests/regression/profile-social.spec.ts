import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mockApi, makeState } from "./mock-api";

/**
 * Dec 23 profile work: Active Games accordion, other-profile
 * friendship status + add/remove, blocking with simplified
 * profiles, and latest-wins ship customization toggling.
 */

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

const myGame = (overrides: Record<string, any> = {}) => ({
  gameId: 42,
  name: "Regression Game",
  status: "active",
  currentTurn: 3,
  playersCount: 2,
  hostName: "HostBot",
  createdAt: new Date().toISOString(),
  lastTurnAt: new Date().toISOString(),
  players: [
    { username: "HostBot", coins: 4, hasLockedMoves: true, isHost: true },
    { username: "MockRobot", coins: 2, hasLockedMoves: false, isYou: true },
  ],
  lockedCount: 1,
  ...overrides,
});

test.describe("active games accordion", () => {
  test("closed by default with loading state, then simple summary, full list when opened", async ({ page }) => {
    const state = makeState({
      myGames: [myGame(), myGame({ gameId: 43, name: "Second Game" })],
      listGamesDelayMs: 10000,
    });
    await mockApi(page, state);
    await page.goto("/profile");

    const toggle = page.getByRole("button", { name: /Active Games/ });
    await expect(toggle).toBeVisible({ timeout: 15000 });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    // Loading state is announced while games load, list stays hidden.
    await expect(page.getByText("Loading active games…")).toBeVisible();
    await expect(page.getByText("Regression Game")).toHaveCount(0);

    // After load: simple summary only, still closed.
    await expect(page.getByText("2 active games · 2 waiting on you")).toBeVisible({ timeout: 15000 });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByText("Regression Game")).toHaveCount(0);
    await expect(page.getByText("Active Mission Signals")).toHaveCount(0);

    // Opened: the full list.
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByText("Regression Game")).toBeVisible();
    await expect(page.getByText("Second Game")).toBeVisible();
    await expectNoSeriousAxeViolations(page, "profile with active games open");

    // Keyboard: focus the toggle and close with Enter.
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByText("Regression Game")).toHaveCount(0);
  });

  test("empty summary and empty state when opened", async ({ page }) => {
    const state = makeState({ myGames: [] });
    await mockApi(page, state);
    await page.goto("/profile");
    const toggle = page.getByRole("button", { name: /Active Games/ });
    await expect(page.getByText("No active games")).toBeVisible({ timeout: 15000 });
    await toggle.click();
    await expect(page.getByText("No active games.")).toBeVisible();
    await expect(page.getByRole("button", { name: "VISIT LOBBY" })).toBeVisible();
  });
});

test.describe("other profile friendship", () => {
  test("shows not-friend status, adds, then removes", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/profile/RivalBot");

    await expect(page.getByText("RivalBot is not your friend yet.")).toBeVisible({ timeout: 15000 });
    await page.getByRole("button", { name: "Add friend RivalBot" }).click();
    await expect(page.getByText("RivalBot is your friend.")).toBeVisible({ timeout: 15000 });
    expect(state.calls).toContain("friends-add");
    expect(state.friends.some((f) => f.username === "RivalBot")).toBe(true);

    await page.getByRole("button", { name: "Remove friend RivalBot" }).click();
    await expect(page.getByText("RivalBot is not your friend yet.")).toBeVisible({ timeout: 15000 });
    expect(state.calls).toContain("friends-remove");
    await expectNoSeriousAxeViolations(page, "other profile friendship");
  });

  test("shows friend status when already friends", async ({ page }) => {
    const state = makeState({
      friends: [{ userId: "u-RivalBot", username: "RivalBot" }],
      profileRelationship: {
        userId: "u-RivalBot", isFriend: true, blockedByYou: false, simplified: false,
      },
    });
    await mockApi(page, state);
    await page.goto("/profile/RivalBot");
    await expect(page.getByText("RivalBot is your friend.")).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("button", { name: "Remove friend RivalBot" })).toBeVisible();
  });
});

test.describe("blocking", () => {
  const history = [{
    gameId: 7,
    name: "Archive Game",
    dateFinished: new Date().toISOString(),
    players: [{ username: "RivalBot", userId: "u-RivalBot", coins: 10, rank: 1 }],
  }];

  test("block simplifies the profile, unblock restores it", async ({ page }) => {
    const state = makeState({ profileTotalGames: 12, profileHistory: history });
    await mockApi(page, state);
    await page.goto("/profile/RivalBot");

    // Full profile first: stats and archive visible.
    await expect(page.getByText("Mission Archive")).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("Archive Game")).toBeVisible();

    await page.getByRole("button", { name: "Block RivalBot" }).click();
    await expect(page.getByText(/Block RivalBot\?/)).toBeVisible();
    // Confirm button carries the same accessible name; it is the
    // one inside the confirmation box.
    await page.locator("div", { hasText: "You can unblock" })
      .getByRole("button", { name: "Block RivalBot" }).last().click();

    await expect(page.getByText(/You blocked RivalBot/)).toBeVisible({ timeout: 15000 });
    expect(state.calls).toContain("blocks-add");
    // Simplified: no stats, no archive, no friend actions.
    await expect(page.getByText("Mission Archive")).toHaveCount(0);
    await expect(page.getByText("Archive Game")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /friend/i })).toHaveCount(0);
    await expectNoSeriousAxeViolations(page, "simplified blocked profile");

    await page.getByRole("button", { name: "Unblock RivalBot" }).click();
    await expect(page.getByText("Mission Archive")).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("Archive Game")).toBeVisible();
    expect(state.calls).toContain("blocks-remove");
  });

  test("profile is simplified when they blocked you, without saying so", async ({ page }) => {
    const state = makeState({
      profileTotalGames: 12,
      profileHistory: history,
      profileRelationship: {
        userId: "u-RivalBot", isFriend: false, blockedByYou: false, simplified: true,
      },
    });
    await mockApi(page, state);
    await page.goto("/profile/RivalBot");

    await expect(page.getByRole("heading", { name: "RivalBot" })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("Mission Archive")).toHaveCount(0);
    await expect(page.getByText("Archive Game")).toHaveCount(0);
    await expect(page.getByText(/blocked you/i)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /friend/i })).toHaveCount(0);
    // You can still block them back.
    await expect(page.getByRole("button", { name: "Block RivalBot" })).toBeVisible();
  });
});

test.describe("ship customization toggling", () => {
  test("rapid shape toggle ends on the current pick, not the previous one", async ({ page }) => {
    // First save is slow, second is fast: without latest-wins the
    // slow first response lands last and flips back to Dart.
    const state = makeState({ uploadDelaysMs: [900, 0] });
    await mockApi(page, state);
    await page.goto("/profile");

    const dart = page.getByRole("radio", { name: "Dart" });
    const bullet = page.getByRole("radio", { name: "Bullet" });
    await expect(dart).toBeAttached({ timeout: 15000 });
    await page.getByText("Dart", { exact: true }).click();
    await expect(dart).toBeChecked();
    await page.getByText("Bullet", { exact: true }).click();
    await expect(bullet).toBeChecked();

    // Let every response land, then the current pick must stand
    // in the UI and on the (mocked) server.
    await page.waitForTimeout(1600);
    await expect(bullet).toBeChecked();
    await expect(dart).not.toBeChecked();
    expect(state.robotShape).toBe("arrow");
  });

  test("rapid preset toggle ends on the current pick, not the previous one", async ({ page }) => {
    const state = makeState({ uploadDelaysMs: [900, 0] });
    await mockApi(page, state);
    await page.goto("/profile");

    const hazard = page.getByRole("radio", { name: "Hazard stripes" });
    const checker = page.getByRole("radio", { name: "Checkerboard" });
    await expect(hazard).toBeAttached({ timeout: 15000 });
    await page.getByText("Hazard stripes", { exact: true }).click();
    await expect(hazard).toBeChecked();
    await page.getByText("Checkerboard", { exact: true }).click();
    await expect(checker).toBeChecked();

    await page.waitForTimeout(1600);
    await expect(checker).toBeChecked();
    await expect(hazard).not.toBeChecked();
    expect(state.patternPreset).toBe("checkerboard");
  });
});

test.describe("game completed scroll", () => {
  test.use({ viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true });

  test("panel fits the viewport and scrolls internally, top reachable", async ({ page }) => {
    const state = makeState({
      gameStatus: "completed",
      playerCoins: 10,
      enemyCoins: 8,
      turnCount: 11,
      enemyNames: ["HostBot", "BotTwo", "BotThree", "BotFour", "BotFive", "BotSix", "BotSeven", "BotEight", "BotNine"],
    });
    await mockApi(page, state);
    await page.goto("/game/AbC123xYz9Qq");
    await expect(page.getByRole("heading", { name: "GAME COMPLETED" })).toBeVisible({ timeout: 15000 });

    const m = await page.evaluate(() => {
      const panel = document.querySelector('[data-testid="match-completed-panel"]') as HTMLElement;
      const scroll = document.querySelector('[data-testid="match-completed-scroll"]') as HTMLElement;
      const heading = panel.querySelector("h1") as HTMLElement;
      const pr = panel.getBoundingClientRect();
      const hr = heading.getBoundingClientRect();
      return {
        ih: innerHeight,
        panelTop: pr.top,
        panelBottom: pr.bottom,
        headingTop: hr.top,
        scrollable: scroll.scrollHeight > scroll.clientHeight,
        scrollTop: scroll.scrollTop,
      };
    });
    // Panel inside the viewport; the heading starts reachable at
    // the top of the scroll region. (documentElement.scrollHeight
    // counts the panel's internally-scrolled content, so page
    // overflow is checked by attempting to scroll the page below.)
    const pageScrollY = await page.evaluate(() => {
      window.scrollTo(0, 500);
      return window.scrollY;
    });
    expect(pageScrollY).toBe(0);
    expect(m.panelTop).toBeGreaterThanOrEqual(0);
    expect(m.panelBottom).toBeLessThanOrEqual(m.ih);
    expect(m.headingTop).toBeGreaterThanOrEqual(m.panelTop);
    expect(m.scrollTop).toBe(0);
    expect(m.scrollable).toBe(true);

    // Bottom actions are reachable by scrolling the panel.
    const back = page.getByRole("button", { name: "Back to Lobby" });
    await back.scrollIntoViewIfNeeded();
    await expect(back).toBeVisible();
    await expect(page.getByRole("button", { name: "Play again", exact: true })).toBeVisible();
  });
});

test.describe("active game card layout", () => {
  for (const viewport of [
    { name: "desktop", width: 1280, height: 900 },
    { name: "mobile", width: 390, height: 844 },
  ]) {
    test(`clean card on ${viewport.name}: header top, percentage top-right, rows left-aligned`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      const state = makeState({ myGames: [myGame()] });
      await mockApi(page, state);
      await page.goto("/profile");
      await page.getByRole("button", { name: /Active Games/ }).click();
      const card = page.getByTestId("game-card").first();
      await expect(card).toBeVisible({ timeout: 15000 });
      await expect(card.getByText("Turn 3")).toBeVisible();
      await expect(card.getByTestId("locked-in-donut")).toBeVisible();

      const m = await card.evaluate((el) => {
        const rect = (node: Element | null) => {
          const r = (node as HTMLElement).getBoundingClientRect();
          return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width };
        };
        const header = el.querySelector('[data-testid="game-card-header"]');
        const donut = el.querySelector('[data-testid="locked-in-donut"]');
        const players = el.querySelector('ul[aria-label="Players"]');
        const details = el.querySelector('[data-testid="game-card-details"]');
        const rows = [...el.querySelectorAll('ul[aria-label="Players"] > li')];
        const turn = [...el.querySelectorAll("span")].find((n) => n.textContent === "Turn 3");
        return {
          card: rect(el),
          header: rect(header),
          donut: rect(donut),
          players: rect(players),
          details: rect(details),
          rowLefts: rows.map((r) => rect(r).left),
          turnHasIcon: !!turn?.querySelector("svg") || !!turn?.previousElementSibling?.querySelector("svg"),
          docScrollWidth: document.documentElement.scrollWidth,
          innerWidth,
        };
      });

      // Clear header at the very top of the card (16px padding).
      expect(m.header.top - m.card.top).toBeLessThanOrEqual(17);
      // Percentage sits in the header's top-right corner.
      expect(m.donut.top - m.header.top).toBeLessThanOrEqual(2);
      expect(m.card.right - m.donut.right).toBeLessThanOrEqual(17);
      expect(m.donut.left).toBeGreaterThan(m.card.left + m.card.width / 2);
      // Content immediately below the header, not vertically centered:
      // players start shortly after the header ends.
      expect(m.details.top).toBeGreaterThanOrEqual(m.header.bottom);
      expect(m.details.top - m.header.bottom).toBeLessThanOrEqual(16);
      expect(m.players.top).toBeGreaterThan(m.details.bottom);
      expect(m.players.top - m.details.bottom).toBeLessThanOrEqual(16);
      // Player rows all share the card's left content edge.
      for (const left of m.rowLefts) {
        expect(Math.abs(left - (m.card.left + 16))).toBeLessThanOrEqual(1);
      }
      // No arrow/play icon next to the turn.
      expect(m.turnHasIcon).toBe(false);
      // No horizontal overflow at this width.
      expect(m.docScrollWidth).toBeLessThanOrEqual(m.innerWidth);

      await testInfo.attach(`active-game-card-${viewport.name}`, {
        body: await card.screenshot(),
        contentType: "image/png",
      });
      await expectNoSeriousAxeViolations(page, `active game card ${viewport.name}`);
    });
  }
});

test.describe("footer, support, and game terminology", () => {
  test("footer has Support and Developers, no Refunds; support page links refunds", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/lobby");
    const footer = page.locator("footer");
    await expect(footer.getByRole("link", { name: "Support" })).toHaveAttribute("href", "/support");
    await expect(footer.getByRole("link", { name: "Developers" })).toHaveAttribute("href", "/developers");
    await expect(footer.getByRole("link", { name: "Refunds" })).toHaveCount(0);
    // Lobby terminology: Game, not Match.
    await expect(page.getByText("Create Game")).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("Create Match")).toHaveCount(0);

    await footer.getByRole("link", { name: "Support" }).click();
    await expect(page.getByRole("heading", { name: "Support" })).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("link", { name: /Refund Policy/i }).first()).toHaveAttribute("href", "/refunds");
    await expect(page.getByRole("link", { name: /developer documentation/i })).toHaveAttribute("href", "/developers");
    await expectNoSeriousAxeViolations(page, "support page");
  });

  test("profile Active Games sits below the robot image and stats row", async ({ page }) => {
    const state = makeState({ myGames: [myGame()] });
    await mockApi(page, state);
    await page.goto("/profile");
    const toggle = page.getByRole("button", { name: /Active Games/ });
    await expect(toggle).toBeVisible({ timeout: 15000 });
    const order = await page.evaluate(() => {
      const stats = [...document.querySelectorAll("div")].find((d) => d.textContent === "Played");
      const robot = document.querySelector('[data-testid="active-operator-robot"]');
      const active = [...document.querySelectorAll("button")].find((b) =>
        b.textContent?.includes("Active Games")
      );
      return {
        statsBottom: stats?.getBoundingClientRect().bottom ?? 0,
        robotBottom: robot?.getBoundingClientRect().bottom ?? 0,
        activeTop: active?.getBoundingClientRect().top ?? 0,
      };
    });
    expect(order.activeTop).toBeGreaterThan(order.statsBottom);
    expect(order.activeTop).toBeGreaterThan(order.robotBottom);
  });
});
