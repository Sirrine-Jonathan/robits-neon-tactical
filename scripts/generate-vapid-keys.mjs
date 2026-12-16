// Generate a VAPID key pair for Web Push. Run locally:
//   node scripts/generate-vapid-keys.mjs
// Then set these in Netlify env vars (never commit the private key):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:you@example.com)
import { generateKeyPairSync } from "node:crypto";

const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const pub = publicKey.export({ format: "jwk" });
const priv = privateKey.export({ format: "jwk" });
const b64url = (s) => Buffer.from(s, "base64url");
const publicRaw = Buffer.concat([Buffer.from([4]), b64url(pub.x), b64url(pub.y)]);
console.log(`VAPID_PUBLIC_KEY=${publicRaw.toString("base64url")}`);
console.log(`VAPID_PRIVATE_KEY=${priv.d}`);
console.log("VAPID_SUBJECT=mailto:you@example.com  # replace with a contact address");
