import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    entry: "src/index.ts",
    platform: "node",
    // @gira-hs/* is bundled (code and types), so the published package has no workspace deps.
    dts: { tsgo: true },
    deps: { alwaysBundle: [/^@gira-hs\//], neverBundle: ["ws"] },
    exports: true,
  },
});
