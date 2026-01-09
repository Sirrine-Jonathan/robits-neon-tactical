"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.verifyNeonToken = void 0;
const jose_1 = require("jose");
const jwksUrlStr = process.env.NEON_AUTH_JWKS_URL;
if (!jwksUrlStr) {
    console.error("NEON_AUTH_JWKS_URL environment variable is not set!");
}
// Initialize JWKS function only if URL is present to avoid runtime errors on module load if config is missing
let JWKS = null;
try {
    if (jwksUrlStr) {
        JWKS = (0, jose_1.createRemoteJWKSet)(new URL(jwksUrlStr));
    }
}
catch (e) {
    console.error("Invalid NEON_AUTH_JWKS_URL:", e);
}
/**
 * Verifies the Neon Auth JWT token using 'jose'.
 * Supports EdDSA (Ed25519) keys used by Neon/BetterAuth.
 * @param token The Bearer token string.
 * @returns Promise resolving to the decoded token payload if valid.
 */
const verifyNeonToken = async (token) => {
    if (!JWKS) {
        throw new Error("Server configuration error: JWKS URL is missing or invalid.");
    }
    try {
        const { payload } = await (0, jose_1.jwtVerify)(token, JWKS, {
            clockTolerance: 3600 // Allow 1 hour of clock skew
        });
        return { ...payload, userId: payload.sub };
    }
    catch (err) {
        console.error("Token verification failed (jose):", err);
        throw err;
    }
};
exports.verifyNeonToken = verifyNeonToken;
