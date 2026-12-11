import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

/**
 * Supabase credentials for DB-backed tests come ONLY from SUPABASE_TEST_*
 * variables, never from the app's own NEXT_PUBLIC_SUPABASE_URL /
 * SUPABASE_SERVICE_ROLE_KEY. `.env.local` holds the production service-role
 * key for local dev, and the DB tests write and delete rows: loading it made
 * `pnpm test` write to production. Point SUPABASE_TEST_* at a separate,
 * disposable Supabase project (e.g. in `.env.test.local`) to run them; with
 * none set, the DB suites skip.
 */
const SUPABASE_APP_KEYS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
] as const;

function testEnv(mode: string): Record<string, string> {
  const env = loadEnv(mode, process.cwd(), "");
  const appUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  for (const key of SUPABASE_APP_KEYS) delete env[key];

  const url = env.SUPABASE_TEST_URL;
  if (url) {
    if (appUrl && url.replace(/\/+$/, "") === appUrl.replace(/\/+$/, "")) {
      throw new Error(
        "SUPABASE_TEST_URL is the app's own Supabase project. DB tests write " +
          "and delete data: point SUPABASE_TEST_* at a separate test project.",
      );
    }
    env.NEXT_PUBLIC_SUPABASE_URL = url;
    if (env.SUPABASE_TEST_ANON_KEY) {
      env.NEXT_PUBLIC_SUPABASE_ANON_KEY = env.SUPABASE_TEST_ANON_KEY;
    }
    if (env.SUPABASE_TEST_SERVICE_ROLE_KEY) {
      env.SUPABASE_SERVICE_ROLE_KEY = env.SUPABASE_TEST_SERVICE_ROLE_KEY;
    }
  }
  return env;
}

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./", import.meta.url)),
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./vitest.setup.ts"],
    // .env files, minus the app's Supabase credentials (see testEnv above).
    env: testEnv(mode),
    // Only *.test.* are unit tests. Playwright specs (e2e/**/*.spec.ts) are
    // excluded so `pnpm test` and `pnpm e2e` stay independent.
    include: ["**/*.test.{ts,tsx}"],
    exclude: ["node_modules", ".next", "e2e", "playwright-report"],
    coverage: {
      provider: "v8",
      // CLAUDE.md requires 100% coverage on these pure modules once they exist.
      include: [
        "lib/scoring.ts",
        "lib/tournament.ts",
        "lib/standings.ts",
        // Checkout onboarding and sign-in: the account-takeover surface.
        "lib/auth.ts",
        "lib/onboarding.ts",
        "lib/onboarding-actions.ts",
        "components/onboarding/onboarding-wizard.tsx",
      ],
    },
  },
}));
