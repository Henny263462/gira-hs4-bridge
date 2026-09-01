import { mkdtemp, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { startServer } from "../apps/server/dist/index.mjs";
import { FakeHomeServer } from "../packages/protocol/dist/index.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(root, "packages/protocol/package.json"));
const { WebSocket } = require("ws");

function httpJson(url, options = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const headers = { ...options.headers };
    if (options.body && !headers["Content-Length"]) {
      headers["Content-Length"] = Buffer.byteLength(options.body);
    }
    const req = httpRequest(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: parsed.pathname + parsed.search,
        method: options.method ?? "GET",
        headers,
      },
      (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          const body = Buffer.concat(chunks);
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            text: () => body.toString("utf8"),
            json: () => JSON.parse(body.toString("utf8") || "null"),
            getSetCookie: () => {
              const raw = res.headers["set-cookie"];
              return Array.isArray(raw) ? raw : raw ? [raw] : [];
            },
          });
        });
      },
    );
    req.on("error", reject);
    req.setTimeout(5000, () => {
      req.destroy(new Error("request timeout"));
    });
    if (options.body) {
      req.write(options.body);
    }
    req.end();
  });
}

function cookieMap(response) {
  const map = new Map();
  for (const part of response.getSetCookie()) {
    const [pair] = part.split(";");
    const [name, ...rest] = (pair ?? "").split("=");
    if (name) {
      map.set(name.trim(), rest.join("="));
    }
  }
  return map;
}

function mergeCookies(current, response) {
  const next = cookieMap(response);
  const map = new Map();
  for (const part of current
    .split(";")
    .map((item) => item.trim())
    .filter(Boolean)) {
    const [name, ...rest] = part.split("=");
    if (name) {
      map.set(name, rest.join("="));
    }
  }
  for (const [name, value] of next) {
    map.set(name, value);
  }
  return {
    cookie: [...map.entries()].map(([name, value]) => `${name}=${value}`).join("; "),
    csrf: next.get("gira_hs_csrf"),
  };
}

const fake = new FakeHomeServer({
  projectXml: await readFile(
    join(root, "fixtures/projects/synthetic/qc-client-project.xml"),
    "utf8",
  ),
  templatesXml: await readFile(
    join(root, "fixtures/projects/synthetic/client-templates.xml"),
    "utf8",
  ),
  values: { 2242: { value: 1 } },
});
const info = await fake.start();
const dataDir = await mkdtemp(join(tmpdir(), "gira-e2e-"));
const server = await startServer({
  dataDir,
  bind: "127.0.0.1",
  port: 0,
  webDir: join(root, "apps/web/build"),
  devOrigin: undefined,
});
const origin = `http://127.0.0.1:${server.port}`;

try {
  const status = await httpJson(`${origin}/api/v1/auth/status`);
  let { cookie, csrf } = mergeCookies("", status);
  const setup = await httpJson(`${origin}/api/v1/auth/setup`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
      "X-CSRF-Token": csrf ?? "",
      Origin: origin,
    },
    body: JSON.stringify({
      username: "admin",
      password: "super-secret",
      passwordConfirm: "super-secret",
    }),
  });
  if (setup.status !== 200) {
    throw new Error(`setup ${setup.status} ${setup.text()}`);
  }
  ({ cookie, csrf } = mergeCookies(cookie, setup));
  csrf = csrf ?? cookieMap(status).get("gira_hs_csrf");

  const html = await httpJson(`${origin}/login`);
  if (html.status !== 200 || !html.text().includes("<html")) {
    throw new Error("login page missing");
  }

  const put = await httpJson(`${origin}/api/v1/connections`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
      "X-CSRF-Token": csrf ?? "",
      Origin: origin,
    },
    body: JSON.stringify({
      name: "Lab",
      host: info.host,
      port: info.port,
      username: fake.username,
      password: fake.password,
      tls: { fingerprintSha256: info.fingerprint },
      rest: { enabled: true, clientId: "lab" },
      primary: true,
    }),
  });
  if (put.status !== 200) {
    throw new Error(`connection ${put.status} ${put.text()}`);
  }

  let devices = [];
  for (let i = 0; i < 40; i += 1) {
    const response = await httpJson(`${origin}/api/v1/devices`, {
      headers: { Cookie: cookie, Origin: origin },
    });
    devices = response.json();
    if (Array.isArray(devices) && devices.some((item) => item.id === "hs:device:101")) {
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (!devices.some((item) => item.id === "hs:device:101")) {
    throw new Error("visible light missing");
  }
  if (devices.some((item) => item.id === "hs:device:110" || item.id === "hs:device:114")) {
    throw new Error("hidden device exported");
  }

  const cap = devices
    .find((item) => item.id === "hs:device:101")
    ?.capabilities.find((item) => item.writable);
  const write = await httpJson(
    `${origin}/api/v1/devices/hs:device:101/capabilities/${encodeURIComponent(cap.id)}`,
    {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookie,
        "X-CSRF-Token": csrf ?? "",
        Origin: origin,
      },
      body: JSON.stringify({ value: 0 }),
    },
  );
  if (write.status !== 200) {
    throw new Error(`write ${write.status} ${write.text()}`);
  }

  await new Promise((resolve, reject) => {
    const ws = new WebSocket(`${origin.replace("http", "ws")}/api/v1/ws`, {
      headers: { Cookie: cookie, Origin: origin },
    });
    const timer = setTimeout(() => reject(new Error("ws timeout")), 5000);
    ws.once("message", (data) => {
      clearTimeout(timer);
      const parsed = JSON.parse(Buffer.isBuffer(data) ? data.toString("utf8") : String(data));
      if (parsed.type !== "connection") {
        reject(new Error(`ws type ${parsed.type}`));
        return;
      }
      ws.close();
      resolve();
    });
    ws.once("error", reject);
  });

  fake.disconnectClients();
  await new Promise((resolve) => setTimeout(resolve, 1500));

  process.stdout.write(
    `${JSON.stringify({
      ok: true,
      origin,
      devices: devices.length,
      write: true,
      ws: true,
    })}\n`,
  );
} finally {
  await server.close();
  await fake.stop();
}
