import { cp, mkdir, access } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "apps/web/build");

try {
  await access(join(source, "index.html"));
} catch {
  console.warn("copy-web: apps/web/build/index.html missing; skip");
  process.exit(0);
}

const targets = [
  join(root, "packages/homebridge/web"),
  join(root, "packages/iobroker/web"),
  join(root, "packages/product-host/web"),
];
for (const target of targets) {
  await mkdir(target, { recursive: true });
  await cp(source, target, { recursive: true });
}
