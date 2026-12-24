import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  __resetPwaInstallStoreForTests,
  detectPwaPlatform,
  getPwaDisplayMode,
  getPwaInstallSnapshot,
  hasInstalledWebApp,
  initPwaInstallCapture,
  isRunningAsPwa,
  promptPwaInstall,
  refreshInstalledDetection,
  type BeforeInstallPromptEvent,
} from "./pwa";
// @ts-ignore - plain Node module shared with the Vite build.
import { GENERATED_PWA_ICONS, generatePwaIcon } from "../scripts/pwa-icons.mjs";
import {
  PWA_IDENTITIES,
  pwaIdentityForBuild,
  pwaIdentityForHost,
} from "./pwaIdentity";

describe("PWA identity by host", () => {
  it("keeps production plain and badges every other environment", () => {
    expect(pwaIdentityForHost("robits.fun")).toMatchObject({
      environment: "production",
      appName: "Robits",
      badgeLabel: null,
      manifestHref: "/manifest.json",
    });
    expect(pwaIdentityForHost("www.robits.fun").environment).toBe("production");
    expect(pwaIdentityForHost("dev--robits.netlify.app")).toMatchObject({
      environment: "dev",
      appName: "Robits Dev",
      badgeLabel: "DEV",
      manifestHref: "/manifest-dev.json",
      icon192: "/manifest-icon-192-dev.png",
    });
    expect(pwaIdentityForHost("deploy-preview-9--robits.netlify.app")).toMatchObject({
      environment: "preview",
      appName: "Robits Preview",
      badgeLabel: "PREVIEW",
    });
    expect(pwaIdentityForHost("localhost")).toMatchObject({
      environment: "local",
      appName: "Robits Local",
      badgeLabel: "LOCAL",
    });
    // Unknown hosts must never present as production.
    expect(pwaIdentityForHost("staging.example.com").environment).toBe("preview");
    expect(pwaIdentityForHost(null).environment).toBe("preview");
  });
});

describe("PWA identity by build context", () => {
  it("only a production context ships the production identity", () => {
    expect(pwaIdentityForBuild({ context: "production", branch: "main" }).environment).toBe("production");
    expect(pwaIdentityForBuild({ context: "branch-deploy", branch: "dev" }).environment).toBe("dev");
    expect(pwaIdentityForBuild({ context: "deploy-preview", branch: "feature/x" }).environment).toBe("preview");
    expect(pwaIdentityForBuild({ context: "branch-deploy", branch: "feature/x" }).environment).toBe("preview");
    expect(pwaIdentityForBuild({ context: "dev" }).environment).toBe("local");
    expect(pwaIdentityForBuild({}).environment).toBe("local");
    expect(pwaIdentityForBuild({ context: "production", override: "dev" }).environment).toBe("dev");
    expect(pwaIdentityForBuild({ context: "production", override: "bogus" }).environment).toBe("production");
  });
});

