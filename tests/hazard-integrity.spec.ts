import { test, expect } from '@playwright/test';

test.describe('Hazard Integrity', () => {
  test.beforeEach(async ({ page }) => {
    // 1. Navigate to arcade test board
    await page.goto('/arcade?test=true');

    // 2. Reset guest state to ensure we start at Turn 1
    await page.evaluate(() => localStorage.removeItem('guest_arcade_state'));
    await page.goto('/arcade?test=true');

    // 3. Ensure the clear "Planning" state is visible
    await expect(page.getByText('Tactical Planning: Turn 1')).toBeVisible();
  });

  test('should execute south conveyor chain correctly', async ({ page }) => {
    // Path: (0,0)S -> MOVE to (0,1)S conveyor -> slide south chain to (1,4)
    await page.getByRole('button', { name: 'MOVE' }).click(); // 1
    for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'STAY' }).click(); // 2-7
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 2')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('[data-testid="pos-guest-player"]')).toHaveText('[1,4]');
  });

  test('should execute oil slick correctly', async ({ page }) => {
    // SLICK at (2,1). (0,0)S -> LEFT(E) -> 2xMOVE to (2,0) -> RIGHT(S) -> MOVE to (2,1)SLICK -> (2,2)
    await page.getByRole('button', { name: 'LEFT' }).click(); // 1: face E
    await page.getByRole('button', { name: 'MOVE' }).click(); // 2
    await page.getByRole('button', { name: 'MOVE' }).click(); // 3: (2,0)
    await page.getByRole('button', { name: 'RIGHT' }).click(); // 4: face S
    await page.getByRole('button', { name: 'MOVE' }).click(); // 5: (2,1)SLICK -> (2,2)
    await page.getByRole('button', { name: 'STAY' }).click(); // 6
    await page.getByRole('button', { name: 'STAY' }).click(); // 7
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 2')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('[data-testid="pos-guest-player"]')).toHaveText('[2,2]');
  });

  test('should execute warp correctly', async ({ page }) => {
    // WARP at (5,3) -> (5,7)
    // T1: Move to (5,0)
    await page.getByRole('button', { name: 'LEFT' }).click(); // 1: face E
    for(let i=0; i<5; i++) await page.getByRole('button', { name: 'MOVE' }).click(); // 2-6: (5,0)
    await page.getByRole('button', { name: 'STAY' }).click(); // 7
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 2')).toBeVisible({ timeout: 15000 });

    // T2: face S, 3xMOVE to (5,3)WARP -> (5,7)
    await page.getByRole('button', { name: 'RIGHT' }).click(); // 1: face S
    await page.getByRole('button', { name: 'MOVE' }).click(); // 2: (5,1)
    await page.getByRole('button', { name: 'MOVE' }).click(); // 3: (5,2)
    await page.getByRole('button', { name: 'MOVE' }).click(); // 4: (5,3)Hits WARP -> (5,7)
    for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'STAY' }).click(); // 5-7
    await page.getByRole('button', { name: 'EXECUTE' }).click();

    await expect(page.getByText('Tactical Planning: Turn 3')).toBeVisible({ timeout: 15000 });
    const playerPos = page.locator('[data-testid="pos-guest-player"]');
    await expect(playerPos).toHaveText('[5,7]');
  });

  test('should execute shock hazard correctly', async ({ page }) => {
    // SHOCK at (4,1). (0,0)S -> LEFT(E) -> 4xMOVE to (4,0) -> RIGHT(S) -> MOVE to (4,1)SHOCK -> TURN 2 SKIP
    await page.getByRole('button', { name: 'LEFT' }).click(); // 1: E
    await page.getByRole('button', { name: 'MOVE' }).click(); 
    await page.getByRole('button', { name: 'MOVE' }).click(); 
    await page.getByRole('button', { name: 'MOVE' }).click(); 
    await page.getByRole('button', { name: 'MOVE' }).click(); // 5: (4,0)
    await page.getByRole('button', { name: 'RIGHT' }).click(); // 6: S
    await page.getByRole('button', { name: 'MOVE' }).click(); // 7: hits SHOCK at (4,1)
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
    // CW Rotator at (6,1). (0,0)S -> LEFT(E) -> 6xMOVE to (6,0) -> RIGHT(S) -> MOVE to (6,1)ROTATOR -> face W Turn 2
    await page.getByRole('button', { name: 'LEFT' }).click(); // 1: E
    for(let i=0; i<5; i++) await page.getByRole('button', { name: 'MOVE' }).click(); // 2-6: (5,0)
    await page.getByRole('button', { name: 'STAY' }).click(); // 7
    await page.getByRole('button', { name: 'EXECUTE' }).click(); 
    await expect(page.getByText('Tactical Planning: Turn 2')).toBeVisible({ timeout: 15000 });

    await page.getByRole('button', { name: 'MOVE' }).click(); // 1: (6,0)
    await page.getByRole('button', { name: 'RIGHT' }).click(); // 2: face S
    await page.getByRole('button', { name: 'MOVE' }).click(); // 3: (6,1) ROTATOR CW
    for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'STAY' }).click(); // 4-7
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 3')).toBeVisible({ timeout: 15000 });
    
    // Facing WEST (3). T3: MOVE should go to (5,1)
    await page.getByRole('button', { name: 'MOVE' }).click(); // 1: (5,1)
    for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'STAY' }).click(); // 2-7
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 4')).toBeVisible({ timeout: 15000 });
    
    const playerPos = page.locator('[data-testid="pos-guest-player"]');
    await expect(playerPos).toHaveText('[5,1]');
  });

  test('should execute magnet pull correctly', async ({ page }) => {
    // Magnet at (5,5). Path: (0,0)S -> LEFT(E) -> 5xMOVE to (5,0) -> RIGHT(S) -> 4xMOVE to (5,4) -> end turn pulled to (5,5)
    await page.getByRole('button', { name: 'LEFT' }).click(); // 1: E
    for(let i=0; i<5; i++) await page.getByRole('button', { name: 'MOVE' }).click(); // 2-6: (5,0)
    await page.getByRole('button', { name: 'RIGHT' }).click(); // 7: face S
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 2')).toBeVisible({ timeout: 15000 });

    for(let i=0; i<4; i++) await page.getByRole('button', { name: 'MOVE' }).click(); // 1-4: (5,4)
    for(let i=0; i<3; i++) await page.getByRole('button', { name: 'STAY' }).click(); // 5-7
    await page.getByRole('button', { name: 'EXECUTE' }).click(); 
    await expect(page.getByText('Tactical Planning: Turn 3')).toBeVisible({ timeout: 15000 });

    await expect(page.locator('[data-testid="pos-guest-player"]')).toHaveText('[5,5]');
  });

  test('should execute express into standard conveyor chain correctly', async ({ page }) => {
    // EXPRESS (0,4)E -> (2,4). STANDARD (2,4)E -> (3,4). Total displacement: 3 tiles.
    // T1: (0,0)S -> 4xMOVE to (0,4) -> face E -> STAYs
    await page.getByRole('button', { name: 'MOVE' }).click(); // 1
    await page.getByRole('button', { name: 'MOVE' }).click(); // 2
    await page.getByRole('button', { name: 'MOVE' }).click(); // 3
    await page.getByRole('button', { name: 'MOVE' }).click(); // 4: (0,4)
    await page.getByRole('button', { name: 'LEFT' }).click(); // 5: face E
    await page.getByRole('button', { name: 'STAY' }).click(); // 6
    await page.getByRole('button', { name: 'STAY' }).click(); // 7
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 2')).toBeVisible({ timeout: 15000 });

    // Now at (0,4) facing East. MOVE should hit Express chain, slide to (3,4).
    await page.getByRole('button', { name: 'MOVE' }).click(); // 1: hits express
    for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'STAY' }).click(); // 2-7
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    
    await expect(page.getByText('Tactical Planning: Turn 3')).toBeVisible({ timeout: 15000 });
    const playerPos = page.locator('[data-testid="pos-guest-player"]');
    await expect(playerPos).toHaveText('[3,4]');
  });
});