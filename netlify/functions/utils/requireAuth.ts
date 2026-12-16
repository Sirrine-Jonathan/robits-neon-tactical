import { verifyNeonToken } from "./auth";
import { assertTokenScope } from "./apiTokens";

/** Returns userId or null; caller responds 401. */
export async function requireAuth(event: any): Promise<string | null> {
  const authHeader = event.headers.authorization || event.headers.Authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  try {
    const decoded: any = await verifyNeonToken(authHeader.split(" ")[1]);
    const endpoint = String(event.path || "").split("/").filter(Boolean).pop() || "";
    assertTokenScope(decoded, endpoint, event.httpMethod || "GET");
    return decoded.userId;
  } catch {
    return null;
  }
}

export const json = (statusCode: number, body: any, extraHeaders: Record<string, string> = {}) => ({
  statusCode,
  body: JSON.stringify(body),
  headers: { "Content-Type": "application/json", ...extraHeaders },
});
