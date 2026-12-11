import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    entry: "src/index.ts",
    format: ["esm", "cjs"],
    dts: { tsgo: true },
    exports: true,
    platform: "node",
    deps: {
      neverBundle: ["homebridge"],
      onlyBundle: false,
      alwaysBundle: [
        /^(@gira-hs\/|gira-hs-(sdk|mcp)$)/,
        "@modelcontextprotocol/sdk",
        "hono",
        "@hono/node-server",
        "@noble/hashes",
        "ws",
        "zod",
        "selfsigned",
      ],
    },
  },
});
