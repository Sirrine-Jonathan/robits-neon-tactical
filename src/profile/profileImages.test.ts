import { describe, it, expect } from "vitest";
import {
  sniffImageType,
  validateImageUpload,
  MAX_IMAGE_BYTES,
} from "./imageValidation";
import {
  PRESET_PATTERNS,
  isPresetPatternId,
  presetPatternSvgUrl,
  resolveRobotBackground,
  robotBackgroundStyle,
} from "./patterns";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const WEBP = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
]);
const GIF = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);

describe("sniffImageType (magic bytes, not extension)", () => {
  it("recognizes png, jpeg, and webp", () => {
    expect(sniffImageType(PNG)).toBe("image/png");
    expect(sniffImageType(JPEG)).toBe("image/jpeg");
    expect(sniffImageType(WEBP)).toBe("image/webp");
  });
  it("rejects gif, text, and truncated data", () => {
    expect(sniffImageType(GIF)).toBeNull();
    expect(sniffImageType(new TextEncoder().encode("not an image"))).toBeNull();
    expect(sniffImageType(PNG.slice(0, 4))).toBeNull();
    expect(sniffImageType(new Uint8Array())).toBeNull();
  });
});

describe("validateImageUpload", () => {
  it("accepts a matching type, size, and magic bytes", () => {
    expect(validateImageUpload({ declaredType: "image/png", size: PNG.length, bytes: PNG }))
      .toEqual({ ok: true, contentType: "image/png", extension: "png" });
    expect(validateImageUpload({ declaredType: "image/jpeg", size: JPEG.length, bytes: JPEG }))
      .toMatchObject({ ok: true, extension: "jpg" });
  });
  it("rejects disallowed MIME types even with image bytes", () => {
    const r = validateImageUpload({ declaredType: "image/gif", size: GIF.length, bytes: GIF });
    expect(r.ok).toBe(false);
  });
  it("rejects MIME/magic mismatch (renamed file)", () => {
    const r = validateImageUpload({ declaredType: "image/png", size: JPEG.length, bytes: JPEG });
    expect(r).toMatchObject({ ok: false });
  });
  it("rejects non-images declared as images", () => {
    const text = new TextEncoder().encode("<script>alert(1)</script>");
    expect(validateImageUpload({ declaredType: "image/png", size: text.length, bytes: text }).ok)
      .toBe(false);
  });
  it("rejects empty and over-2MB uploads", () => {
    expect(validateImageUpload({ declaredType: "image/png", size: 0, bytes: PNG }).ok).toBe(false);
    expect(
      validateImageUpload({ declaredType: "image/png", size: MAX_IMAGE_BYTES + 1, bytes: PNG }).ok
    ).toBe(false);
    expect(
      validateImageUpload({ declaredType: "image/png", size: MAX_IMAGE_BYTES, bytes: PNG }).ok
    ).toBe(true);
  });
  it("honors a larger pre-crop source cap when given one", () => {
    const sourceCap = 12 * 1024 * 1024;
    expect(
      validateImageUpload({ declaredType: "image/png", size: 10 * 1024 * 1024, bytes: PNG, maxBytes: sourceCap }).ok
    ).toBe(true);
    expect(
      validateImageUpload({ declaredType: "image/png", size: sourceCap + 1, bytes: PNG, maxBytes: sourceCap }).ok
    ).toBe(false);
  });
});

describe("preset patterns", () => {
  it("ships 21 distinct presets (plus Solid = 22 options, even grid columns) with labels", () => {
    expect(PRESET_PATTERNS).toHaveLength(21);
    expect(new Set(PRESET_PATTERNS.map((p) => p.id)).size).toBe(21);
    for (const p of PRESET_PATTERNS) {
      expect(p.label.length).toBeGreaterThan(0);
      expect(isPresetPatternId(p.id)).toBe(true);
    }
  });
  it("rejects unknown preset ids", () => {
    expect(isPresetPatternId("nope")).toBe(false);
    expect(isPresetPatternId(null)).toBe(false);
    expect(presetPatternSvgUrl("nope")).toBeNull();
  });
  it("generates an SVG data URI per preset", () => {
    for (const p of PRESET_PATTERNS) {
      const url = presetPatternSvgUrl(p.id);
      expect(url).toMatch(/^data:image\/svg\+xml,/);
      expect(decodeURIComponent(url!)).toContain("<svg");
    }
  });
});

