import { silentLogger } from "@gira-hs/model";
import { describe, expect, it } from "vite-plus/test";
import { LogBuffer, teeLogger } from "./log-buffer.ts";

describe("LogBuffer", () => {
  it("records operational entries newest first and drops debug noise", () => {
    const buffer = new LogBuffer(3);
    const logger = teeLogger(silentLogger, buffer).child({ connection: "c1" });
    logger.info("one");
    logger.debug("ignored");
    logger.warn("two", { host: "10.0.0.2" });
    logger.error("three", { error: new Error("boom") });
    logger.info("four");

    const items = buffer.list();
    expect(items.map((entry) => entry.message)).toEqual(["four", "three", "two"]);
    expect(items[1]?.meta).toEqual({ connection: "c1", error: "boom" });
    expect(buffer.list({ minLevel: "warn" }).map((entry) => entry.level)).toEqual([
      "error",
      "warn",
    ]);
    expect(buffer.counts()).toEqual({ error: 1, warn: 1, info: 1 });
  });

  it("redacts secrets in metadata", () => {
    const buffer = new LogBuffer();
    teeLogger(silentLogger, buffer).warn("login", { password: "hunter2", user: "root" });
    const meta = buffer.list()[0]?.meta ?? {};
    expect(JSON.stringify(meta)).not.toContain("hunter2");
    expect(meta.user).toBe("root");
  });
});
