"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.verifyNeonToken = void 0;
const jose_1 = require("jose");
const apiTokens_1 = require("./apiTokens");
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
    // Personal API tokens (headless bots) verify against hashed rows;
    // everything else is a Neon Auth JWT from a browser session.
    if ((0, apiTokens_1.isApiToken)(token)) {
        const verified = await (0, apiTokens_1.verifyApiToken)(token);
        return {
            sub: verified.userId,
            userId: verified.userId,
            email: "",
            authKind: "api-token",
            scopes: verified.scopes,
            tokenId: verified.tokenId,
        };
    }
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
