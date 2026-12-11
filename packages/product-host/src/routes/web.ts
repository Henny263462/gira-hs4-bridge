import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import type { App } from "../app-context.ts";
import { resolveIndexHtml, resolveStaticFile } from "../static.ts";

function contentTypeFor(filePath: string): string {
  switch (extname(filePath)) {
    case ".js":
      return "text/javascript";
    case ".css":
      return "text/css";
    case ".html":
      return "text/html";
    case ".svg":
      return "image/svg+xml";
    case ".json":
      return "application/json";
    case ".woff2":
      return "font/woff2";
    default:
      return "application/octet-stream";
  }
}

export function registerWebRoutes(app: App, webDir: string | undefined): void {
  if (!webDir || !existsSync(webDir)) {
    return;
  }
  app.get("/*", async (c) => {
    if (c.req.path.startsWith("/api/")) {
      return c.text("Not found", 404);
    }
    const filePath = resolveStaticFile(webDir, c.req.path === "/" ? "/index.html" : c.req.path);
    if (filePath) {
      const body = await readFile(filePath);
      return c.body(body, 200, { "Content-Type": contentTypeFor(filePath) });
    }
    const index = resolveIndexHtml(webDir);
    if (index) {
      return c.html(await readFile(index, "utf8"));
    }
    return c.text("Not found", 404);
  });
}
