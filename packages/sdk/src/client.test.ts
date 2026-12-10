import type { AddressInfo } from "node:net";
import { WebSocketServer } from "ws";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { createGiraClient, GiraApiError } from "./client.ts";

function mockFetch(status: number, body: unknown, calls: string[] = []) {
  globalThis.fetch = (async (input: string | URL | Request) => {
    calls.push(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    return new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
  return calls;
}

async function waitFor(check: () => boolean, timeoutMs = 5000): Promise<void> {
  const until = Date.now() + timeoutMs;
  while (!check()) {
    if (Date.now() > until) throw new Error("Timed out waiting for condition");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

describe("public sdk", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("writes capabilities through the normalized public API", async () => {
    const calls: Array<{ url: string; method?: string; auth?: string; body?: string }> = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      calls.push({
        url,
        method: init?.method,
        auth: new Headers(init?.headers).get("Authorization") ?? undefined,
        body: typeof init?.body === "string" ? init.body : undefined,
      });
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const gira = createGiraClient({
      baseUrl: "http://localhost:8787",
      apiKey: "gira_test",
    });
    await gira.devices.setCapability("hs:device:42", "brightness", 50);

    expect(calls[0]?.url).toBe(
      "http://localhost:8787/api/v1/devices/hs%3Adevice%3A42/capabilities/brightness",
    );
    expect(calls[0]?.method).toBe("PUT");
    expect(calls[0]?.auth).toBe("Bearer gira_test");
    expect(calls[0]?.body).toBe(JSON.stringify({ value: 50 }));
  });

  it("builds activity filters and reports API errors with status and code", async () => {
    const calls = mockFetch(200, { items: [] });
    const gira = createGiraClient({ baseUrl: "http://bridge:8787/", apiKey: "gira_test" });
    await gira.activity.list({
      since: new Date("2026-01-01T00:00:00.000Z"),
      deviceId: "hs:device:1",
      kinds: ["state", "command"],
      limit: 50,
    });
    expect(calls[0]).toBe(
      "http://bridge:8787/api/v1/activity?since=2026-01-01T00%3A00%3A00.000Z&deviceId=hs%3Adevice%3A1&kinds=state%2Ccommand&limit=50",
    );

    mockFetch(403, { error: { code: "Forbidden", message: "Missing scope devices:write" } });
    const error = await gira.devices.setCapability("hs:device:1", "on", true).catch((e) => e);
    expect(error).toBeInstanceOf(GiraApiError);
    expect(error).toMatchObject({ status: 403, code: "Forbidden" });
    expect((error as Error).message).toBe("Missing scope devices:write");
  });

  it("reconnects the event socket after the server drops it", async () => {
    const server = new WebSocketServer({ port: 0, host: "127.0.0.1" });
    const auth: Array<string | undefined> = [];
    server.on("connection", (socket, request) => {
      auth.push(request.headers.authorization);
      socket.send(JSON.stringify({ type: "connection", payload: { status: "ready" } }));
    });
    await new Promise((resolve) => server.once("listening", resolve));
    const { port } = server.address() as AddressInfo;
    const gira = createGiraClient({ baseUrl: `http://127.0.0.1:${port}`, apiKey: "gira_ws" });
    const events: string[] = [];
    const states: string[] = [];
    const stop = gira.events.subscribe((event) => events.push(event.type), {
      onConnection: (state) => states.push(state),
    });
    await waitFor(() => events.length === 1);
    for (const client of server.clients) client.terminate();
    await waitFor(() => events.length === 2);
    expect(states).toEqual(["open", "closed", "open"]);
    expect(auth).toEqual(["Bearer gira_ws", "Bearer gira_ws"]);
    stop();
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(auth.length).toBe(2);
    await new Promise((resolve) => server.close(resolve));
  }, 10_000);
});