describe("environment manifests and icons", () => {
  const pngSize = (path: string) => {
    const bytes = readFileSync(join(process.cwd(), "public", path.replace(/^\//, "")));
    // PNG IHDR width/height are big-endian uint32 at offsets 16/20.
    return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  };

  it.each(Object.values(PWA_IDENTITIES))(
    "$environment manifest matches its identity and real icon sizes",
    (identity) => {
      const manifest = JSON.parse(
        readFileSync(join(process.cwd(), "public", identity.manifestHref.replace(/^\//, "")), "utf8")
      );
      expect(manifest.short_name).toBe(identity.shortName);
      expect(manifest.name).toContain(identity.appName);
      expect(manifest.start_url).toBe(identity.startUrl);
      expect(manifest.scope).toBe("/");
      expect(manifest.display).toBe("fullscreen");
      expect(manifest.display_override).toEqual([
        "fullscreen",
        "standalone",
        "minimal-ui",
      ]);
      expect(manifest.background_color).toBe(identity.backgroundColor);
      expect(manifest.theme_color).toBe(identity.themeColor);
      expect(manifest.prefer_related_applications).toBe(false);
      // Self-referencing webapp entry powers getInstalledRelatedApps.
      expect(manifest.related_applications).toContainEqual(
        expect.objectContaining({ platform: "webapp", url: identity.manifestHref })
      );
      const iconSrcs = manifest.icons.map((icon: any) => icon.src);
      expect(iconSrcs).toContain(identity.icon192);
      expect(iconSrcs).toContain(identity.icon512);
      expect(manifest.icons.map((icon: any) => icon.purpose)).toEqual(
        expect.arrayContaining(["any", "maskable"])
      );
      if (identity.environment === "production") {
        expect(pngSize(identity.icon192)).toEqual([192, 192]);
        expect(pngSize(identity.icon512)).toEqual([512, 512]);
        expect(pngSize(identity.appleTouchIcon)).toEqual([180, 180]);
        expect(pngSize(identity.favicon)).toEqual([196, 196]);
      } else {
        // Badged icons are generated at build time, not committed.
        for (const [iconPath, size] of [
          [identity.icon192, 192],
          [identity.icon512, 512],
          [identity.appleTouchIcon, 180],
          [identity.favicon, 196],
        ] as const) {
          expect(GENERATED_PWA_ICONS).toContainEqual({
            environment: identity.environment,
            size,
            path: iconPath,
          });
        }
      }
      if (identity.badgeLabel) {
        expect(manifest.description).toMatch(/not the production game/i);
        expect(identity.icon192).toContain(identity.environment);
      }
    }
  );

  it("generates badged PNG icons at the declared sizes", async () => {
    for (const environment of ["dev", "preview", "local"] as const) {
      const buffer: Buffer = await generatePwaIcon({
        environment,
        size: 192,
        sourcePath: join(process.cwd(), "public", "manifest-icon-512.maskable.png"),
      });
      expect(buffer.subarray(1, 4).toString()).toBe("PNG");
      expect(buffer.readUInt32BE(16)).toBe(192);
      expect(buffer.readUInt32BE(20)).toBe(192);
      expect(buffer.length).toBeGreaterThan(10_000);
    }
  });

  it("production manifest id preserves the existing installed identity", () => {
    const manifest = JSON.parse(
      readFileSync(join(process.cwd(), "public", "manifest.json"), "utf8")
    );
    expect(manifest.id).toBe("/");
    expect(manifest.related_applications).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "https://robits.fun/" }),
        expect.objectContaining({ id: "https://www.robits.fun/" }),
      ])
    );
  });
});

describe("fullscreen viewport and safe areas", () => {
  it("index.html opts into the notch area and CSS insets content", () => {
    const html = readFileSync(join(process.cwd(), "index.html"), "utf8");
    expect(html).toContain("viewport-fit=cover");
    expect(html).toContain('name="theme-color"');
    expect(html).toContain('apple-mobile-web-app-status-bar-style" content="black-translucent"');
    const css = readFileSync(join(process.cwd(), "src", "index.css"), "utf8");
    for (const side of ["top", "right", "bottom", "left"]) {
      expect(css).toContain(`env(safe-area-inset-${side}`);
    }
    expect(css).toContain(".app-safe-area");
    const app = readFileSync(join(process.cwd(), "src", "App.tsx"), "utf8");
    expect(app).toContain("app-safe-area");
  });
});

describe("platform and display-mode detection", () => {
  it("detects iOS including iPadOS desktop UA", () => {
    expect(detectPwaPlatform({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)" })).toBe("ios");
    expect(
      detectPwaPlatform({
        userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
        platform: "MacIntel",
        maxTouchPoints: 5,
      })
    ).toBe("ios");
    expect(
      detectPwaPlatform({
        userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
        platform: "MacIntel",
        maxTouchPoints: 0,
      })
    ).toBe("desktop");
    expect(detectPwaPlatform({ userAgent: "Mozilla/5.0 (Linux; Android 14)" })).toBe("android");
    expect(detectPwaPlatform({ userAgent: "Mozilla/5.0 (Windows NT 10.0)" })).toBe("desktop");
    expect(detectPwaPlatform({})).toBe("other");
  });

  it("treats installed display modes and iOS standalone as running as PWA", () => {
    const win = (mode: string, standalone?: boolean) =>
      ({
        navigator: { standalone },
        matchMedia: (query: string) => ({
          matches: query === `(display-mode: ${mode})`,
        }),
      }) as any;
    for (const mode of ["standalone", "minimal-ui", "fullscreen", "window-controls-overlay"]) {
      expect(getPwaDisplayMode(win(mode))).toBe(mode);
      expect(isRunningAsPwa(win(mode))).toBe(true);
    }
    expect(getPwaDisplayMode(win("browser"))).toBe("browser");
    expect(isRunningAsPwa(win("browser"))).toBe(false);
    // iOS home-screen apps can still report display-mode: browser.
    expect(getPwaDisplayMode(win("browser", true))).toBe("standalone");
    expect(isRunningAsPwa(win("browser", true))).toBe(true);
  });

  it("only counts webapp related apps as the installed PWA", () => {
    expect(hasInstalledWebApp([{ platform: "webapp", url: "/manifest.json" }])).toBe(true);
    expect(hasInstalledWebApp([{ platform: "play", id: "fun.robits" }])).toBe(false);
    expect(hasInstalledWebApp([])).toBe(false);
    expect(hasInstalledWebApp(undefined)).toBe(false);
  });
});

class FakeWindow extends EventTarget {
  navigator: any;
  localStorage = { removeItem: vi.fn() };
  __robitsPwaInstallEvents?: { prompt: BeforeInstallPromptEvent | null; installed: boolean };
  private modes: Set<string>;

  constructor({
    modes = ["browser"],
    navigator = {},
  }: { modes?: string[]; navigator?: any } = {}) {
    super();
    this.modes = new Set(modes);
    this.navigator = { userAgent: "Mozilla/5.0 (Windows NT 10.0)", ...navigator };
  }

  matchMedia = (query: string) => ({
    matches: [...this.modes].some((mode) => query === `(display-mode: ${mode})`),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
}

function fakePromptEvent(outcome: "accepted" | "dismissed") {
  const event = new Event("beforeinstallprompt", { cancelable: true }) as BeforeInstallPromptEvent;
  Object.assign(event, {
    platforms: ["web"],
    prompt: vi.fn(async () => {}),
    userChoice: Promise.resolve({ outcome, platform: "web" }),
  });
  return event;
}

describe("install store", () => {
  beforeEach(() => {
    __resetPwaInstallStoreForTests();
  });

  it("captures beforeinstallprompt, clears the old snooze, and prompts once", async () => {
    const win = new FakeWindow();
    initPwaInstallCapture(win as any);
    expect(win.localStorage.removeItem).toHaveBeenCalledWith("pwa_install_dismissed_until");
    expect(getPwaInstallSnapshot()).toMatchObject({
      displayMode: "browser",
      runningAsPwa: false,
      promptAvailable: false,
      detection: "unsupported",
    });

    const event = fakePromptEvent("dismissed");
    win.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(getPwaInstallSnapshot()).toMatchObject({
      promptAvailable: true,
      detection: "not-installed",
    });

    await expect(promptPwaInstall()).resolves.toBe("dismissed");
    expect((event as any).prompt).toHaveBeenCalledOnce();
    expect(getPwaInstallSnapshot()).toMatchObject({
      promptAvailable: false,
      installedDetected: false,
      lastPromptOutcome: "dismissed",
    });
    // The captured event is single-use.
    await expect(promptPwaInstall()).resolves.toBe("unavailable");
  });

  it("adopts an early-captured prompt and appinstalled flag", async () => {
    const win = new FakeWindow();
    win.__robitsPwaInstallEvents = { prompt: fakePromptEvent("accepted"), installed: false };
    initPwaInstallCapture(win as any);
    expect(getPwaInstallSnapshot().promptAvailable).toBe(true);
    await expect(promptPwaInstall()).resolves.toBe("accepted");
    expect(getPwaInstallSnapshot()).toMatchObject({
      installedDetected: true,
      detection: "installed",
    });

    __resetPwaInstallStoreForTests();
    const win2 = new FakeWindow();
    win2.__robitsPwaInstallEvents = { prompt: null, installed: true };
    initPwaInstallCapture(win2 as any);
    expect(getPwaInstallSnapshot()).toMatchObject({
      installedDetected: true,
      justInstalled: true,
    });
  });

  it("appinstalled flips the card to installed/open", () => {
    const win = new FakeWindow();
    initPwaInstallCapture(win as any);
    win.dispatchEvent(fakePromptEvent("accepted"));
    win.dispatchEvent(new Event("appinstalled"));
    expect(getPwaInstallSnapshot()).toMatchObject({
      promptAvailable: false,
      installedDetected: true,
      justInstalled: true,
      detection: "installed",
    });
  });

  it("getInstalledRelatedApps detects an installed PWA from a browser tab", async () => {
    const win = new FakeWindow({
      navigator: {
        getInstalledRelatedApps: vi.fn(async () => [
          { platform: "webapp", url: "/manifest-dev.json", id: "https://dev--robits.netlify.app/?environment=dev" },
        ]),
      },
    });
    initPwaInstallCapture(win as any);
    await vi.waitFor(() =>
      expect(getPwaInstallSnapshot()).toMatchObject({
        detection: "installed",
        installedDetected: true,
        runningAsPwa: false,
      })
    );
  });

  it("empty related apps means not installed; failures stay unsupported", async () => {
    const empty = new FakeWindow({
      navigator: { getInstalledRelatedApps: vi.fn(async () => []) },
    });
    await expect(refreshInstalledDetection(empty as any, true)).resolves.toBe("not-installed");
    expect(getPwaInstallSnapshot().installedDetected).toBe(false);

    const failing = new FakeWindow({
      navigator: {
        getInstalledRelatedApps: vi.fn(async () => {
          throw new Error("not top-level");
        }),
      },
    });
    await expect(refreshInstalledDetection(failing as any, true)).resolves.toBe("unsupported");
  });

  it("running standalone is installed without related-apps support", async () => {
    const win = new FakeWindow({ modes: ["standalone"] });
    initPwaInstallCapture(win as any);
    expect(getPwaInstallSnapshot()).toMatchObject({
      displayMode: "standalone",
      runningAsPwa: true,
    });
    await expect(refreshInstalledDetection(win as any, true)).resolves.toBe("installed");
  });
});
