import type { Page } from "@playwright/test";
import {
  createHandlers,
  createMockState,
  type MockApiState,
} from "../../src/mocks/handlers";

/**
 * Playwright <-> MSW bridge for the regression suite.
 *
 * The handlers themselves are plain MSW handlers (src/mocks/handlers.ts,
 * shared with `vite dev` and Vitest). Here they run in the Node test
 * process: Playwright intercepts each `/.netlify/functions/*` request
 * and we resolve it through the MSW handlers bound to this test's
 * state object. That keeps per-test state control synchronous - a test
 * mutates `state` and the very next poll sees the new world - with no
 * service worker, no database, and no way to reach production.
 */

export type MockState = MockApiState;
export const makeState = createMockState;

export const openGame = (overrides: Record<string, any> = {}) => ({
  gameId: 42,
  name: "Regression Game",
  status: "waiting",
  playersCount: 1,
  maxPlayers: 4,
  hostName: "HostBot",
  ...overrides,
});

/** Seed a fake session and answer every backend call via MSW handlers. */
export async function mockApi(page: Page, state: MockState) {
  const handlers = createHandlers(state);

  await page.addInitScript(() => {
    localStorage.setItem("authToken", "regression-test-token");
    // Regression build configures a dummy analytics provider so the
    // consent banner is testable; default to denied so it stays out
    // of every other spec. The consent spec removes this seed.
    localStorage.setItem("robits_analytics_consent", "denied");
  });

  // Never reach real tracking/ad hosts: dummy GTM/AdSense/PostHog
  // are configured in the regression build so specs can assert
  // whether the app even attempts those requests (portal mode
  // must attempt none); attempts are fulfilled locally.
  await page.route(
    /googletagmanager\.com|pagead2\.googlesyndication\.com|posthog\.com/,
    (route) =>
      route.fulfill({ status: 200, contentType: "application/javascript", body: "" })
  );

  await page.route("**/.netlify/functions/**", async (route) => {
    const req = route.request();
    const request = new Request(req.url(), {
      method: req.method(),
      headers: req.headers(),
      body: ["GET", "HEAD"].includes(req.method())
        ? undefined
        : (req.postData() ?? undefined),
    });

    for (const handler of handlers) {
      const result = await handler.run({
        request: request.clone() as any,
        requestId: crypto.randomUUID(),
      });
      if (result?.response) {
        const headers: Record<string, string> = {};
        result.response.headers.forEach((value, key) => {
          headers[key] = value;
        });
        return route.fulfill({
          status: result.response.status,
          headers,
          body: Buffer.from(await result.response.arrayBuffer()),
        });
      }
    }

    // The catch-all handler in createHandlers should make this
    // unreachable; fail loudly rather than hitting a real backend.
    return route.fulfill({
      status: 501,
      contentType: "application/json",
      body: JSON.stringify({ message: `Unmocked: ${req.url()}` }),
    });
  });
}

/**
 * Wait out the intro zoom / GAME STARTING banner. A fixed sleep
 * samples mid-zoom under load, and the grid transiently spans
 * strip-to-bar before the zoom even starts, so poll for the
 * banner to go and the grid box to hold still across samples.
 */
export async function waitForBoardSettled(page: Page) {
  await page
    .getByTestId("game-starting-banner")
    .waitFor({ state: "hidden", timeout: 30000 })
    .catch(() => {});
  const grid = page.getByTestId("game-grid");
  let previous = await grid.boundingBox();
  let stableSamples = 0;
  for (let i = 0; i < 120 && stableSamples < 3; i++) {
    await page.waitForTimeout(250);
    const current = await grid.boundingBox();
    if (
      current &&
      previous &&
      Math.abs(current.x - previous.x) < 0.5 &&
      Math.abs(current.y - previous.y) < 0.5 &&
      Math.abs(current.width - previous.width) < 0.5 &&
      Math.abs(current.height - previous.height) < 0.5
    ) {
      stableSamples++;
    } else {
      stableSamples = 0;
    }
    previous = current;
  }
}
