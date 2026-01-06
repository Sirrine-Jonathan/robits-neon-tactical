import { test, expect } from '@playwright/test';

test.describe('Hazard Integrity', () => {
  test.beforeEach(async ({ page }) => {
    // 1. Navigate to arcade test board
    await page.goto('/arcade?test=true');

    // Reset guest state to ensure we start at Turn 1
    await page.evaluate(() => localStorage.removeItem('guest_arcade_state'));
    await page.goto('/arcade?test=true');

    await expect(page.getByText('Tactical Planning: Turn 1')).toBeVisible();
  });

  test('should execute south conveyor chain correctly', async ({ page }) => {
    // Path: (0,0)S -> MOVE -> (0,1)S -> (0,2)S -> (0,3)E -> (1,3)S -> (1,4)
    await page.getByRole('button', { name: 'MOVE' }).click();
    for (let i = 0; i < 6; i++) {
        await page.getByRole('button', { name: 'STAY' }).click();
    }

    await page.getByRole('button', { name: 'EXECUTE' }).click();

    await expect(page.getByText('Tactical Planning: Turn 2')).toBeVisible({ timeout: 15000 });
    
    const playerPos = page.locator('[data-testid="pos-guest-player"]');
    await expect(playerPos).toHaveText('[1,4]');
  });

  test('should execute oil slick correctly', async ({ page }) => {
    // SLICK at (2,1)
    // Path: (0,0)S -> LEFT(E) -> 2xMOVE to (2,0) -> RIGHT(S) -> MOVE to (2,1)SLICK -> (2,2)
    await page.getByRole('button', { name: 'LEFT' }).click(); 
    await page.getByRole('button', { name: 'MOVE' }).click(); 
    await page.getByRole('button', { name: 'MOVE' }).click(); 
    await page.getByRole('button', { name: 'RIGHT' }).click(); 
    await page.getByRole('button', { name: 'MOVE' }).click(); 
    await page.getByRole('button', { name: 'STAY' }).click();
    await page.getByRole('button', { name: 'STAY' }).click();
    
    await page.getByRole('button', { name: 'EXECUTE' }).click();

    await expect(page.getByText('Tactical Planning: Turn 2')).toBeVisible({ timeout: 15000 });
    const playerPos = page.locator('[data-testid="pos-guest-player"]');
    await expect(playerPos).toHaveText('[2,2]');
  });

  test('should execute warp correctly', async ({ page }) => {
    // WARP at (3,1) -> (3,7)
    // Path: (0,0)S -> LEFT(E) -> 3xMOVE to (3,0) -> RIGHT(S) -> MOVE(3,1)WARP -> (3,7)
    await page.getByRole('button', { name: 'LEFT' }).click(); 
    await page.getByRole('button', { name: 'MOVE' }).click(); 
    await page.getByRole('button', { name: 'MOVE' }).click(); 
    await page.getByRole('button', { name: 'MOVE' }).click(); 
    await page.getByRole('button', { name: 'RIGHT' }).click(); 
    await page.getByRole('button', { name: 'MOVE' }).click(); // Hits WARP
    await page.getByRole('button', { name: 'STAY' }).click();
    
    await page.getByRole('button', { name: 'EXECUTE' }).click();

    await expect(page.getByText('Tactical Planning: Turn 2')).toBeVisible({ timeout: 15000 });
    const playerPos = page.locator('[data-testid="pos-guest-player"]');
    await expect(playerPos).toHaveText('[3,7]');
  });

  test('should execute shock hazard correctly', async ({ page }) => {
    // SHOCK at (4,1)
    // Path: (0,0)S -> LEFT(E) -> 4xMOVE to (4,0) -> RIGHT(S) -> MOVE to (4,1)SHOCK 
    await page.getByRole('button', { name: 'LEFT' }).click(); // E
    await page.getByRole('button', { name: 'MOVE' }).click(); 
    await page.getByRole('button', { name: 'MOVE' }).click(); 
    await page.getByRole('button', { name: 'MOVE' }).click(); 
    await page.getByRole('button', { name: 'MOVE' }).click(); // (4,0)
    await page.getByRole('button', { name: 'RIGHT' }).click(); // S
    await page.getByRole('button', { name: 'MOVE' }).click(); // 7th move: hits SHOCK at (4,1)
    
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 2')).toBeVisible({ timeout: 15000 });

    const playerPos = page.locator('[data-testid="pos-guest-player"]');
    await expect(playerPos).toHaveText('[4,1]');

    // Turn 2: first MOVE should be skipped.
    await page.getByRole('button', { name: 'MOVE' }).click(); // SKIPPED
    for (let i = 0; i < 6; i++) {
        await page.getByRole('button', { name: 'STAY' }).click();
    }
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    
    await expect(page.getByText('Tactical Planning: Turn 3')).toBeVisible({ timeout: 15000 });
    // Still at (4,1)
    await expect(playerPos).toHaveText('[4,1]');
  });

  test('should execute rotator correctly', async ({ page }) => {
    // CW Rotator moved to (9,1)
    await page.getByRole('button', { name: 'LEFT' }).click(); // 1: E
    await page.getByRole('button', { name: 'MOVE' }).click(); // 2: (1,0)
    await page.getByRole('button', { name: 'MOVE' }).click(); // 3: (2,0)
    await page.getByRole('button', { name: 'MOVE' }).click(); // 4: (3,0)
    await page.getByRole('button', { name: 'MOVE' }).click(); // 5: (4,0)
    await page.getByRole('button', { name: 'MOVE' }).click(); // 6: (5,0)
    await page.getByRole('button', { name: 'MOVE' }).click(); // 7: (6,0)
    
    await page.getByRole('button', { name: 'EXECUTE' }).click(); 
    await expect(page.getByText('Tactical Planning: Turn 2')).toBeVisible({ timeout: 15000 });

    // Turn 2: Get to (9,1)
    await page.getByRole('button', { name: 'MOVE' }).click(); // 1: (7,0)
    await page.getByRole('button', { name: 'MOVE' }).click(); // 2: (8,0)
    await page.getByRole('button', { name: 'MOVE' }).click(); // 3: (9,0)
    await page.getByRole('button', { name: 'RIGHT' }).click(); // 4: S
    await page.getByRole('button', { name: 'MOVE' }).click(); // 5: (9,1) ROTATOR CW
    await page.getByRole('button', { name: 'STAY' }).click(); // 6
    await page.getByRole('button', { name: 'STAY' }).click(); // 7
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 3')).toBeVisible({ timeout: 15000 });
    
    // Facing WEST (3). Turn 3: MOVE should go to (8,1)
    await page.getByRole('button', { name: 'MOVE' }).click(); // 1: (8,1)
    for (let i = 0; i < 6; i++) {
        await page.getByRole('button', { name: 'STAY' }).click(); // 2-7
    }
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 4')).toBeVisible({ timeout: 15000 });
    
    const playerPos = page.locator('[data-testid="pos-guest-player"]');
    await expect(playerPos).toHaveText('[8,1]');
  });
});
