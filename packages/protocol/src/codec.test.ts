import { describe, expect, it } from "vite-plus/test";
import {
  decodeFrame,
  decodeMessage,
  encodeFrame,
  encodeScanRequest,
  encodeWrite,
} from "./codec.ts";

describe("QC codec", () => {
  it("decodes type 1 live values with isString", () => {
    const envelope = decodeFrame(Buffer.from("1|2242|1|0", "utf8"));
    const decoded = decodeMessage(envelope);
    expect(decoded).toMatchObject({ type: 1, ko: "2242", value: 1, isString: false });
  });

  it("decodes type 2 scan values as text when flagged", () => {
    const decoded = decodeMessage(decodeFrame(Buffer.from("2|3002|hello|1", "utf8")));
    expect(decoded).toMatchObject({ type: 2, ko: "3002", value: "hello", isString: true });
  });

  it("decodes type 93 session fields without inventing aliases", () => {
    const decoded = decodeMessage(
      decodeFrame(Buffer.from("93|sess|proj-1|1|0|1||sys-id|extra", "utf8")),
    );
    expect(decoded).toMatchObject({
      type: 93,
      session: {
        sessionKey: "sess",
        projectId: "proj-1",
        userGroup: 1,
        systemId: "sys-id",
        extraField: "extra",
      },
    });
  });

  it("encodes type 94 scan request and type 1 writes", () => {
    expect(encodeScanRequest().toString("utf8")).toBe("94||");
    expect(encodeWrite("2242", 1).toString("utf8")).toBe("1|2242|1");
  });

  it("treats type 99 as ignored and type 95 as complete", () => {
    expect(decodeMessage(decodeFrame(Buffer.from("99||", "utf8")))).toMatchObject({ type: 99 });
    expect(decodeMessage(decodeFrame(Buffer.from("95", "utf8")))).toMatchObject({ type: 95 });
  });

  it("decodes type 13 receive layout only", () => {
    const decoded = decodeMessage(decodeFrame(Buffer.from("13|3|1000000001|2|opaque", "utf8")));
    expect(decoded).toMatchObject({
      type: 13,
      operation: "3",
      timerKey: "1000000001",
      eventId: "2",
    });
  });

  it("encodes empty-field frames without guessing extra semantics", () => {
    expect(encodeFrame(80, ["", ""]).toString("utf8")).toBe("80||");
  });
});
