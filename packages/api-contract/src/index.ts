import type { Diagnostics } from "@gira-hs/model";

export { API_PREFIX, API_VERSION, MCP_HTTP_PATH } from "./constants.ts";
export * from "./instance.ts";
export * from "./auth.ts";
export * from "./host.ts";
export * from "./settings.ts";
export * from "./devices.ts";
export * from "./activity.ts";
export * from "./connections.ts";
export * from "./ws.ts";

export type { Diagnostics };
export { OPENAPI_DOCUMENT } from "./openapi.ts";
