"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.verifyNeonToken = void 0;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const jwks_rsa_1 = __importDefault(require("jwks-rsa"));
const client = (0, jwks_rsa_1.default)({
    jwksUri: process.env.NEON_AUTH_JWKS_URL || "",
});
function getKey(header, callback) {
    client.getSigningKey(header.kid, function (err, key) {
        if (err) {
            callback(err, null);
            return;
        }
        const signingKey = key?.getPublicKey();
        callback(null, signingKey);
    });
}
/**
 * Verifies the Neon Auth JWT token.
 * @param token The Bearer token string.
 * @returns Promise resolving to the decoded token payload if valid.
 */
const verifyNeonToken = (token) => {
    return new Promise((resolve, reject) => {
        jsonwebtoken_1.default.verify(token, getKey, {}, (err, decoded) => {
            if (err) {
                return reject(err);
            }
            // Map sub to userId for compatibility/clarity
            resolve({ ...decoded, userId: decoded.sub });
        });
    });
};
exports.verifyNeonToken = verifyNeonToken;
