import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    entry: {
      index: "src/index.ts",
      "gira-hs-mcp": "src/cli.ts",
    },
    platform: "node",
    // Workspace packages are bundled so the published package only needs public deps.
    dts: { tsgo: true },
    deps: {
      alwaysBundle: [/^@gira-hs\//],
      neverBundle: ["@modelcontextprotocol/sdk", /^@modelcontextprotocol\/sdk\//, "zod", "ws"],
    },
    exports: false,
  },
});
