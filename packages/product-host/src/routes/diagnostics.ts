import { monitorEventLoopDelay } from "node:perf_hooks";
import {
  API_PREFIX,
  type DiagnosticsLogsResponse,
  type SystemDiagnosticsResponse,
} from "@gira-hs/api-contract";
import { deny, type App, type AppContext } from "../app-context.ts";
import { hasScope } from "../auth/scopes.ts";
import { isLoopbackBind } from "../origin.ts";

export function registerDiagnosticsRoutes(app: App, ctx: AppContext): void {
  const { bridge, stores, bind, port, version, distribution } = ctx;
  const { network, logs, webSocketClients } = ctx.options;

  const loopDelay = monitorEventLoopDelay({ resolution: 20 });
  loopDelay.enable();
  let cpuSample = { at: process.hrtime.bigint(), usage: process.cpuUsage() };

  app.get(`${API_PREFIX}/diagnostics/system`, async (c) => {
    if (!hasScope(c.get("principal"), "diagnostics:read")) {
      return deny(c);
    }
    const now = process.hrtime.bigint();
    const usage = process.cpuUsage(cpuSample.usage);
    const elapsedUs = Number(now - cpuSample.at) / 1000;
    cpuSample = { at: now, usage: process.cpuUsage() };
    const cpuPercent =
      elapsedUs > 0 ? Math.round(((usage.user + usage.system) / elapsedUs) * 1000) / 10 : 0;
    const memory = process.memoryUsage();
    const config = await stores.config.load();
    const live = network?.active() ?? { bind, port };
    const runtime = bridge.primary();
    const startedAt = network?.startedAt ?? new Date(Date.now() - process.uptime() * 1000);
    const body: SystemDiagnosticsResponse = {
      now: new Date().toISOString(),
      process: {
        startedAt: startedAt.toISOString(),
        uptimeSeconds: Math.round((Date.now() - startedAt.getTime()) / 1000),
        pid: process.pid,
        nodeVersion: process.version,
        platform: process.platform,
        arch: process.arch,
        memory: { rss: memory.rss, heapUsed: memory.heapUsed, heapTotal: memory.heapTotal },
        cpuPercent,
        eventLoopLagMs: Math.round((loopDelay.mean / 1e6) * 10) / 10,
      },
      server: {
        version,
        distribution,
        bind: live.bind,
        port: live.port,
        loopbackOnly: isLoopbackBind(live.bind),
        webSocketClients: webSocketClients?.() ?? 0,
        mcpEnabled: config.mcp?.enabled !== false,
      },
      ...(runtime
        ? {
            connection: {
              id: runtime.config.id,
              name: runtime.config.name,
              host: runtime.config.host,
              port: runtime.config.port,
              tlsPinned: Boolean(runtime.config.tls?.fingerprintSha256),
            },
          }
        : {}),
    };
    loopDelay.reset();
    return c.json(body);
  });

  app.get(`${API_PREFIX}/diagnostics/logs`, (c) => {
    if (!hasScope(c.get("principal"), "diagnostics:read")) {
      return deny(c);
    }
    const level = c.req.query("level");
    const minLevel = level === "error" || level === "warn" ? level : "info";
    const limit = Math.min(Math.max(Number(c.req.query("limit") ?? 200) || 200, 1), 500);
    const body: DiagnosticsLogsResponse = {
      items: logs?.list({ limit, minLevel }) ?? [],
      counts: logs?.counts() ?? { error: 0, warn: 0, info: 0 },
    };
    return c.json(body);
  });
}
