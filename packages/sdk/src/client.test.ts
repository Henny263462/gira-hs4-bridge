import { afterEach, describe, expect, it } from "vite-plus/test";
import { createGiraClient } from "./client.ts";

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
});
