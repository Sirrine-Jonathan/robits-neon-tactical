import path from "path";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import netlify from "@netlify/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { pwaIdentityForBuild } from "./src/pwaIdentity";
// @ts-ignore - plain Node module shared with the icon script.
import { GENERATED_PWA_ICONS, generatePwaIcon } from "./scripts/pwa-icons.mjs";

/**
 * Bake the environment's PWA identity into index.html.
 *
 * Netlify builds production, the dev branch, deploy previews, and
 * branch deploys separately (CONTEXT/BRANCH), so each deployment
 * links its own manifest, badged icons, and app title. A build
 * without a Netlify production context is local: only production
 * may ship the plain Robits identity. VITE_PWA_ENVIRONMENT
 * overrides for manual verification builds.
 */
function pwaIdentityPlugin(env: Record<string, string>): Plugin {
  const identity = pwaIdentityForBuild({
    context: process.env.CONTEXT ?? env.CONTEXT,
    branch: process.env.BRANCH ?? env.BRANCH,
    override: process.env.VITE_PWA_ENVIRONMENT ?? env.VITE_PWA_ENVIRONMENT,
  });
  const documentTitle =
    identity.environment === "production"
      ? "Robits: Turn-Based Tactical Programming Game"
      : `${identity.appName}: Turn-Based Tactical Programming Game`;
  const replacements: Record<string, string> = {
    __PWA_ENVIRONMENT__: identity.environment,
    __PWA_DOCUMENT_TITLE__: documentTitle,
    __PWA_APP_NAME__: identity.appName,
    __PWA_MANIFEST__: identity.manifestHref,
    __PWA_APPLE_TOUCH_ICON__: identity.appleTouchIcon,
    __PWA_FAVICON__: identity.favicon,
  };
  let root = process.cwd();
  const sourcePath = () =>
    path.join(root, "public", "manifest-icon-512.maskable.png");
  const iconCache = new Map<string, Promise<Buffer>>();
  const renderIcon = (icon: { environment: string; size: number; path: string }) => {
    let pending = iconCache.get(icon.path);
    if (!pending) {
      pending = generatePwaIcon({ ...icon, sourcePath: sourcePath() });
      iconCache.set(icon.path, pending);
    }
    return pending;
  };
  return {
    name: "robits-pwa-identity",
    configResolved(config) {
      root = config.root;
    },
    // Badged dev/preview/local icons are generated from the
    // production artwork, never committed as binaries.
    async generateBundle() {
      for (const icon of GENERATED_PWA_ICONS) {
        this.emitFile({
          type: "asset",
          fileName: icon.path.replace(/^\//, ""),
          source: await renderIcon(icon),
        });
      }
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const pathname = (req.url ?? "").split("?")[0];
        const icon = GENERATED_PWA_ICONS.find(
          (candidate: { path: string }) => candidate.path === pathname
        );
        if (!icon) return next();
        try {
          const buffer = await renderIcon(icon);
          res.setHeader("Content-Type", "image/png");
          res.setHeader("Cache-Control", "no-cache");
          res.end(buffer);
        } catch (error) {
          next(error as Error);
        }
      });
    },
    transformIndexHtml: {
      order: "pre",
      handler(html) {
        const replaced = Object.entries(replacements).reduce(
          (result, [token, value]) => result.replaceAll(token, value),
          html
        );
        // The splash screens carry the production artwork. Outside
        // production, drop them so iOS falls back to the badged
        // icon, app name, and manifest background instead.
        return identity.environment === "production"
          ? replaced
          : replaced.replace(/.*apple-touch-startup-image.*\n/g, "");
      },
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");
  return {
    server: {
      port: 5173,
      host: "0.0.0.0",
    },
    plugins: [pwaIdentityPlugin(env), react(), netlify(), tailwindcss()],
    define: {
      // Corrected JSON.JSON.stringify to JSON.stringify
      "process.env.API_KEY": JSON.stringify(env.GEMINI_API_KEY),
      "process.env.GEMINI_API_KEY": JSON.stringify(env.GEMINI_API_KEY),
    },
    build: {
      sourcemap: true,
    },
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "."),
      },
    },
  };
});
