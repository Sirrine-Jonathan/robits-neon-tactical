import { jwtVerify, createRemoteJWKSet } from 'jose';

const jwksUrlStr = process.env.NEON_AUTH_JWKS_URL;

if (!jwksUrlStr) {
  console.error("NEON_AUTH_JWKS_URL environment variable is not set!");
}

// Initialize JWKS function only if URL is present to avoid runtime errors on module load if config is missing
let JWKS: ReturnType<typeof createRemoteJWKSet> | null = null;
try {
    if (jwksUrlStr) {
        JWKS = createRemoteJWKSet(new URL(jwksUrlStr));
    }
} catch (e) {
    console.error("Invalid NEON_AUTH_JWKS_URL:", e);
}

export interface VerifiedUser {
  sub: string; // The Neon User ID
  email: string;
  name?: string;
  [key: string]: any;
}

/**
 * Verifies the Neon Auth JWT token using 'jose'.
 * Supports EdDSA (Ed25519) keys used by Neon/BetterAuth.
 * @param token The Bearer token string.
 * @returns Promise resolving to the decoded token payload if valid.
 */
export const verifyNeonToken = async (token: string): Promise<VerifiedUser> => {
  if (!JWKS) {
      throw new Error("Server configuration error: JWKS URL is missing or invalid.");
  }

  try {
      const { payload } = await jwtVerify(token, JWKS, {
          clockTolerance: 3600 // Allow 1 hour of clock skew
      });
      return { ...payload, userId: payload.sub } as unknown as VerifiedUser;
  } catch (err) {
      console.error("Token verification failed (jose):", err);
      throw err;
  }
};