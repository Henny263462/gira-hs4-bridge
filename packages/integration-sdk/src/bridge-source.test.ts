import { describe, expect, it } from "vite-plus/test";
import { EmbeddedBridgeSource } from "./embedded-source.ts";
import { toBridgeDevice } from "./bridge-source.ts";
import { mapHomeKitDevice } from "./homekit-mapping.ts";
import { GiraRuntime } from "@gira-hs/runtime";
import type { RuntimeEvent } from "@gira-hs/runtime";

describe("embedded bridge source", () => {
  it("reads an empty runtime without HTTP", async () => {
    const runtime = new GiraRuntime({
      id: "x",
      name: "x",
      host: "127.0.0.1",
      port: 443,
      username: "u",
      password: "p",
      tls: { fingerprintSha256: "ab" },
    });
    const listeners: Array<(event: RuntimeEvent) => void> = [];
    const source = new EmbeddedBridgeSource({
      getRuntime: () => runtime,
      subscribe: (listener) => {
        listeners.push(listener);
        return () => {};
      },
    });
    await source.start();
    expect(await source.getDevices()).toEqual([]);
    expect(await source.getRooms()).toEqual([]);
    expect(
      mapHomeKitDevice(
        toBridgeDevice({
          id: "hs:device:1",
          definitionId: "1",
          templateId: "1",
          templateFamily: "1",
          name: "Switch",
          datapointIds: [],
          semanticType: "switch",
          capabilities: [
            { id: "on", kind: "on", slot: "s", ko: "1", operations: ["toggle"], writable: true },
          ],
        }),
      )?.service,
    ).toBe("Switch");
  });
});
