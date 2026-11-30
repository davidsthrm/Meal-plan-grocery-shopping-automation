import { spawn } from "node:child_process";
import { loadTestProject } from "../e2e/test-project";

/**
 * A dev server on the Supabase project of the browser tests (`npm run dev:test`), for
 * `E2E_PORT=… npm run e2e` and for looking at a page as the test household. The settings go
 * into the environment before Next.js starts: `node --env-file` cannot be used for it,
 * because Next.js hands its flags on to a child in `NODE_OPTIONS`, where that flag is not
 * allowed, and the server never came up (30 November 2026).
 */
loadTestProject(process.cwd());
const server = spawn("npx", ["next", "dev", ...process.argv.slice(2)], { stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => server.kill(signal));
server.on("exit", (code) => process.exit(code ?? 0));
