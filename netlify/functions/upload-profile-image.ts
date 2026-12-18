import type { Handler } from "@netlify/functions";
import { randomUUID } from "crypto";
import * as schema from "../../db/schema";
import { eq } from "drizzle-orm";
import { getDbClient } from "./utils/db";
import { lockedResponseIfLocked } from "./utils/entitlement";
import { requireAuth, json } from "./utils/requireAuth";
import { getS3Config, putRobitsImage, profileImageUrls } from "./utils/s3";
import { validateImageUpload, MAX_IMAGE_BYTES } from "../../src/profile/imageValidation";
import { clampPatternScale, isPresetPatternId, validPatternColor } from "../../src/profile/patterns";
import { isShipShapeId } from "../../src/profile/shapes";
import {
  fetchProfileImageColumns,
  fetchRobotShapes,
  updateProfileImageColumns,
  updateRobotShape,
  fetchPatternStyles,
  updatePatternStyle,
  type ProfileImageColumns,
} from "./utils/profileImagesDb";

/**
 * POST profile image changes for the signed-in user:
 *   { kind: "avatar", contentType, dataBase64 }              upload
 *   { kind: "pattern", presetId }                            pick preset
 *   { kind: "patternStyle", patternScale, patternBg, patternFg }
 *   { kind: "avatar" | "pattern", clear: true }              remove
 * Upload-your-own-pattern was removed Dec 16; pattern uploads 400.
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
  if (kind !== "avatar" && kind !== "pattern" && kind !== "shape" && kind !== "patternStyle") {
    return json(400, { message: "kind must be \"avatar\", \"pattern\", \"shape\", or \"patternStyle\"." });
  }
  if (kind === "pattern" && typeof body.dataBase64 === "string") {
    return json(400, { message: "Uploading your own pattern is no longer supported. Choose a preset pattern." });
  }

  try {
    const db = getDbClient();
    const locked = await lockedResponseIfLocked(db, userId);
    if (locked) return locked;
    const me = (await db.select().from(schema.users)
      .where(eq(schema.users.userId, userId)).limit(1))[0];
    if (!me) return json(404, { message: "User not found." });

    const currentCols = await fetchProfileImageColumns(db, [userId]);
    const current: ProfileImageColumns = currentCols.byUser.get(userId) ?? {
      avatarKey: null, patternKey: null, patternPreset: null,
    };
    let updates: Partial<ProfileImageColumns> = {};
    let robotShape = (await fetchRobotShapes(db, [userId])).get(userId) ?? null;
    let shapeStored = true;
    if (kind === "shape") {
      if (!isShipShapeId(body.shapeId)) return json(400, { message: "Unknown ship shape." });
      robotShape = body.shapeId;
      shapeStored = await updateRobotShape(db, userId, robotShape);
      const urls = await profileImageUrls(current);
      return json(200, { kind, ...urls, robotShape, stored: shapeStored ? "database" : "device" });
    }

    if (kind === "patternStyle") {
      const style = {
        patternScale: clampPatternScale(body.patternScale),
        patternBg: validPatternColor(body.patternBg) ? body.patternBg : null,
        patternFg: validPatternColor(body.patternFg) ? body.patternFg : null,
      };
      const storedStyle = await updatePatternStyle(db, userId, style);
      const urls = await profileImageUrls(current);
      return json(200, { kind, ...urls, robotShape, ...style, stored: storedStyle ? "database" : "device" });
    }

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

      if (!currentCols.available) {
        return json(503, {
          message: "Image uploads are not enabled yet. Preset patterns still work and are saved on this device.",
        });
      }
      const config = getS3Config();
      if (!config) {
        return json(503, {
          message: "Image uploads are not configured yet. Please try again later.",
        });
      }
      const key = `robits/${userId}/${kind}-${randomUUID()}.${validation.extension}`;
      await putRobitsImage(config, userId, key, bytes, validation.contentType);
      updates = kind === "avatar"
        ? { ...updates, avatarKey: key }
        : { ...updates, patternKey: key, patternPreset: null };
    }

    const stored = await updateProfileImageColumns(db, userId, updates);
    const merged = { ...current, ...updates };
    const urls = await profileImageUrls(merged);
    // Pre-migration, preset/clear choices succeed as device-local:
    // the client keeps them in localStorage and re-syncs later.
    const style = (await fetchPatternStyles(db, [userId])).get(userId) ?? { patternScale: null, patternBg: null, patternFg: null };
    return json(200, { kind, ...urls, robotShape, ...style, stored: stored ? "database" : "device" });
  } catch (error: any) {
    console.error("Upload profile image error:", error);
    return json(500, { message: "Internal Server Error saving profile image." });
  }
};
