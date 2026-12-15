import type { Handler } from "@netlify/functions";
import { randomUUID } from "crypto";
import * as schema from "../../db/schema";
import { eq } from "drizzle-orm";
import { getDbClient } from "./utils/db";
import { requireAuth, json } from "./utils/requireAuth";
import { getS3Config, putRobitsImage, profileImageUrls } from "./utils/s3";
import { validateImageUpload, MAX_IMAGE_BYTES } from "../../src/profile/imageValidation";
import { isPresetPatternId } from "../../src/profile/patterns";

/**
 * POST profile image changes for the signed-in user:
 *   { kind: "avatar" | "pattern", contentType, dataBase64 }  upload
 *   { kind: "pattern", presetId }                            pick preset
 *   { kind: "avatar" | "pattern", clear: true }              remove
 *
 * Uploads are validated by declared MIME type, size (<= 2 MB), and
 * magic bytes, then written server-side to the private bucket under
 * robits/<userId>/<kind>-<uuid>.<ext>. The DB stores only the key;
 * responses carry short-lived presigned URLs.
 */
export const handler: Handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { message: "Method Not Allowed" });
  const userId = await requireAuth(event);
  if (!userId) return json(401, { message: "Unauthorized." });

  let body: any;
  try {
    body = JSON.parse(event.body || "{}");
  } catch {
    return json(400, { message: "Invalid request body." });
  }
  const kind = body.kind;
  if (kind !== "avatar" && kind !== "pattern") {
    return json(400, { message: "kind must be \"avatar\" or \"pattern\"." });
  }

  try {
    const db = getDbClient();
    const me = (await db.select().from(schema.users)
      .where(eq(schema.users.userId, userId)).limit(1))[0];
    if (!me) return json(404, { message: "User not found." });

    const now = new Date();
    let updates: Partial<typeof schema.users.$inferInsert> = { updatedAt: now };

    if (body.clear === true) {
      updates = kind === "avatar"
        ? { ...updates, avatarKey: null }
        : { ...updates, patternKey: null, patternPreset: null };
    } else if (kind === "pattern" && body.presetId !== undefined) {
      if (!isPresetPatternId(body.presetId)) {
        return json(400, { message: "Unknown pattern." });
      }
      // Picking a preset replaces any uploaded pattern as the active
      // choice (the old object stays in S3 as history).
      updates = { ...updates, patternPreset: body.presetId, patternKey: null };
    } else {
      if (typeof body.dataBase64 !== "string" || body.dataBase64.length === 0) {
        return json(400, { message: "No image data provided." });
      }
      // Reject oversized payloads before decoding them fully.
      if (body.dataBase64.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4 + 1024) {
        return json(413, { message: "Image must be 2 MB or smaller." });
      }
      const bytes = Buffer.from(body.dataBase64, "base64");
      const validation = validateImageUpload({
        declaredType: body.contentType,
        size: bytes.length,
        bytes,
      });
      if (!validation.ok) return json(400, { message: validation.message });

      const config = getS3Config();
      if (!config) {
        return json(503, {
          message: "Image uploads are not configured yet. Please try again later.",
        });
      }
      const key = `robits/${userId}/${kind}-${randomUUID()}.${validation.extension}`;
      await putRobitsImage(config, key, bytes, validation.contentType);
      updates = kind === "avatar"
        ? { ...updates, avatarKey: key }
        : { ...updates, patternKey: key, patternPreset: null };
    }

    await db.update(schema.users).set(updates)
      .where(eq(schema.users.userId, userId));

    const urls = await profileImageUrls({ ...me, ...updates });
    return json(200, { kind, ...urls });
  } catch (error: any) {
    console.error("Upload profile image error:", error);
    return json(500, { message: "Internal Server Error saving profile image." });
  }
};
