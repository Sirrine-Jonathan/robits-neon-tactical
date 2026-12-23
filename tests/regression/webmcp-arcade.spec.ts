import { test, expect } from "@playwright/test";
import { mockApi, makeState } from "./mock-api";

/**
 * WebMCP arcade AI invite spike: incapable browsers get BOT
 * fallback; a mocked document.modelContext agent can read public
 * state and submit a program that plays the first opponent seat.
 * Real Gemini-in-Chrome remains unverified until tested on a
 * WebMCP-capable browser.
 */
test.use({ viewport: { width: 1400, height: 900 } });

test("incapable browser shows BOT fallback", async ({ page }) => {
  await mockApi(page, makeState());
  await page.goto("/arcade?test=true&forceNew=true&gridSize=4&coinsToWin=2&botCount=1");
  await page.getByRole("button", { name: "Invite AI opponent" }).click();
  await expect(page.getByText(/BOT fallback/)).toBeVisible();
});

test("mocked WebMCP agent connects and submits a program", async ({ page }) => {
  await page.addInitScript(() => {
    const tools = new Map<string, any>();
    (window as any).__arcadeTools = tools;
    Object.defineProperty(document, "modelContext", {
      value: {
        registerTool: (tool: any) => tools.set(tool.name, tool),
      },
    });
  });
  await mockApi(page, makeState());
  await page.goto("/arcade?test=true&forceNew=true&gridSize=4&coinsToWin=2&botCount=1&aiTimeoutMs=3000");
  await page.getByRole("button", { name: "Invite AI opponent" }).click();
  await expect(page.getByText(/Waiting for your browser AI agent/)).toBeVisible();

  const state = await page.evaluate(async () => {
    const tools = (window as any).__arcadeTools;
    return tools.get("get_arcade_state").execute({});
  });
  expect(state.mode).toBe("arcade");
  expect(JSON.stringify(state)).not.toContain("bot-0");
  await expect(page.getByText(/AI opponent via WebMCP connected/)).toBeVisible();

  await page.evaluate(async () => {
    const tools = (window as any).__arcadeTools;
    await tools.get("submit_arcade_program").execute({
      turn: 1,
      moves: ["STAY", "STAY"],
    });
  });

  // Lock the human program; the turn resolves with the agent seat.
  await page.getByRole("button", { name: "FORWARD", exact: true }).click();
  await page.getByRole("button", { name: /LOCK PROGRAM/i }).click();
  await expect(page.getByTestId("turn-phase")).toContainText("Turn 2", { timeout: 30000 });
});
