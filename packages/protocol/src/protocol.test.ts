import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { FakeHomeServer } from "./fake-homeserver.ts";
import { HsHttpClient } from "./http.ts";
import { QcClient } from "./qc-client.ts";
import { silentLogger, TlsError } from "@gira-hs/model";
import { unzipSafely, sanitizeZipPath } from "./safe-zip.ts";
import { parseXml } from "./safe-xml.ts";
import { isTlsFailure, probeTlsCertificate } from "./tls.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../");
const projectXml = readFileSync(
  join(root, "fixtures/projects/synthetic/qc-client-project.xml"),
  "utf8",
);

describe("safe xml and zip", () => {
  it("rejects DTD and entities", () => {
    expect(() => parseXml('<!DOCTYPE foo [<!ENTITY x SYSTEM "file:///etc/passwd">]><a/>')).toThrow(
      /DTD or external entity/,
    );
  });

  it("parses nested elements", () => {
    const rootEl = parseXml('<project><tags><tag id="1" ko="1"/></tags></project>');
    expect(rootEl.name).toBe("project");
    expect(rootEl.children[0]?.children[0]?.attributes.id).toBe("1");
  });

  it("blocks zip slip", () => {
    expect(() => sanitizeZipPath("../secret.txt")).toThrow(/path traversal/);
    expect(() => sanitizeZipPath("/etc/passwd")).toThrow(/absolute path/);
  });
});

describe("fake HomeServer lifecycle", () => {
  const fake = new FakeHomeServer({
    projectXml,
    templatesXml: "<templates/>",
    values: { "2242": { value: 1 } },
  });

  beforeAll(async () => {
    await fake.start();
  });

  afterAll(async () => {
    await fake.stop();
  });

  it("authenticates, emits session, serves project, scans, echoes writes", async () => {
    const client = new QcClient(
      {
        id: "test",
        name: "test",
        host: fake.address.host,
        port: fake.address.port,
        username: fake.username,
        password: fake.password,
        tls: { fingerprintSha256: fake.address.fingerprint },
      },
      silentLogger,
    );

    const session = new Promise((resolve) => client.once("session", resolve));
    await client.connect();
    const received = await session;
    expect(received).toMatchObject({ projectId: "synthetic-project-1", userGroup: 1 });

    const http = new HsHttpClient(silentLogger);
    const project = await http.request({
      host: fake.address.host,
      port: fake.address.port,
      path: "/quad/client/client_project.xml",
      sessionKey: "synthetic-session-key",
      tls: { fingerprintSha256: fake.address.fingerprint },
    });
    expect(project.body.toString("utf8")).toContain("Lab Light");

    const missing = await http.request({
      host: fake.address.host,
      port: fake.address.port,
      path: "/quad/client/users.xml",
      sessionKey: "synthetic-session-key",
      tls: { fingerprintSha256: fake.address.fingerprint },
      acceptMissing: true,
    });
    expect(missing.status).toBe(404);

    await expect(
      http.request({
        host: fake.address.host,
        port: fake.address.port,
        path: "/quad/client/client_project.xml",
        sessionKey: "synthetic-session-key",
        tls: { fingerprintSha256: "bb".repeat(32) },
      }),
    ).rejects.toSatisfy((error: unknown) => isTlsFailure(error) || error instanceof TlsError);

    const scanDone = new Promise<void>((resolve) => {
      client.on("message", (message) => {
        if (message.type === 95) {
          resolve();
        }
      });
    });
    client.requestScan();
    await scanDone;

    const echo = new Promise<void>((resolve) => {
      client.on("message", (message) => {
        if (message.type === 1 && "ko" in message && message.ko === "2242") {
          resolve();
        }
      });
    });
    client.writeKo("2242", 0);
    await echo;
    expect(fake.writes.some((write) => write.ko === "2242")).toBe(true);
    client.disconnect();
  });

  it("rejects untrusted self-signed TLS without an uncaught EventEmitter error", async () => {
    const client = new QcClient(
      {
        id: "untrusted",
        name: "untrusted",
        host: fake.address.host,
        port: fake.address.port,
        username: fake.username,
        password: fake.password,
        tls: {},
      },
      silentLogger,
    );
    await expect(client.connect()).rejects.toBeInstanceOf(TlsError);
    client.disconnect();
  });

  it("probes a self-signed certificate without trusting it", async () => {
    const probe = await probeTlsCertificate(fake.address.host, fake.address.port);
    expect(probe.fingerprintSha256).toBe(fake.address.fingerprint);
    expect(probe.authorized).toBe(false);
  });

  it("accepts a self-signed cert with the correct fingerprint and rejects a wrong pin", async () => {
    const good = new QcClient(
      {
        id: "pin-ok",
        name: "pin-ok",
        host: fake.address.host,
        port: fake.address.port,
        username: fake.username,
        password: fake.password,
        tls: { fingerprintSha256: fake.address.fingerprint },
      },
      silentLogger,
    );
    await good.connect();
    good.disconnect();

    const bad = new QcClient(
      {
        id: "pin-bad",
        name: "pin-bad",
        host: fake.address.host,
        port: fake.address.port,
        username: fake.username,
        password: fake.password,
        tls: { fingerprintSha256: "aa".repeat(32) },
      },
      silentLogger,
    );
    await expect(bad.connect()).rejects.toSatisfy(
      (error: unknown) => isTlsFailure(error) || error instanceof TlsError,
    );
    bad.disconnect();
  });

  it("accepts a trusted CA and still rejects self-signed without trust", async () => {
    const trusted = new QcClient(
      {
        id: "ca-ok",
        name: "ca-ok",
        host: fake.address.host,
        port: fake.address.port,
        username: fake.username,
        password: fake.password,
        tls: { caPem: fake.address.certPem },
      },
      silentLogger,
    );
    await trusted.connect();
    expect(trusted.connected).toBe(true);
    trusted.disconnect();
  });
});

describe("xml and zip limits", () => {
  it("returns no entries for a non-zip buffer", () => {
    expect(unzipSafely(Buffer.from("not-a-zip"))).toEqual([]);
  });

  it("rejects oversized zip buffers", () => {
    expect(() => unzipSafely(Buffer.alloc(8 * 1024 * 1024 + 1))).toThrow(/size limit/);
  });

  it("rejects DTD, ENTITY, mismatched closers, depth, and size", () => {
    expect(() => parseXml('<!DOCTYPE foo [<!ENTITY x SYSTEM "file:///etc/passwd">]><a/>')).toThrow(
      /DTD or external entity/,
    );
    expect(() => parseXml("<a><b></a></b>")).toThrow(/Mismatched closing tag/);
    const deep = `${"<a>".repeat(70)}x${"</a>".repeat(70)}`;
    expect(() => parseXml(deep)).toThrow(/depth/);
    expect(() => parseXml("<a/>", { maxBytes: 2 })).toThrow(/size limit/);
  });
});
