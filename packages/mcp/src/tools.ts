import type { ApiKeyScope } from "@gira-hs/api-contract";
import type { BridgeSource } from "@gira-hs/integration-sdk";

export const MCP_TOOL_NAMES = [
  "list_rooms",
  "list_devices",
  "get_device",
  "get_device_state",
  "set_device_capability",
  "rescan_devices",
  "get_diagnostics",
  "list_integrations",
] as const;

export type McpToolName = (typeof MCP_TOOL_NAMES)[number];

const WRITE_TOOLS = new Set<McpToolName>(["set_device_capability", "rescan_devices"]);

export function canUseMcpTool(scopes: readonly ApiKeyScope[], tool: McpToolName): boolean {
  if (scopes.includes("admin") || scopes.includes("mcp")) {
    return true;
  }
  if (WRITE_TOOLS.has(tool)) {
    return scopes.includes("mcp:write") || scopes.includes("devices:write");
  }
  return (
    scopes.includes("mcp:read") ||
    scopes.includes("devices:read") ||
    scopes.includes("rooms:read") ||
    scopes.includes("diagnostics:read") ||
    scopes.includes("integrations:read")
  );
}

export async function executeMcpTool(
  source: BridgeSource,
  tool: McpToolName,
  args: Record<string, unknown>,
  extra?: {
    diagnostics?: () => unknown;
    integrations?: () => unknown;
    rescan?: () => Promise<void>;
  },
): Promise<unknown> {
  switch (tool) {
    case "list_rooms":
      return source.getRooms();
    case "list_devices": {
      let devices = await source.getDevices();
      if (typeof args.room_id === "string") {
        devices = devices.filter((device) => device.roomIds.includes(args.room_id as string));
      }
      if (typeof args.semantic_type === "string") {
        devices = devices.filter((device) => device.semanticType === args.semantic_type);
      }
      return devices;
    }
    case "get_device": {
      if (typeof args.device_id !== "string") {
        throw new Error("device_id is required");
      }
      const device = await source.getDevice(args.device_id);
      if (!device) {
        throw new Error(`Device ${args.device_id} not found`);
      }
      return device;
    }
    case "get_device_state": {
      if (typeof args.device_id !== "string") {
        throw new Error("device_id is required");
      }
      return source.getState(args.device_id);
    }
    case "set_device_capability": {
      if (typeof args.device_id !== "string" || typeof args.capability !== "string") {
        throw new Error("device_id and capability are required");
      }
      const device = await source.getDevice(args.device_id);
      const capability = device?.capabilities.find(
        (item) => item.id === args.capability || item.kind === args.capability,
      );
      if (!device || !capability) {
        throw new Error("Unknown device or capability");
      }
      if (!capability.writable) {
        throw new Error(`Capability ${capability.id} is not writable`);
      }
      await source.setCapability(args.device_id, args.capability, args.value);
      return { ok: true };
    }
    case "rescan_devices":
      if (!extra?.rescan) {
        throw new Error("Rescan is not available on this source");
      }
      await extra.rescan();
      return { ok: true };
    case "get_diagnostics":
      return extra?.diagnostics?.() ?? { status: "unknown" };
    case "list_integrations":
      return extra?.integrations?.() ?? [];
  }
}
