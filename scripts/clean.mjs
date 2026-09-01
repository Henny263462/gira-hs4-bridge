import { rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const targets = ["node_modules/.vite", "apps/server/dist", "apps/web/dist", "apps/web/.svelte-kit"];

const packages = [
  "model",
  "protocol",
  "project-parser",
  "template-catalog",
  "rest-client",
  "plugin-adapters",
  "discovery",
  "runtime",
  "integration-sdk",
  "api-contract",
  "product-host",
  "homebridge",
];

await Promise.all([
  ...targets.map((rel) => rm(join(root, rel), { recursive: true, force: true })),
  ...packages.map((name) =>
    rm(join(root, "packages", name, "dist"), { recursive: true, force: true }),
  ),
]);
