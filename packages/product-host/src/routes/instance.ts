import { z } from "zod";
import { API_PREFIX, type InstanceResponse } from "@gira-hs/api-contract";
import { deny, PLATFORM_NAMES, type App, type AppContext } from "../app-context.ts";
import { hasScope } from "../auth/scopes.ts";
import { normalizeRemoteUrl, probeRemote } from "../instance.ts";

const instanceWriteSchema = z.object({
  url: z.string().min(1).max(500),
  apiKey: z.string().max(500).optional(),
});

export function registerInstanceRoutes(app: App, ctx: AppContext): void {
  const { stores, distribution, instanceMode } = ctx;
  const { instance } = ctx.options;

  const instanceBody = async (probe: boolean): Promise<InstanceResponse> => {
    const target = instance?.target();
    const config = await stores.config.load();
    const secrets = await stores.secrets.load();
    return {
      mode: instanceMode,
      distribution,
      remoteUrl: target?.url ?? config.instance?.remoteUrl,
      apiKeyConfigured: Boolean(target?.apiKey ?? secrets.remoteApiKey),
      source: instance?.source ?? "config",
      remote: probe && target ? await probeRemote(target, 5000) : undefined,
    };
  };

  const resolveInstanceTarget = async (body: unknown) => {
    const parsed = instanceWriteSchema.safeParse(body);
    if (!parsed.success) {
      throw new Error("Enter the server address");
    }
    const url = normalizeRemoteUrl(parsed.data.url);
    const apiKey = parsed.data.apiKey?.trim() || (await stores.secrets.load()).remoteApiKey;
    if (!apiKey) {
      throw new Error("Enter an API key created on the bridge server");
    }
    return { url, apiKey };
  };

  app.get(`${API_PREFIX}/instance`, async (c) => {
    if (!hasScope(c.get("principal"), "admin")) {
      return deny(c);
    }
    return c.json(await instanceBody(c.req.query("probe") !== "0"));
  });

  app.post(`${API_PREFIX}/instance/test`, async (c) => {
    if (!hasScope(c.get("principal"), "admin")) {
      return deny(c);
    }
    try {
      return c.json(await probeRemote(await resolveInstanceTarget(await c.req.json())));
    } catch (error) {
      return c.json({ ok: false, error: error instanceof Error ? error.message : "Invalid" });
    }
  });

  app.put(`${API_PREFIX}/instance`, async (c) => {
    if (!hasScope(c.get("principal"), "admin")) {
      return deny(c);
    }
    if (!instance || instance.mode !== "client") {
      return c.json(
        { error: { code: "WriteRejectedError", message: "This instance runs in server mode" } },
        409,
      );
    }
    if (instance.source === "platform") {
      return c.json(
        {
          error: {
            code: "WriteRejectedError",
            message: `The server is set in the ${PLATFORM_NAMES[distribution]} configuration`,
          },
        },
        409,
      );
    }
    let target;
    try {
      target = await resolveInstanceTarget(await c.req.json());
    } catch (error) {
      return c.json(
        { error: { code: "WriteRejectedError", message: (error as Error).message } },
        400,
      );
    }
    const probe = await probeRemote(target);
    if (!probe.ok) {
      return c.json(
        { error: { code: "RemoteUnavailable", message: probe.error ?? "Server check failed" } },
        400,
      );
    }
    await instance.save(target);
    return c.json(await instanceBody(true));
  });
}
