import { API_PREFIX, type ActivityKind } from "@gira-hs/api-contract";
import { ACTIVITY_KINDS } from "../activity.ts";
import { deny, type App, type AppContext } from "../app-context.ts";
import { hasScope } from "../auth/scopes.ts";

export function registerActivityRoutes(app: App, ctx: AppContext): void {
  const { activity } = ctx.options;

  app.get(`${API_PREFIX}/activity`, (c) => {
    if (!hasScope(c.get("principal"), "devices:read")) {
      return deny(c);
    }
    if (!activity) {
      return c.json({ error: { code: "NotAvailable", message: "Activity history is off" } }, 404);
    }
    const time = (value: string | undefined) => {
      const parsed = value ? Date.parse(value) : Number.NaN;
      return Number.isFinite(parsed) ? parsed : undefined;
    };
    const kinds = (c.req.query("kinds") ?? "")
      .split(",")
      .filter((kind): kind is ActivityKind => (ACTIVITY_KINDS as string[]).includes(kind));
    const number = (value: string | undefined) =>
      value !== undefined && Number.isFinite(Number(value)) ? Number(value) : undefined;
    return c.json(
      activity.query({
        since: time(c.req.query("since")),
        until: time(c.req.query("until")),
        deviceId: c.req.query("deviceId") || undefined,
        roomId: c.req.query("roomId") || undefined,
        q: c.req.query("q") || undefined,
        kinds,
        before: number(c.req.query("before")),
        limit: number(c.req.query("limit")),
        bucketMs: Math.max(60_000, number(c.req.query("bucketMs")) ?? 600_000),
      }),
    );
  });
}
