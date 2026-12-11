import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    entry: "src/main.ts",
    format: ["cjs"],
    shims: true,
    dts: false,
    exports: false,
    platform: "node",
    deps: {
      neverBundle: ["@iobroker/adapter-core"],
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
