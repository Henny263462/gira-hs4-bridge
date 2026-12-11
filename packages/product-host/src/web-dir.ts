import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export function resolveWebDir(explicit?: string): string | undefined {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    explicit,
    process.env.GIRA_HS_WEB_DIR,
    join(here, "web"),
    join(here, "../web"),
    join(here, "../../../apps/web/build"),
    join(process.cwd(), "apps/web/build"),
  ];
  return candidates.find((dir) => dir && existsSync(join(dir, "index.html")));
}
