/**
 * Environment-badged PWA icons, generated at build time from the
 * production maskable icon (vite.config.ts emits them into dist and
 * serves them in dev). Generating instead of committing PNGs keeps
 * the badge in sync with the production artwork and keeps the
 * repository diff text-only.
 *
 * Run directly (`node scripts/pwa-icons.mjs`) to write the icons
 * into public/ for visual inspection; those files are gitignored.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

export const PWA_ICON_VARIANTS = {
  dev: { label: "DEV", fill: "#fbbf24", textColor: "#111827", fontScale: 0.105 },
  preview: { label: "PREVIEW", fill: "#e879f9", textColor: "#2e1065", fontScale: 0.07 },
  local: { label: "LOCAL", fill: "#4ade80", textColor: "#052e16", fontScale: 0.088 },
};

/** Every generated icon: output path (site-root relative) and size. */
export const GENERATED_PWA_ICONS = Object.keys(PWA_ICON_VARIANTS).flatMap(
  (environment) => [
    { environment, size: 192, path: `/manifest-icon-192-${environment}.png` },
    { environment, size: 512, path: `/manifest-icon-512-${environment}.png` },
    { environment, size: 180, path: `/apple-icon-180-${environment}.png` },
    { environment, size: 196, path: `/favicon-196-${environment}.png` },
  ]
);

function badgeSvg(size, { label, fill, textColor, fontScale }) {
  // Centered pill inside the maskable safe zone so the label
  // survives circular/squircle icon masks.
  const left = Math.round(size * 0.235);
  const right = Math.round(size * 0.765);
  const top = Math.round(size * 0.665);
  const bottom = Math.round(size * 0.815);
  const radius = Math.round(size * 0.055);
  const outline = Math.max(2, Math.round(size * 0.012));
  const fontSize = Math.round(size * fontScale);
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect x="${left - outline}" y="${top - outline}" width="${right - left + outline * 2}" height="${bottom - top + outline * 2}" rx="${radius + outline}" fill="#020617"/>
  <rect x="${left}" y="${top}" width="${right - left}" height="${bottom - top}" rx="${radius}" fill="${fill}" stroke="#ffffff" stroke-width="${outline}"/>
  <text x="${size / 2}" y="${(top + bottom) / 2}" font-family="DejaVu Sans, Arial, sans-serif" font-size="${fontSize}" font-weight="800" fill="${textColor}" text-anchor="middle" dominant-baseline="central">${label}</text>
</svg>`);
}

/** Render one badged icon as a PNG buffer. */
export async function generatePwaIcon({ environment, size, sourcePath }) {
  const variant = PWA_ICON_VARIANTS[environment];
  if (!variant) throw new Error(`Unknown PWA icon environment: ${environment}`);
  return sharp(sourcePath)
    .resize(size, size)
    .composite([{ input: badgeSvg(size, variant) }])
    .png()
    .toBuffer();
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const sourcePath = path.join(root, "public", "manifest-icon-512.maskable.png");
  await mkdir(path.join(root, "public"), { recursive: true });
  for (const icon of GENERATED_PWA_ICONS) {
    const buffer = await generatePwaIcon({ ...icon, sourcePath });
    const target = path.join(root, "public", icon.path.replace(/^\//, ""));
    await writeFile(target, buffer);
    console.log(path.relative(root, target));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
