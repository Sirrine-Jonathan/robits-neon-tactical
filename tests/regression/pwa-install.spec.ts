import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mockApi, makeState } from "./mock-api";

/**
 * Homepage PWA install card. The regression server is localhost, so
 * the card must carry the LOCAL identity (name, badge, manifest)
 * and never the production one. Platform signals are simulated:
 * beforeinstallprompt, getInstalledRelatedApps, display-mode, and
 * an iOS user agent.
 */

async function expectNoSeriousAxeViolations(page: any, label: string) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const serious = results.violations.filter(
    (v) => v.impact === "critical" || v.impact === "serious"
  );
  const summary = serious
    .map((v) => `${label}: [${v.impact}] ${v.id} - ${v.help}`)
    .join("\n");
  expect(serious, summary).toEqual([]);
}

test.describe("homepage PWA install card", () => {
  test.use({ viewport: { width: 1400, height: 900 } });

  test("always visible in a browser tab with local identity and manifest", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/");

    const card = page.getByTestId("pwa-install-card");
    await expect(card).toBeVisible({ timeout: 15000 });
    await expect(card).toHaveAttribute("data-pwa-environment", "local");
    await expect(page.getByRole("heading", { name: /Install Robits Local as an app/i })).toBeVisible();
    await expect(page.getByTestId("pwa-environment-badge")).toContainText("LOCAL");
    await expect(card).toContainText("not production Robits");
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest-local.json");
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", "/apple-icon-180-local.png");
    await expect(page).toHaveTitle(/Robits Local/);
    await expectNoSeriousAxeViolations(page, "homepage install card");
    await page.screenshot({ path: "test-results/pwa-homepage-desktop.png", fullPage: true });
  });

  test("beforeinstallprompt drives the Install button; dismissal keeps the card", async ({ page }) => {
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/");
    await expect(page.getByTestId("pwa-install-card")).toBeVisible({ timeout: 15000 });

    await page.evaluate(() => {
      const event = new Event("beforeinstallprompt") as any;
      event.platforms = ["web"];
      event.prompt = async () => {
        (window as any).__pwaPromptCalls = ((window as any).__pwaPromptCalls ?? 0) + 1;
      };
      event.userChoice = Promise.resolve({ outcome: "dismissed", platform: "web" });
      window.dispatchEvent(event);
    });

    const install = page.getByRole("button", { name: /Install Robits Local/i });
    await expect(install).toBeVisible();
    await expect(page.getByTestId("pwa-install-card")).toHaveAttribute(
      "data-install-state",
      "prompt_available"
    );
    await install.click();
    await expect(page.getByRole("status")).toContainText("You can install anytime");
    expect(await page.evaluate(() => (window as any).__pwaPromptCalls)).toBe(1);
    // No snooze: the entry point survives a dismissed prompt.
    await expect(page.getByTestId("pwa-install-card")).toBeVisible();
    await expect(page.getByRole("button", { name: /Show install steps/i })).toBeVisible();
  });

  test("getInstalledRelatedApps switches the card to Open", async ({ page }) => {
    const state = makeState();
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "getInstalledRelatedApps", {
        configurable: true,
        value: async () => [
          { platform: "webapp", url: "/manifest-local.json", id: "/?environment=local" },
        ],
      });
    });
    await mockApi(page, state);
    await page.goto("/");

    const card = page.getByTestId("pwa-install-card");
    await expect(card).toHaveAttribute("data-install-state", "installed", { timeout: 15000 });
    await expect(page.getByRole("heading", { name: /Robits Local is installed/i })).toBeVisible();
    const open = page.getByRole("link", { name: /Open Robits Local/i });
    await expect(open).toBeVisible();
    await expect(open).toHaveAttribute("href", "/?source=pwa-local-open");
    await expect(page.getByRole("button", { name: /Install Robits Local/i })).toHaveCount(0);
    await page.screenshot({ path: "test-results/pwa-installed-open.png", fullPage: true });
  });

  test("hidden when already running as the installed PWA", async ({ page }) => {
    const state = makeState();
    await page.addInitScript(() => {
      const original = window.matchMedia.bind(window);
      window.matchMedia = ((query: string) => {
        if (query === "(display-mode: standalone)") {
          return {
            matches: true,
            media: query,
            onchange: null,
            addEventListener: () => {},
            removeEventListener: () => {},
            addListener: () => {},
            removeListener: () => {},
            dispatchEvent: () => false,
          } as MediaQueryList;
        }
        if (query === "(display-mode: browser)") {
          return {
            matches: false,
            media: query,
            onchange: null,
            addEventListener: () => {},
            removeEventListener: () => {},
            addListener: () => {},
            removeListener: () => {},
            dispatchEvent: () => false,
          } as MediaQueryList;
        }
        return original(query);
      }) as typeof window.matchMedia;
    });
    await mockApi(page, state);
    await page.goto("/");
    await expect(page.getByText("Tactical Programming Combat")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("pwa-install-card")).toHaveCount(0);
  });

  test("dev icon carries a clear DEV badge", async ({ page }) => {
    await page.goto("/manifest-icon-512-dev.png");
    await page.screenshot({ path: "test-results/pwa-dev-icon.png" });
    const manifest = await page.evaluate(async () => {
      const response = await fetch("/manifest-dev.json");
      return response.json();
    });
    expect(manifest.name).toBe("Robits Dev");
    expect(manifest.short_name).toBe("Robits Dev");
    expect(manifest.icons[0].src).toBe("/manifest-icon-192-dev.png");
    expect(manifest.related_applications).toContainEqual(
      expect.objectContaining({
        platform: "webapp",
        url: "/manifest-dev.json",
        id: "https://dev--robits.netlify.app/?environment=dev",
      })
    );
  });
});

test.describe("homepage PWA install card on iOS", () => {
  test("Share-sheet instructions inline and in an accessible dialog", async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    const state = makeState();
    await mockApi(page, state);
    await page.goto("/");

    const card = page.getByTestId("pwa-install-card");
    await expect(card).toBeVisible({ timeout: 15000 });
    await expect(
      page.getByRole("heading", { name: /Add Robits Local to your Home Screen/i })
    ).toBeVisible();
    await expect(card).toContainText("Tap Share, then Add to Home Screen");
    await page.screenshot({ path: "test-results/pwa-homepage-ios.png", fullPage: true });

    const steps = page.getByRole("button", { name: /Show install steps/i });
    await steps.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Add to Home Screen");
    await expect(dialog).toContainText("Open as Web App");
    await expect(dialog).toContainText("sign in again");
    await expectNoSeriousAxeViolations(page, "iOS install dialog");
    await page.screenshot({ path: "test-results/pwa-ios-instructions.png" });

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(steps).toBeFocused();
    await context.close();
  });
});
