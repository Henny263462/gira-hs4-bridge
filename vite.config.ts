import { defineConfig } from "vite-plus";

export default defineConfig({
  fmt: {
    ignorePath: ".gitignore",
  },
  lint: {
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    plugins: ["typescript", "unicorn", "node"],
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",
      "no-console": ["error", { allow: ["warn", "error"] }],
    },
    options: {
      typeAware: true,
      typeCheck: true,
    },
    ignorePatterns: ["**/dist/**", "**/.svelte-kit/**", "**/fixtures/**", "docs/**", "**/*.svelte"],
    overrides: [
      {
        files: [
          "apps/server/**",
          "packages/protocol/**",
          "packages/runtime/**",
          "packages/model/**",
          "packages/product-host/**",
          "packages/homebridge/**",
          "packages/mcp/**",
          "packages/sdk/**",
          "packages/homekit/**",
        ],
        env: { node: true },
        rules: { "no-console": "off" },
      },
      {
        files: ["**/*.test.ts", "**/*.spec.ts"],
        plugins: ["vitest"],
        rules: {
          "typescript/no-explicit-any": "off",
          "vitest/no-disabled-tests": "error",
        },
      },
    ],
  },
  test: {
    include: [
      "packages/*/src/**/*.test.ts",
      "packages/*/tests/**/*.test.ts",
      "apps/server/src/**/*.test.ts",
    ],
    environment: "node",
    isolate: true,
    pool: "forks",
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
  run: {
    cache: { tasks: true, scripts: false },
  },
});
