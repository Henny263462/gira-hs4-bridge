import { AuthenticationError } from "@gira-hs/model";
import type { ConnectionConfig, Device, Logger } from "@gira-hs/model";
import { HsHttpClient } from "@gira-hs/protocol";

export interface RestInfo {
  available: boolean;
  version?: string;
  deviceType?: string;
}

export interface RestFunction {
  uid: string;
  displayName?: string;
  functionType?: string;
  dataPoints: Array<{ uid: string; name?: string; canRead?: boolean; canWrite?: boolean }>;
}

export class GiraRestClient {
  constructor(
    private readonly config: ConnectionConfig,
    private readonly logger: Logger,
    private readonly http = new HsHttpClient(logger),
  ) {}

  async probe(): Promise<RestInfo> {
    try {
      const response = await this.http.request({
        host: this.config.host,
        port: this.config.port,
        path: "/api/v2/",
        tls: this.config.tls,
      });
      const parsed = JSON.parse(response.body.toString("utf8")) as Record<string, unknown>;
      return {
        available: true,
        version: asString(parsed.version ?? parsed.Version),
        deviceType: asString(parsed.deviceType ?? parsed.device_type),
      };
    } catch (error) {
      this.logger.debug("REST probe failed; QC discovery continues", {
        error: error instanceof Error ? error.message : "unknown",
      });
      return { available: false };
    }
  }

  async registerClient(clientId: string): Promise<string> {
    const response = await this.http.request({
      host: this.config.host,
      port: this.config.port,
      path: "/api/v2/clients",
      method: "POST",
      username: this.config.username,
      password: this.config.password,
      tls: this.config.tls,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client: clientId }),
    });
    const parsed = JSON.parse(response.body.toString("utf8")) as { token?: string };
    if (!parsed.token) {
      throw new AuthenticationError("REST client registration did not return a token");
    }
    return parsed.token;
  }

  async fetchUiConfig(token: string): Promise<{ uid?: string; functions: RestFunction[] }> {
    const response = await this.http.request({
      host: this.config.host,
      port: this.config.port,
      path: `/api/v2/uiconfig?expand=${encodeURIComponent("dataPointFlags,parameters,locations,trades")}&token=${encodeURIComponent(token)}`,
      tls: this.config.tls,
    });
    const parsed = JSON.parse(response.body.toString("utf8")) as {
      uid?: string;
      functions?: RestFunction[];
    };
    return { uid: parsed.uid, functions: parsed.functions ?? [] };
  }
}

export function mergeRestIntoDevices(devices: Device[], functions: RestFunction[]): Device[] {
  const byKo = new Map<string, RestFunction>();
  for (const fn of functions) {
    for (const dp of fn.dataPoints) {
      const ko = inferKoFromRestUid(dp.uid);
      if (ko) {
        byKo.set(ko, fn);
      }
    }
    const fromFn = inferDeviceIdFromRestUid(fn.uid);
    if (fromFn) {
      byKo.set(`device:${fromFn}`, fn);
    }
  }

  return devices.map((device) => {
    const match =
      device.datapointIds
        .map((id) => id.replace(/^hs:ko:/, ""))
        .map((ko) => byKo.get(ko))
        .find(Boolean) ?? byKo.get(`device:${device.definitionId}`);
    if (!match) {
      return device;
    }
    return {
      ...device,
      restFunctionId: `rest:fn:${match.uid}`,
    };
  });
}

function inferKoFromRestUid(uid: string): string | undefined {
  const match = /^a(\d+)$/.exec(uid);
  return match?.[1];
}

function inferDeviceIdFromRestUid(uid: string): string | undefined {
  const match = /^f(\d+)$/.exec(uid);
  return match?.[1];
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}
