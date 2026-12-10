import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    // ioBroker loads adapters with require(); ship one self-contained CJS file.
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
        /^@gira-hs\//,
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
