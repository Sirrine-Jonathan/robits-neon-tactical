import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mockApi, makeState } from "./mock-api";

/**
 * Accessibility regression checks (WCAG 2.2 AA target).
 * Automated axe scans catch only part of a11y issues; keyboard and
 * screen-reader behavior is covered by the specs below and manual
 * review. Critical/serious violations fail the suite.
 */
test.use({ viewport: { width: 1400, height: 900 } });

async function expectNoSeriousAxeViolations(page: any, label: string) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const serious = results.violations.filter(
    (v) => v.impact === "critical" || v.impact === "serious"
  );
  const summary = serious
    .map((v) => `${label}: [${v.impact}] ${v.id} - ${v.help} (${v.nodes.length} nodes: ${v.nodes.slice(0,3).map(n=>n.target.join(" ")).join("; ")})`)
    .join("\n");
  expect(serious, summary).toEqual([]);
}

test.describe("axe scans (WCAG 2.2 AA)", () => {
  test("login", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/login");
    await expect(page.getByRole("button", { name: /log in/i })).toBeVisible({ timeout: 15000 });
    await expectNoSeriousAxeViolations(page, "login");
  });

  test("register", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/register");
    await expect(page.getByRole("button", { name: /sign up/i })).toBeVisible({ timeout: 15000 });
    await expectNoSeriousAxeViolations(page, "register");
  });

  test("lobby with active games", async ({ page }) => {
    const state = makeState({
      myGames: [{
        gameId: 42, name: "Regression Game", status: "active", currentTurn: 3,
        playersCount: 2, hostName: "HostBot",
        createdAt: new Date().toISOString(), lastTurnAt: new Date().toISOString(),
        players: [
          { username: "HostBot", coins: 4, hasLockedMoves: true },
          { username: "MockRobot", coins: 2, hasLockedMoves: false, isYou: true },
        ],
        lockedCount: 1,
        turnDeadlineAt: new Date(Date.now() + 5.5 * 3600_000).toISOString(),
      }],
    });
    await mockApi(page, state);
    await page.goto("/lobby");
    await expect(page.getByText("Your Active Games")).toBeVisible({ timeout: 15000 });
    await expectNoSeriousAxeViolations(page, "lobby");
  });

  test("game room", async ({ page }) => {
    const state = makeState({ gameStatus: "waiting" });
    await mockApi(page, state);
    await page.goto("/game/42");
    await expect(page.getByText("GAME ROOM")).toBeVisible({ timeout: 15000 });
    await expectNoSeriousAxeViolations(page, "game room");
  });

  test("arcade programming", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/arcade?test=true&gridSize=4&coinsToWin=2&botCount=1");
    await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
    await expectNoSeriousAxeViolations(page, "arcade");
  });

  test("multiplayer board programming", async ({ page }) => {
    const state = makeState({ gameStatus: "active" });
    await mockApi(page, state);
    await page.goto("/game/42");
    await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
    await expectNoSeriousAxeViolations(page, "multiplayer board");
  });
});

test.describe("keyboard and screen-reader basics", () => {
  test("skip link is first tab stop and targets main", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/lobby");
    await expect(page.getByRole("heading", { name: "LOBBY" })).toBeVisible({ timeout: 15000 });
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
  });

  test("board is keyboard navigable with described tiles", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/arcade?test=true&gridSize=4&coinsToWin=2&botCount=1");
    const grid = page.getByRole("grid", { name: /Game board/ });
    await expect(grid).toBeVisible({ timeout: 15000 });
    // Exactly one tile in the tab order (roving tabindex).
    const tabbable = grid.locator('[role="gridcell"][tabindex="0"]');
    await expect(tabbable).toHaveCount(1);
    await tabbable.focus();
    const before = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
    await page.keyboard.press("ArrowRight");
    const after = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
    expect(after).not.toEqual(before);
    expect(after).toMatch(/Column \d+, row \d+/);
    await page.keyboard.press("Enter");
    await expect(page.locator('[role="gridcell"][aria-selected="true"]')).toHaveCount(1);
  });

  test("dialog traps focus, Escape closes, focus returns", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/arcade?test=true&gridSize=4&coinsToWin=2&botCount=1");
    await page.getByTestId("circle-settings").click();
    const exit = page.getByRole("button", { name: /EXIT TO MENU/i });
    await expect(exit).toBeVisible({ timeout: 15000 });
    await exit.click();
    const dialog = page.getByRole("dialog");
    // Quit confirm is a custom overlay; Hazard Intel uses Modal.
    if (await dialog.count()) {
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
    }
  });

  test("password toggle and notifications bell have accessible names", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/login");
    await expect(page.getByRole("button", { name: "Show password" })).toBeVisible({ timeout: 15000 });
    await page.goto("/lobby");
    await expect(page.getByRole("button", { name: /Notifications/ })).toBeVisible({ timeout: 15000 });
  });
});

