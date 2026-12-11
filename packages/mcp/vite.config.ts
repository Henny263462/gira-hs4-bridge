import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    entry: {
      index: "src/index.ts",
      "gira-hs-mcp": "src/cli.ts",
    },
    platform: "node",
    dts: { tsgo: true },
    deps: {
      alwaysBundle: [/^(@gira-hs\/|gira-hs-(sdk|mcp)$)/],
      neverBundle: ["@modelcontextprotocol/sdk", /^@modelcontextprotocol\/sdk\//, "zod", "ws"],
    },
    exports: false,
  },
});
