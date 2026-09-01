import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { startServer } from "./index.ts";

describe("standalone launcher", () => {
  it("starts the shared product host", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gira-standalone-"));
    const server = await startServer({ dataDir: dir, bind: "127.0.0.1", port: 0 });
    const status = await fetch(`http://127.0.0.1:${server.port}/api/v1/auth/status`);
    expect(status.status).toBe(200);
    const body = (await status.json()) as { setupRequired: boolean; hostMode: string };
    expect(body.setupRequired).toBe(true);
    expect(body.hostMode).toBe("standalone");
    await server.close();
  });
});
