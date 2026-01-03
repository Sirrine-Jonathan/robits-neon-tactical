// netlify/functions/verify-email.ts
import type { Handler, HandlerContext, HandlerEvent } from "@netlify/functions";
import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "../../db/schema.js"; // Adjust import path if schema.js is elsewhere
import { eq, and, sql as sqlDrizzle } from "drizzle-orm"; // Import sql for timestamp comparison
import { sendPasswordResetEmail } from "./emailService.js"; // Assuming this might be useful for later, but not for verification

// --- Database Connection ---
if (!process.env.NETLIFY_DATABASE_URL) {
  throw new Error("NETLIFY_DATABASE_URL environment variable is not set.");
}
const sql = neon(process.env.NETLIFY_DATABASE_URL);
const db = drizzle(sql);

// --- Configuration ---
const VERIFICATION_TOKEN_EXPIRY_HOURS = 24; // Should match the expiry set during registration

// --- Redirect URLs ---
const SUCCESS_REDIRECT_URL = process.env.NEXT_PUBLIC_APP_URL
  ? `${process.env.NEXT_PUBLIC_APP_URL}/login?verified=true`
  : "/login?verified=true"; // Fallback for local dev

const FAILURE_REDIRECT_URL = process.env.NEXT_PUBLIC_APP_URL
  ? `${process.env.NEXT_PUBLIC_APP_URL}/login?verification_failed=true`
  : "/login?verification_failed=true"; // Fallback for local dev

export const handler: Handler = async (event: HandlerEvent) => {
  // Only allow GET requests for verification
  if (event.httpMethod !== "GET") {
    return {
      statusCode: 405,
      body: JSON.stringify({ message: "Method Not Allowed" }),
      headers: { "Content-Type": "application/json" },
    };
  }

  // Extract token from query parameters
  const token = event.queryStringParameters?.token;

  if (!token) {
    // Redirect to failure page if no token is provided
    return {
      statusCode: 302, // Found (Redirect)
      headers: {
        Location: FAILURE_REDIRECT_URL,
        "Content-Type": "application/json", // Although redirecting, setting content type
      } as { [header: string]: string | number | boolean },
    };
  }

  try {
    // Find user by verification token and ensure it's not expired
    const now = new Date();
    const userResult = await db
      .select()
      .from(schema.users)
      .where(
        and(
          eq(schema.users.verificationToken, token),
          sqlDrizzle`verification_token_expires_at > ${now}` // Ensure token is not expired
        )
      )
      .limit(1);

    const user = userResult[0];

    if (!user) {
      // Token not found or expired
      return {
        statusCode: 302,
        headers: {
          Location: FAILURE_REDIRECT_URL,
          "Content-Type": "application/json",
        } as { [header: string]: string | number | boolean },
      };
    }

    // Update user to mark email as verified and clear tokens
    await db
      .update(schema.users)
      .set({
        emailVerified: true,
        verificationToken: null,
        verificationTokenExpiresAt: null,
      })
      .where(eq(schema.users.userId, user.userId)); // Use userId for safety

    // Redirect to a success page (e.g., login with a success message)
    return {
      statusCode: 302,
      headers: {
        Location: SUCCESS_REDIRECT_URL,
        "Content-Type": "application/json",
      } as { [header: string]: string | number | boolean },
    };
  } catch (error: any) {
    console.error("Email verification error:", error);
    // Redirect to failure page on any error
    return {
      statusCode: 302,
      headers: {
        Location: FAILURE_REDIRECT_URL,
        "Content-Type": "application/json",
      } as { [header: string]: string | number | boolean },
    };
  }
};
