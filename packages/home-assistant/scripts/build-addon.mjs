// Assemble the add-on build context: addon/app = bundled server + web UI.
import { cp, mkdir, rm, writeFile, access } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const pkg = join(dirname(fileURLToPath(import.meta.url)), "..");
const root = join(pkg, "../..");
const app = join(pkg, "addon/app");
const web = join(root, "apps/web/build");

await rm(app, { recursive: true, force: true });
await mkdir(app, { recursive: true });
await cp(join(pkg, "dist/addon.mjs"), join(app, "addon.mjs"));
try {
  await access(join(web, "index.html"));
  await cp(web, join(app, "web"), { recursive: true });
} catch {
  console.warn("build-addon: apps/web/build missing; the add-on will run without the web UI");
}
const version = JSON.parse(readFileSync(join(pkg, "package.json"), "utf8")).version;
await writeFile(
  join(app, "package.json"),
  `${JSON.stringify({ name: "gira-hs-addon", version, type: "module", private: true }, null, 2)}\n`,
);
process.stdout.write(`build-addon: wrote ${app}\n`);
