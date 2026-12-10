import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Domain logic is pure: it must run in tests and scripts without a
    // framework, a database or the file system.
    files: ["src/domain/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "next",
                "next/*",
                "react",
                "react-dom",
                "@supabase/*",
                "@anthropic-ai/*",
                "@/app/*",
                "@/server/*",
                "@/components/*",
                "node:*",
              ],
              message: "Domain logic must stay pure: no framework, database or I/O imports.",
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Worktrees of other branches on this machine, each with its own build output.
    ".claude/worktrees/**",
  ]),
]);

export default eslintConfig;
