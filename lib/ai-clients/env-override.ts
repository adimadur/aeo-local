import { config } from "dotenv";
import path from "path";

let applied = false;

/**
 * Force-load `.env.local` with `override: true` in development.
 *
 * Why: Next.js's built-in dotenv loader uses `override: false`, so a stale
 * shell-level export of e.g. `AZURE_OPENAI_API_KEY` shadows the value in
 * `.env.local` — silently, and with no log. This produced 100% ChatGPT 401s
 * on a real run because the dev server was inheriting an old key.
 *
 * In production (Vercel et al), there is no `.env.local` to load, so this is
 * a no-op — production envs come from the platform and must win.
 *
 * Set `DISABLE_DOTENV_OVERRIDE=1` to opt out (e.g. when intentionally testing
 * with a shell-overridden key).
 */
export function ensureLocalEnvOverride() {
  if (applied) return;
  applied = true;
  if (process.env.NODE_ENV === "production") return;
  if (process.env.DISABLE_DOTENV_OVERRIDE === "1") return;
  config({
    path: path.resolve(process.cwd(), ".env.local"),
    override: true,
    quiet: true,
  });
}
