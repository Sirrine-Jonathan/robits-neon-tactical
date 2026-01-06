import { test, expect } from '@playwright/test';

test.describe.configure({ mode: 'serial' });

test.describe('Hazard Integrity', () => {
  test.beforeEach(async ({ page }) => {
    test.setTimeout(60000);
    // Clear state before starting any test
    await page.goto('/about');
    await page.evaluate(() => localStorage.clear());
  });

  test('should execute south conveyor chain correctly', async ({ page }) => {
    await page.goto('/arcade?test=true&case=conveyor');
    await expect(page.getByText('Tactical Planning: Turn 1')).toBeVisible({ timeout: 25000 });

    await page.getByRole('button', { name: 'MOVE' }).click(); // 1
    for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'STAY' }).click(); // 2-7
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 2')).toBeVisible({ timeout: 25000 });
    await expect(page.locator('[data-testid="pos-guest-player"]')).toHaveText('[1,4]');
  });

  test('should execute oil slick correctly', async ({ page }) => {
    await page.goto('/arcade?test=true&case=slick');
    await expect(page.getByText('Tactical Planning: Turn 1')).toBeVisible({ timeout: 25000 });

    await page.getByRole('button', { name: 'LEFT' }).click(); // 1: face E
    await page.getByRole('button', { name: 'MOVE' }).click(); // 2: (1,0)
    await page.getByRole('button', { name: 'MOVE' }).click(); // 3: (2,0)
    await page.getByRole('button', { name: 'RIGHT' }).click(); // 4: face S
    await page.getByRole('button', { name: 'MOVE' }).click(); // 5: (2,1)
    await page.getByRole('button', { name: 'MOVE' }).click(); // 6: (2,2) SLICK -> (2,3)
    await page.getByRole('button', { name: 'STAY' }).click(); // 7
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 2')).toBeVisible({ timeout: 25000 });
    await expect(page.locator('[data-testid="pos-guest-player"]')).toHaveText('[2,3]');
  });

  test('should execute warp correctly', async ({ page }) => {
    await page.goto('/arcade?test=true&case=warp');
    await expect(page.getByText('Tactical Planning: Turn 1')).toBeVisible({ timeout: 25000 });

    await page.getByRole('button', { name: 'LEFT' }).click(); // 1: face E
    for(let i=0; i<6; i++) await page.getByRole('button', { name: 'MOVE' }).click(); // 2-7: (6,0)
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 2')).toBeVisible({ timeout: 25000 });

    for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'MOVE' }).click(); // 1-4: (10,0)
    await page.getByRole('button', { name: 'RIGHT' }).click(); // 5: face S
    await page.getByRole('button', { name: 'MOVE' }).click(); // 6: (10,1)
    await page.getByRole('button', { name: 'MOVE' }).click(); // 7: (10,2)
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 3')).toBeVisible({ timeout: 25000 });

    await page.getByRole('button', { name: 'MOVE' }).click(); // 1: Hits WARP (10,3) -> (10,7)
    for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'STAY' }).click(); // 2-7
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 4')).toBeVisible({ timeout: 25000 });
    await expect(page.locator('[data-testid="pos-guest-player"]')).toHaveText('[10,7]');
  });

  test('should execute shock hazard correctly', async ({ page }) => {
    await page.goto('/arcade?test=true&case=shock');
    await expect(page.getByText('Tactical Planning: Turn 1')).toBeVisible({ timeout: 25000 });

    await page.getByRole('button', { name: 'LEFT' }).click(); // 1: face E
    for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'MOVE' }).click(); // 2-5: (4,0)
    await page.getByRole('button', { name: 'RIGHT' }).click(); // 6: face S
    await page.getByRole('button', { name: 'MOVE' }).click(); // 7: (4,1)
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 2')).toBeVisible({ timeout: 25000 });

    await page.getByRole('button', { name: 'MOVE' }).click(); // 1: (4,2)
    await page.getByRole('button', { name: 'MOVE' }).click(); // 2: (4,3)
    await page.getByRole('button', { name: 'MOVE' }).click(); // 3: (4,4) SHOCK
    for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'STAY' }).click(); 
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 3')).toBeVisible({ timeout: 25000 });

    await page.getByRole('button', { name: 'MOVE' }).click(); // 1: SKIPPED
    for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'STAY' }).click();
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 4')).toBeVisible({ timeout: 25000 });
    await expect(page.locator('[data-testid="pos-guest-player"]')).toHaveText('[4,4]');
  });

  test('should execute end-of-turn rotator correctly', async ({ page }) => {
    await page.goto('/arcade?test=true&case=rotator');
    await expect(page.getByText('Tactical Planning: Turn 1')).toBeVisible({ timeout: 25000 });

    await page.getByRole('button', { name: 'LEFT' }).click(); // 1: face E
    for(let i=0; i<6; i++) await page.getByRole('button', { name: 'MOVE' }).click(); // 2-7: (6,0)
    await page.getByRole('button', { name: 'EXECUTE' }).click(); 
    await expect(page.getByText('Tactical Planning: Turn 2')).toBeVisible({ timeout: 25000 });

    await page.getByRole('button', { name: 'RIGHT' }).click(); // 1: face S
    for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'MOVE' }).click(); // 2-6: (6,5) ROTATOR CW
    await page.getByRole('button', { name: 'STAY' }).click(); // 7
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 3')).toBeVisible({ timeout: 25000 });
    
    await page.getByRole('button', { name: 'MOVE' }).click(); // 1: (5,5)
    for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'STAY' }).click(); 
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 4')).toBeVisible({ timeout: 25000 });
    await expect(page.locator('[data-testid="pos-guest-player"]')).toHaveText('[5,5]');
  });

  test('should execute magnet pull correctly', async ({ page }) => {
    await page.goto('/arcade?test=true&case=magnet');
    await expect(page.getByText('Tactical Planning: Turn 1')).toBeVisible({ timeout: 25000 });

    await page.getByRole('button', { name: 'LEFT' }).click(); // 1: E
    for(let i=0; i<5; i++) await page.getByRole('button', { name: 'MOVE' }).click(); // 2-6: (5,0)
    await page.getByRole('button', { name: 'RIGHT' }).click(); // 7: face S
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 2')).toBeVisible({ timeout: 25000 });

    for(let i=0; i<4; i++) await page.getByRole('button', { name: 'MOVE' }).click(); // 1-4: (5,5)
    for(let i=0; i<3; i++) await page.getByRole('button', { name: 'STAY' }).click(); // 5-7
    await page.getByRole('button', { name: 'EXECUTE' }).click(); 
    await expect(page.getByText('Tactical Planning: Turn 3')).toBeVisible({ timeout: 25000 });

    await expect(page.locator('[data-testid="pos-guest-player"]')).toHaveText('[5,6]');
  });

  test('should execute express into standard conveyor chain correctly', async ({ page }) => {
    await page.goto('/arcade?test=true&case=velocity');
    await expect(page.getByText('Tactical Planning: Turn 1')).toBeVisible({ timeout: 25000 });

    await page.getByRole('button', { name: 'LEFT' }).click(); // 1: face E
    for(let i=0; i<6; i++) await page.getByRole('button', { name: 'MOVE' }).click(); // 2-7: (6,0)
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 2')).toBeVisible({ timeout: 25000 });

    await page.getByRole('button', { name: 'RIGHT' }).click(); // 1: face S
    for(let i=0; i<6; i++) await page.getByRole('button', { name: 'MOVE' }).click(); // 2-7: (6,6)
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 3')).toBeVisible({ timeout: 25000 });

    await page.getByRole('button', { name: 'RIGHT' }).click(); // 1: face W
    for(let i=0; i<5; i++) await page.getByRole('button', { name: 'MOVE' }).click(); // 2-6: (1,6)
    await page.getByRole('button', { name: 'LEFT' }).click(); // 7: face S
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 4')).toBeVisible({ timeout: 25000 });

    await page.getByRole('button', { name: 'MOVE' }).click(); // 1: (0,7)
    await page.getByRole('button', { name: 'MOVE' }).click(); // 2: (0,8)
    await page.getByRole('button', { name: 'LEFT' }).click(); // 3: face E
    for(let i=0; i<4; i++) await page.getByRole('button', { name: 'STAY' }).click(); // 4-7
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 5')).toBeVisible({ timeout: 25000 });

    await page.getByRole('button', { name: 'MOVE' }).click(); // 1: Hits chain (0,8) -> (3,8)
    for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'STAY' }).click(); // 2-7
    await page.getByRole('button', { name: 'EXECUTE' }).click();
    await expect(page.getByText('Tactical Planning: Turn 6')).toBeVisible({ timeout: 25000 });
    await expect(page.locator('[data-testid="pos-guest-player"]')).toHaveText('[3,8]');
  });
});