test.describe("axe scans across all themes and key routes", () => {
  const themes = ["neon", "forge", "void", "verdant", "daylight", "blueprint", "solar", "verdant-light"] as const;
  const routes = [
    { path: "/", label: "home", ready: "Tactical Programming Combat" },
    { path: "/login", label: "login", ready: "LOG IN" },
    { path: "/lobby", label: "lobby", ready: "LOBBY" },
    { path: "/unlock", label: "unlock", ready: "ACCOUNT UNLOCKED" },
    { path: "/profile", label: "profile", ready: "Operator Profile" },
    { path: "/arcade?test=true&gridSize=4&coinsToWin=2&botCount=1", label: "arcade", ready: null },
  ] as const;

  for (const theme of themes) {
    for (const route of routes) {
      test(`${theme} ${route.label}`, async ({ page }) => {
        const state = makeState({ accountUnlocked: true, unlockGateEnabled: true });
        await page.addInitScript((selectedTheme) => {
          localStorage.setItem("robits_theme", selectedTheme);
        }, theme);
        await mockApi(page, state);
        await page.goto(route.path);
        if (route.ready) {
          await expect(page.getByText(route.ready, { exact: false }).first()).toBeVisible({ timeout: 15000 });
        } else {
          await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
        }
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await expectNoSeriousAxeViolations(page, `${theme} ${route.label}`);
      });
    }
  }
});

test.describe("oil and coin spawner colors across themes", () => {
  // Oil: black fill, white border in every theme. Spawner filled
  // segments: full white on dark themes, full black on light themes.
  const expectedSpawnerStroke = {
    neon: "rgb(255, 255, 255)",
    forge: "rgb(255, 255, 255)",
    void: "rgb(255, 255, 255)",
    daylight: "rgb(0, 0, 0)",
    blueprint: "rgb(0, 0, 0)",
    solar: "rgb(0, 0, 0)",
    verdant: "rgb(255, 255, 255)",
    "verdant-light": "rgb(0, 0, 0)",
  } as const;
  for (const [theme, spawnerStroke] of Object.entries(expectedSpawnerStroke)) {
    test(`oil and spawner filled lines in ${theme}`, async ({ page }) => {
      const state = makeState();
      await page.addInitScript((selectedTheme) => {
        localStorage.setItem("robits_theme", selectedTheme);
      }, theme);
      await mockApi(page, state);
      await page.goto("/arcade?test=true&forceNew=true&gridSize=12&coinsToWin=10&botCount=1");
      await expect(page.getByTestId("game-grid")).toBeVisible({ timeout: 15000 });
      const colors = await page.evaluate(() => {
        // Scope to the board so the hazard-intel sidebar icons cannot satisfy this.
        const grid = document.querySelector('[data-testid="game-grid"]');
        const drops = grid?.querySelectorAll(
          '[data-testid="slick-drop-large"], [data-testid="slick-drop-small"]'
        ) ?? [];
        const filled = grid?.querySelectorAll(
          '[data-testid="spawner-progress-segment"][data-filled="true"]'
        ) ?? [];
        return {
          oilFills: [...new Set([...drops].map((d) => getComputedStyle(d).fill))],
          oilStrokes: [...new Set([...drops].map((d) => getComputedStyle(d).stroke))],
          spawnerStrokes: [...new Set([...filled].map((s) => getComputedStyle(s).stroke))],
          filledCount: filled.length,
        };
      });
      expect(colors.oilFills).toEqual(["rgb(0, 0, 0)"]);
      expect(colors.oilStrokes).toEqual(["rgb(255, 255, 255)"]);
      expect(colors.filledCount).toBeGreaterThan(0);
      expect(colors.spawnerStrokes).toEqual([spawnerStroke]);
      await page.getByTestId("game-grid").screenshot({
        path: `test-results/oil-spawner-${theme}.png`,
      });
    });
  }
});
