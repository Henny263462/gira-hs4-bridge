import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    entry: {
      index: "src/index.ts",
      "gira-hs-mcp": "src/cli.ts",
    },
    dts: { tsgo: true },
    exports: false,
  },
});
