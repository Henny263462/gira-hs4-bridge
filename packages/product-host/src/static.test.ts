import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { resolveStaticFile } from "./static.ts";

describe("static file path traversal", () => {
  const root = mkdtempSync(join(tmpdir(), "gira-web-"));
  mkdirSync(join(root, "assets"));
  writeFileSync(join(root, "index.html"), "<html></html>");
  writeFileSync(join(root, "assets", "app.js"), "ok");

  it("serves files inside the web root", () => {
    expect(resolveStaticFile(root, "/index.html")?.endsWith("index.html")).toBe(true);
    expect(resolveStaticFile(root, "/assets/app.js")?.endsWith("app.js")).toBe(true);
  });

  it("rejects .., URL-encoded, and Windows-style traversal", () => {
    expect(resolveStaticFile(root, "/../package.json")).toBeUndefined();
    expect(resolveStaticFile(root, "/%2e%2e/%2e%2e/windows/win.ini")).toBeUndefined();
    expect(resolveStaticFile(root, "/..\\..\\secrets.json")).toBeUndefined();
    expect(resolveStaticFile(root, "/%2e%2e\\%2e%2e\\secrets.json")).toBeUndefined();
  });
});
