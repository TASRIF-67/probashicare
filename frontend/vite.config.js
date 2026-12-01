import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Hosting platforms set these variables during their builds. Sample data must
// never be built there.
const HOSTING_PLATFORM_VARIABLES = ["VERCEL", "RENDER", "NETLIFY", "CI"];

/**
 * Adds `<link rel="preload">` for the Manrope Latin file (the one typeface) to
 * the built index.html. It is the only font every page needs at first
 * paint; the Latin-extended and Bengali files load on demand.
 * @returns {import("vite").Plugin} Build-only HTML transform.
 */
function preloadTextFontLatin() {
  return {
    name: "probashicare:preload-text-font-latin",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(_html, context) {
        const fileName = Object.keys(context.bundle || {}).find((name) =>
          /manrope-latin-wght-normal-[\w-]+\.woff2$/.test(name),
        );

        if (!fileName) {
          return [];
        }

        return [
          {
            tag: "link",
            attrs: { rel: "preload", as: "font", type: "font/woff2", href: `/${fileName}`, crossorigin: "" },
            injectTo: "head",
          },
        ];
      },
    },
  };
}

/**
 * Sample data ("mock") guard.
 *
 * `__PC_MOCK__` is a compile-time constant. It is true in exactly two cases:
 *   1. `vite --mode preview`  (`npm run dev:preview`): the local dev server with sample data.
 *   2. `PROBASHICARE_DEMO=1 vite build --mode demo` on a developer machine: a
 *      self-contained demo bundle, written to `dist-demo/` so it can never be
 *      mistaken for the deployable `dist/`.
 * Every other build has `__PC_MOCK__ === false`, so the bundler removes the
 * `src/preview/` import in `main.jsx` and none of that code is emitted.
 */
export default defineConfig(({ command, mode }) => {
  const detectedPlatforms = HOSTING_PLATFORM_VARIABLES.filter((name) => process.env[name]);
  const onPlatform = detectedPlatforms.length > 0;
  const previewDev = command === "serve" && mode === "preview";
  const demoBuild =
    command === "build" && mode === "demo" && process.env.PROBASHICARE_DEMO === "1" && !onPlatform;

  if (command === "build" && mode === "preview") {
    throw new Error(
      "Refusing to build ProbashiCare in preview mode. `--mode preview` is for the local dev server only " +
        "(`npm run dev:preview`); it replaces the real API with sample data. Run a normal `vite build`, or " +
        "`PROBASHICARE_DEMO=1 vite build --mode demo` for a local demo bundle in dist-demo/.",
    );
  }

  if (command === "build" && mode === "demo" && !demoBuild) {
    throw new Error(
      onPlatform
        ? "Refusing to build the ProbashiCare sample-data demo on a hosting or CI platform " +
            `(detected: ${detectedPlatforms.join(", ")}). Run a normal \`vite build\` here instead.`
        : "Refusing to build the ProbashiCare sample-data demo without PROBASHICARE_DEMO=1. " +
            "Run `PROBASHICARE_DEMO=1 vite build --mode demo` (output goes to dist-demo/).",
    );
  }

  return {
    plugins: [react(), preloadTextFontLatin()],
    define: {
      __PC_MOCK__: JSON.stringify(previewDev || demoBuild),
    },
    server: { port: 5173 },
    build: {
      ...(demoBuild ? { outDir: "dist-demo" } : {}),
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (/[\\/]node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/.test(id)) {
              return "react-vendor";
            }

            return undefined;
          },
        },
      },
    },
  };
});
