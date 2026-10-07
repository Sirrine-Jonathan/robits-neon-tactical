import { test, expect } from "@playwright/test";

test.describe("Authentication Flow", () => {
  
  test("should allow a user to register, login, and logout", async ({ page }) => {
    const timestamp = Date.now();
    const username = `auth_user_${timestamp}`;
    const email = `auth_${timestamp}@example.com`;
    const password = "Password123!";

    await test.step("Register new user", async () => {
      await page.goto("/register");
      await page.getByLabel("Username").fill(username);
      await page.getByLabel("Email Address").fill(email);
      await page.getByLabel("Password").fill(password);
      await page.getByRole("button", { name: "Sign Up" }).click();
    });

    // Check where we landed. It might be /lobby (auto-login) or /login (verification required)
    // We'll wait for URL to change from /register
    await expect(page).not.toHaveURL(/\/register/);

    const url = page.url();
    if (url.includes("/login")) {
      console.log("Redirected to login page after registration (verification might be required or auto-login disabled).");
      await test.step("Login with new credentials", async () => {
        await page.getByLabel("Email Address").fill(email);
        await page.getByLabel("Password").fill(password);
        await page.getByRole("button", { name: "Log In" }).click();
      });
    } else {
        console.log("Auto-logged in after registration.");
    }

    await test.step("Verify authenticated state", async () => {
      await expect(page).toHaveURL(/\/lobby/);
      // Verify username is displayed (assuming Nav bar shows it or Lobby shows it)
      // We can look for the username in the page content
      await expect(page.getByText(username, { exact: false }).first()).toBeVisible();
    });

    await test.step("Logout", async () => {
      // Find logout button using the aria-label we added
      await page.getByRole("button", { name: "Logout" }).click();

      // Verify we are redirected to login
      await expect(page).toHaveURL(/\/login/);
    });

    await test.step("Cleanup Test User", async () => {
        // Log back in to get a fresh token for deletion
        await page.getByLabel("Email Address").fill(email);
        await page.getByLabel("Password").fill(password);
        await page.getByRole("button", { name: "Log In" }).click();
        await expect(page).toHaveURL(/\/lobby/);

        // Execute delete request from the browser context where the token is stored/available
        const deleteResponse = await page.evaluate(async () => {
            const token = localStorage.getItem('authToken');
            if (!token) return { ok: false, message: "No token found" };
            
            const response = await fetch('/.netlify/functions/test-delete-user', {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });
            return { ok: response.ok, status: response.status, message: await response.text() };
        });

        if (!deleteResponse.ok) {
            console.error("Failed to delete test user:", deleteResponse);
        } else {
            console.log("Test user deleted successfully.");
        }
    });
  });

  test("should reject login with invalid credentials", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email Address").fill("invalid@example.com");
    await page.getByLabel("Password").fill("wrongpassword");
    await page.getByRole("button", { name: "Log In" }).click();

    // Expect an error message.
    // Based on RegisterForm, error is in a <p> with text-red-500.
    // LoginForm likely similar.
    await expect(page.locator(".text-red-500")).toBeVisible();
    await expect(page.locator(".text-red-500")).toContainText(/failed|invalid|error/i);
    
    // Should still be on login page
    await expect(page).toHaveURL(/\/login/);
  });

  test("should redirect unauthenticated users from protected routes", async ({ page }) => {
    await page.goto("/lobby");
    await expect(page).toHaveURL(/\/login/);
  });
});
