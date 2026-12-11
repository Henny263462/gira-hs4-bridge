import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    entry: "src/index.ts",
    platform: "node",
    dts: { tsgo: true },
    deps: { alwaysBundle: [/^(@gira-hs\/|gira-hs-(sdk|mcp)$)/], neverBundle: ["ws"] },
    exports: true,
  },
});
