import { defineConfig } from "vite-plus";

const bundled = {
  format: ["esm" as const],
  dts: false,
  exports: false,
  platform: "node" as const,
  deps: {
    onlyBundle: false as const,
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
};

export default defineConfig({
  // Two self-contained files: the add-on (its image only has Node) and the
  // fixture server the Python tests start (also inside a Linux container).
  pack: [
    { ...bundled, entry: { addon: "src/addon.ts" } },
    { ...bundled, entry: { "fixture-server": "tests/fixture-server.ts" }, clean: false },
  ],
});
