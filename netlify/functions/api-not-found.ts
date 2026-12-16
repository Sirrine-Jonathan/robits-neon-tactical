import type { Handler } from "@netlify/functions";

/** Unknown /api/* paths get a JSON 404, not the SPA shell. */
export const handler: Handler = async () => ({
  statusCode: 404,
  body: JSON.stringify({ message: "API endpoint not found." }),
  headers: { "Content-Type": "application/json" },
});
