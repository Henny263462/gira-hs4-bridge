import { defineConfig } from "vite-plus";

const bundled = {
  format: ["esm" as const],
  dts: false,
  exports: false,
  platform: "node" as const,
  deps: {
    onlyBundle: false as const,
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
};

export default defineConfig({
  pack: [
    { ...bundled, entry: { addon: "src/addon.ts" } },
    { ...bundled, entry: { "fixture-server": "tests/fixture-server.ts" }, clean: false },
  ],
});
