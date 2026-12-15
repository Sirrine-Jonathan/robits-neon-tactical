import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/**
 * S3 access for profile images. The bucket is shared with another
 * app and is NOT public: Robits only ever writes under its own
 * `robits/<userId>/` prefix and only ever hands out short-lived
 * presigned GET URLs.
 *
 * Env vars are ROBITS_S3_* because Netlify reserves AWS_* names
 * (setting AWS_SECRET_ACCESS_KEY is rejected with a 422). Values
 * live only in Netlify env config; never log or commit them.
 */
export interface S3Config {
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  region: string;
}

export function getS3Config(env: NodeJS.ProcessEnv = process.env): S3Config | null {
  const accessKeyId = env.ROBITS_S3_ACCESS_KEY;
  const secretAccessKey = env.ROBITS_S3_SECRET_ACCESS_KEY;
  const bucket = env.ROBITS_S3_BUCKET;
  const region = env.ROBITS_S3_REGION;
  if (!accessKeyId || !secretAccessKey || !bucket || !region) return null;
  return { accessKeyId, secretAccessKey, bucket, region };
}

let cached: { config: S3Config; client: S3Client } | null = null;

function clientFor(config: S3Config): S3Client {
  if (!cached || cached.config !== config) {
    cached = {
      config,
      client: new S3Client({
        region: config.region,
        credentials: {
          accessKeyId: config.accessKeyId,
          secretAccessKey: config.secretAccessKey,
        },
      }),
    };
  }
  return cached.client;
}

/** Only keys Robits itself minted may be presigned or written. */
export const isRobitsImageKey = (key: unknown): key is string =>
  typeof key === "string" &&
  /^robits\/[^/]+\/(avatar|pattern)-[0-9a-f-]{36}\.(png|jpg|webp)$/.test(key);

/** Key format is valid AND belongs to this user. */
export const isRobitsImageKeyForUser = (key: unknown, userId: string): key is string =>
  isRobitsImageKey(key) && key.split("/")[1] === userId;

export async function putRobitsImage(
  config: S3Config,
  userId: string,
  key: string,
  body: Uint8Array,
  contentType: string
): Promise<void> {
  if (!isRobitsImageKeyForUser(key, userId)) {
    throw new Error("Refusing to write outside the caller's robits/ folder");
  }
  await clientFor(config).send(
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: "private, max-age=3600",
    })
  );
}

export const PRESIGNED_URL_TTL_SECONDS = 3600;

/** Presigned GET URL for a stored key, or null when unconfigured/invalid. */
export async function presignRobitsImage(
  key: string | null | undefined,
  config: S3Config | null = getS3Config()
): Promise<string | null> {
  if (!key || !config || !isRobitsImageKey(key)) return null;
  try {
    return await getSignedUrl(
      clientFor(config),
      new GetObjectCommand({ Bucket: config.bucket, Key: key }),
      { expiresIn: PRESIGNED_URL_TTL_SECONDS }
    );
  } catch (error) {
    console.error("Failed to presign profile image URL:", error);
    return null;
  }
}

export interface ProfileImageFields {
  avatarKey?: string | null;
  patternKey?: string | null;
  patternPreset?: string | null;
}

/** Public-facing image fields for a user row (never the raw keys). */
export async function profileImageUrls(user?: ProfileImageFields | null) {
  // Callers pass byUser.get(id), which is undefined pre-migration
  // (empty map) or for users with no image row yet.
  const fields = user ?? {};
  const config = getS3Config();
  const [avatarUrl, patternUrl] = await Promise.all([
    presignRobitsImage(fields.avatarKey, config),
    presignRobitsImage(fields.patternKey, config),
  ]);
  return { avatarUrl, patternUrl, patternPreset: fields.patternPreset ?? null };
}
