import { test, expect } from '@playwright/test';

test.describe('Hazard Integrity', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/arcade?test=true');
    await page.evaluate(() => localStorage.removeItem('guest_arcade_state'));
    await page.goto('/arcade?test=true');
    await expect(page.getByText('Tactical Planning: Turn 1')).toBeVisible();
  });

  test('should execute south conveyor chain correctly', async ({ page }) => {
    await page.getByRole('button', { name: 'MOVE' }).click(); // 1
    for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'STAY' }).click(); // 2-7
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 2')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('[data-testid="pos-guest-player"]')).toHaveText('[1,4]');
  });

  test('should execute oil slick correctly', async ({ page }) => {
    await page.getByRole('button', { name: 'LEFT' }).click(); // 1: E
    await page.getByRole('button', { name: 'MOVE' }).click(); // 2
    await page.getByRole('button', { name: 'MOVE' }).click(); // 3: (2,0)
    await page.getByRole('button', { name: 'RIGHT' }).click(); // 4: S
    await page.getByRole('button', { name: 'MOVE' }).click(); // 5: (2,1) SLICK -> (2,2)
    await page.getByRole('button', { name: 'STAY' }).click(); // 6
    await page.getByRole('button', { name: 'STAY' }).click(); // 7
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 2')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('[data-testid="pos-guest-player"]')).toHaveText('[2,2]');
  });

  test('should execute warp correctly', async ({ page }) => {
    await page.getByRole('button', { name: 'LEFT' }).click(); // 1: E
    await page.getByRole('button', { name: 'MOVE' }).click(); // 2
    await page.getByRole('button', { name: 'MOVE' }).click(); // 3
    await page.getByRole('button', { name: 'MOVE' }).click(); // 4: (3,0)
    await page.getByRole('button', { name: 'RIGHT' }).click(); // 5: S
    await page.getByRole('button', { name: 'MOVE' }).click(); // 6: WARP (3,1) -> (3,7)
    await page.getByRole('button', { name: 'STAY' }).click(); // 7
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 2')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('[data-testid="pos-guest-player"]')).toHaveText('[3,7]');
  });

  test('should execute shock hazard correctly', async ({ page }) => {
    await page.getByRole('button', { name: 'LEFT' }).click(); // 1: E
    await page.getByRole('button', { name: 'MOVE' }).click(); // 2
    await page.getByRole('button', { name: 'MOVE' }).click(); // 3
    await page.getByRole('button', { name: 'MOVE' }).click(); // 4
    await page.getByRole('button', { name: 'MOVE' }).click(); // 5: (4,0)
    await page.getByRole('button', { name: 'RIGHT' }).click(); // 6: S
    await page.getByRole('button', { name: 'MOVE' }).click(); // 7: SHOCK at (4,1)
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 2')).toBeVisible({ timeout: 15000 });

    const playerPos = page.locator('[data-testid="pos-guest-player"]');
    await page.getByRole('button', { name: 'MOVE' }).click(); // 1: Should be SKIPPED
    for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'STAY' }).click(); // 2-7
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 3')).toBeVisible({ timeout: 15000 });
    await expect(playerPos).toHaveText('[4,1]');
  });

  test('should execute end-of-turn rotator correctly', async ({ page }) => {
    // CW Rotator at (9,3)
    await page.getByRole('button', { name: 'LEFT' }).click(); // E
    for(let i=0; i<6; i++) await page.getByRole('button', { name: 'MOVE' }).click(); // (6,0)
    await page.getByRole('button', { name: 'EXECUTE' }).click(); 
    await expect(page.getByText('Tactical Planning: Turn 2')).toBeVisible({ timeout: 15000 });

    // T2: face E, 3 moves to (9,0), face S, 3 moves to (9,3)
    await page.getByRole('button', { name: 'MOVE' }).click(); // (7,0)
    await page.getByRole('button', { name: 'MOVE' }).click(); // (8,0)
    await page.getByRole('button', { name: 'MOVE' }).click(); // (9,0)
    await page.getByRole('button', { name: 'RIGHT' }).click(); // face S
    await page.getByRole('button', { name: 'MOVE' }).click(); // (9,1)
    await page.getByRole('button', { name: 'MOVE' }).click(); // (9,2)
    await page.getByRole('button', { name: 'MOVE' }).click(); // (9,3) ROTATOR CW
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 3')).toBeVisible({ timeout: 15000 });
    
    // Facing WEST (3). Turn 3: MOVE should go to (8,3)
    await page.getByRole('button', { name: 'MOVE' }).click(); 
    for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'STAY' }).click();
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 4')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('[data-testid="pos-guest-player"]')).toHaveText('[8,3]');
  });

  test('should execute magnet pull correctly', async ({ page }) => {
    // 1. Turn 1: Move to (5,0)
    await page.getByRole('button', { name: 'LEFT' }).click(); // 1: face E
    for(let i=0; i<5; i++) await page.getByRole('button', { name: 'MOVE' }).click(); // 2-6: (5,0)
    await page.getByRole('button', { name: 'STAY' }).click(); // 7
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 2')).toBeVisible({ timeout: 15000 });

    // 2. Turn 2: Move to (5,4) (Adjacent to Magnet at 5,5)
    await page.getByRole('button', { name: 'RIGHT' }).click(); // 1: face S
    await page.getByRole('button', { name: 'MOVE' }).click(); // 2
    await page.getByRole('button', { name: 'MOVE' }).click(); // 3
    await page.getByRole('button', { name: 'MOVE' }).click(); // 4
    await page.getByRole('button', { name: 'MOVE' }).click(); // 5: (5,4)
    await page.getByRole('button', { name: 'STAY' }).click(); // 6
    await page.getByRole('button', { name: 'STAY' }).click(); // 7
    await page.getByRole('button', { name: 'EXECUTE' }).click(); 
    await expect(page.getByText('Tactical Planning: Turn 3')).toBeVisible({ timeout: 15000 });

    // End of T2: Pulled to (5,5)
    await expect(page.locator('[data-testid="pos-guest-player"]')).toHaveText('[5,5]');
  });
});