describe("resolveRobotBackground fallback chain", () => {
  it("preset beats avatar", () => {
    expect(resolveRobotBackground({ patternPreset: "grid", avatarUrl: "https://x/a" }))
      .toMatchObject({ kind: "preset", presetId: "grid" });
  });
  it("avatar is used when no pattern is chosen", () => {
    expect(resolveRobotBackground({ avatarUrl: "https://x/a" }))
      .toEqual({ kind: "avatar-image", url: "https://x/a" });
  });
  it("solid when nothing is chosen or preset is unknown", () => {
    expect(resolveRobotBackground({})).toEqual({ kind: "solid" });
    expect(resolveRobotBackground(null)).toEqual({ kind: "solid" });
    expect(resolveRobotBackground({ patternPreset: "bogus" })).toEqual({ kind: "solid" });
  });
  it("style is undefined for solid and a background otherwise", () => {
    expect(robotBackgroundStyle({})).toBeUndefined();
    expect(robotBackgroundStyle({ patternPreset: "grid" })?.backgroundImage)
      .toContain("data:image/svg+xml");
    expect(robotBackgroundStyle({ avatarUrl: "https://x/a" })?.backgroundSize).toBe("cover");
    // Whole preset tile scales to the robot, no center-crop to one dot.
    expect(robotBackgroundStyle({ patternPreset: "circuit-dots" })?.backgroundSize).toBe("100% 100%");
    // Scale slider: middle is default, up zooms in, down zooms out.
    expect(robotBackgroundStyle({ patternPreset: "grid", patternScale: 50 })?.backgroundSize).toBe("200% 200%");
    expect(robotBackgroundStyle({ patternPreset: "grid", patternScale: -50 })?.backgroundSize).toBe("50% 50%");
    // Custom colors recolor the preset SVG.
    const custom = robotBackgroundStyle({ patternPreset: "grid", patternBg: "#112233", patternFg: "#aabbcc" });
    expect(decodeURIComponent(custom!.backgroundImage)).toContain("#112233");
    expect(decodeURIComponent(custom!.backgroundImage)).toContain("#aabbcc");
  });
});

import {
  getLocalPresetPattern,
  setLocalPresetPattern,
} from "./presetStorage";

describe("device-local preset storage", () => {
  it("round-trips per username and rejects unknown ids", () => {
    localStorage.clear();
    expect(getLocalPresetPattern("Enirrisky")).toBeNull();
    setLocalPresetPattern("Enirrisky", "hazard-stripes");
    expect(getLocalPresetPattern("enirrisky")).toBe("hazard-stripes");
    expect(getLocalPresetPattern("SomeoneElse")).toBeNull();
    setLocalPresetPattern("Enirrisky", "not-a-preset");
    expect(getLocalPresetPattern("Enirrisky")).toBeNull();
    setLocalPresetPattern("Enirrisky", "grid");
    setLocalPresetPattern("Enirrisky", null);
    expect(getLocalPresetPattern("Enirrisky")).toBeNull();
  });
});

describe("S3 key ownership", () => {
  it("binds image keys to the owning user", async () => {
    const { isRobitsImageKeyForUser } = await import(
      "../../netlify/functions/utils/s3"
    );
    const key = "robits/user-a/avatar-123e4567-e89b-12d3-a456-426614174000.png";
    expect(isRobitsImageKeyForUser(key, "user-a")).toBe(true);
    expect(isRobitsImageKeyForUser(key, "user-b")).toBe(false);
    expect(isRobitsImageKeyForUser("robits/user-a/evil.png", "user-a")).toBe(false);
  });
});

import { SHIP_SHAPES, getShipShape, isShipShapeId } from "./shapes";
import { getLocalRobotShape, setLocalRobotShape } from "./presetStorage";

describe("ship shapes", () => {
  it("offers three distinct north-pointing shapes", () => {
    expect(SHIP_SHAPES).toHaveLength(3);
    expect(new Set(SHIP_SHAPES.map((s) => s.clipPath)).size).toBe(3);
    for (const shape of SHIP_SHAPES) {
      expect(shape.clipPath).toContain("50% 0%");
      expect(isShipShapeId(shape.id)).toBe(true);
    }
    // Bullet (stored as "arrow" for backward compatibility) is a
    // capsule: semicircular nose, straight parallel sides at
    // x=18%/82% (no bell flare), short tail flare, flat back.
    // Bulwark's back is notched so facing reads.
    expect(getShipShape("arrow").label).toBe("Bullet");
    expect(getShipShape("bullet").id).toBe("arrow");
    expect(getShipShape("arrow").clipPath).toContain("82% 32%, 82% 78%");
    expect(getShipShape("arrow").clipPath).toContain("18% 78%, 18% 32%");
    expect(getShipShape("arrow").clipPath).toContain("100% 100%, 0% 100%");
    expect(getShipShape("arrow").clipPath).not.toContain("50% 84%");
    expect(getShipShape("bulwark").clipPath).toContain("50% 84%");
    expect(getShipShape("bogus").id).toBe(SHIP_SHAPES[0].id);
    expect(getShipShape(null).id).toBe(SHIP_SHAPES[0].id);
  });
  it("round-trips device-local shape per username", () => {
    localStorage.clear();
    setLocalRobotShape("Enirrisky", "dart");
    expect(getLocalRobotShape("enirrisky")).toBe("dart");
    expect(getLocalRobotShape("SomeoneElse")).toBeNull();
    setLocalRobotShape("Enirrisky", "not-a-shape");
    expect(getLocalRobotShape("Enirrisky")).toBeNull();
  });
});
