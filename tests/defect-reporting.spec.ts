import { test, expect } from "@playwright/test";

test.describe("Defect Reporting Flow", () => {
  let createdUserEmail: string | null = null;
  let createdUserPassword = "Password123!";

  test.afterEach(async ({ page }) => {
    if (createdUserEmail) {
      console.log("Cleaning up test user and reports...");
      
      // Ensure we are logged in to perform cleanup
      await page.goto("/login");
      await page.getByLabel("Email Address").fill(createdUserEmail);
      await page.getByLabel("Password").fill(createdUserPassword);
      await page.getByRole("button", { name: "Log In" }).click();
      
      // Wait for navigation or error. If login fails (maybe user wasn't created), we catch it.
      try {
        await expect(page).toHaveURL(/\/lobby/, { timeout: 5000 });
        
        // Cleanup Reports
        const reportCleanup = await page.evaluate(async () => {
            const token = localStorage.getItem('authToken');
            if (!token) return { ok: false, message: "No token found" };
            
            const response = await fetch('/.netlify/functions/test-delete-defect', {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            return { ok: response.ok, status: response.status };
        });
        // Cleanup is part of the contract: a silent failure here is
        // how E2E reports accumulated in the admin dashboard.
        expect(reportCleanup.ok, `Defect cleanup failed: ${JSON.stringify(reportCleanup)}`).toBe(true);

        // Cleanup User
        const userCleanup = await page.evaluate(async () => {
            const token = localStorage.getItem('authToken');
            if (!token) return { ok: false, message: "No token found" };
            
            const response = await fetch('/.netlify/functions/test-delete-user', {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` }
            });
            return { ok: response.ok, status: response.status };
        });
        expect(userCleanup.ok, `User cleanup failed: ${JSON.stringify(userCleanup)}`).toBe(true);

      } catch (e) {
        // If the account was created, cleanup must succeed; only a
        // never-created account may skip it, and that still fails
        // loudly so leftovers never accumulate unnoticed.
        throw new Error(`E2E cleanup failed for ${createdUserEmail}: ${e}`);
      }
    }
  });

  test("should allow a user to submit a defect report", async ({ page }) => {
    const timestamp = Date.now();
    const username = `bug_reporter_${timestamp}`;
    const email = `bug_${timestamp}@example.com`;
    
    createdUserEmail = email; // Set for cleanup

    // 1. Register
    await test.step("Register new user", async () => {
      await page.goto("/register");
      await page.getByLabel("Username").fill(username);
      await page.getByLabel("Email Address").fill(email);
      await page.getByLabel("Password").fill(createdUserPassword);
      await page.getByRole("button", { name: "Sign Up" }).click();
    });

    // 2. Handle Login/Redirect
    await expect(page).not.toHaveURL(/\/register/);
    if (page.url().includes("/login")) {
      await test.step("Login with new credentials", async () => {
        await page.getByLabel("Email Address").fill(email);
        await page.getByLabel("Password").fill(createdUserPassword);
        await page.getByRole("button", { name: "Log In" }).click();
      });
    }

    await expect(page).toHaveURL(/\/lobby/);

    // 3. Submit Defect Report
    await test.step("Submit Defect Report", async () => {
        await page.getByRole("button", { name: "Report Bug" }).click();
        await expect(page.getByText("Report Defect")).toBeVisible();
        await page.getByPlaceholder("What happened? What did you expect?").fill("E2E Test Bug Report Description");
        await page.getByPlaceholder("1. Go to Arcade mode...").fill("Step 1: Run E2E test\nStep 2: Submit form");
        await page.getByRole("button", { name: "SUBMIT REPORT" }).click();
        await expect(page.getByText("Report submitted successfully")).toBeVisible();
    });
  });
});