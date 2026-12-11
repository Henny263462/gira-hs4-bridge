export type BindMode = "local" | "lan" | "custom";

export interface NetworkState {
  bind: string;
  port: number;
  activeBind: string;
  activePort: number;
  lanAddresses: string[];
}

export const bindOptions: { id: BindMode; label: string; hint: string }[] = [
  { id: "local", label: "This computer", hint: "Only reachable on 127.0.0.1" },
  { id: "lan", label: "Home network", hint: "Phones and tablets in your Wi-Fi" },
  { id: "custom", label: "Specific address", hint: "One network interface" },
];

export function bindModeOf(bind: string): BindMode {
  return bind === "127.0.0.1" || bind === "localhost"
    ? "local"
    : bind === "0.0.0.0"
      ? "lan"
      : "custom";
}

export function bindFor(mode: BindMode, customBind: string): string {
  if (mode === "local") return "127.0.0.1";
  if (mode === "lan") return "0.0.0.0";
  return customBind.trim();
}

export function reachableUrls(network: NetworkState | undefined): string[] {
  if (!network) return [];
  if (network.activeBind === "0.0.0.0") {
    return network.lanAddresses.map((ip) => `http://${ip}:${network.activePort}`);
  }
  if (!["127.0.0.1", "localhost", "::1"].includes(network.activeBind)) {
    return [`http://${network.activeBind}:${network.activePort}`];
  }
  return [];
}

export function targetOrigin(bind: string, targetPort: number): string {
  const protocol = location.protocol;
  if (bind === "0.0.0.0" || bind === "::") return `${protocol}//${location.hostname}:${targetPort}`;
  if (bind === "127.0.0.1" || bind === "localhost") return `${protocol}//127.0.0.1:${targetPort}`;
  return `${protocol}//${bind.includes(":") ? `[${bind}]` : bind}:${targetPort}`;
}

export async function waitForOrigin(origin: string, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  await new Promise((resolve) => setTimeout(resolve, 800));
  while (Date.now() < deadline) {
    try {
      await fetch(`${origin}/api/v1/auth/status`, { mode: "no-cors", cache: "no-store" });
      return true;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
  }
  return false;
}

export function uptimeText(startedAt: string, now: number): string {
  const seconds = Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 1000));
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  return `${m}m ${seconds % 60}s`;
}
