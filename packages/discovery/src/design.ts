import { DiscoveryError } from "@gira-hs/model";
import type { DesignSource, Logger, TlsConfig } from "@gira-hs/model";
import { descendant, parseXml } from "@gira-hs/protocol";
import type { HsHttpClient } from "@gira-hs/protocol";

const DESIGN_PROBE_MAX = 12;

export interface DesignResolution {
  designId: string;
  source: DesignSource;
  templatesXml: string;
}

export interface DesignCache {
  designId?: string;
  source?: DesignSource;
}

interface CommonHttp {
  host: string;
  port: number;
  sessionKey: string;
  tls: TlsConfig;
}

export async function resolveDesignAndTemplates(
  http: HsHttpClient,
  common: CommonHttp,
  projectXml: string,
  logger: Logger,
  cache?: DesignCache,
): Promise<DesignResolution> {
  const candidates: Array<{ id: string; source: DesignSource }> = [];

  if (cache?.designId) {
    candidates.push({ id: cache.designId, source: "cached" });
  }

  const fromConfig = await readConfigDesign(http, common, logger);
  if (fromConfig) {
    candidates.push({ id: fromConfig, source: "config.xml" });
  }

  const fromProject = readProjectDesignHint(projectXml);
  if (fromProject) {
    candidates.push({ id: fromProject, source: "project.xml" });
  }

  const seen = new Set<string>();
  for (const candidate of candidates) {
    if (seen.has(candidate.id)) {
      continue;
    }
    seen.add(candidate.id);
    const templates = await tryTemplates(http, common, candidate.id);
    if (templates) {
      logger.info("Resolved QuadClient design", {
        designId: candidate.id,
        designSource: candidate.source,
      });
      return { designId: candidate.id, source: candidate.source, templatesXml: templates };
    }
  }

  const probed: Array<{ id: string; xml: string }> = [];
  for (let n = 1; n <= DESIGN_PROBE_MAX; n += 1) {
    const id = String(n);
    if (seen.has(id)) {
      continue;
    }
    const xml = await tryTemplates(http, common, id);
    if (xml) {
      probed.push({ id, xml });
    }
  }

  if (probed.length === 1 && probed[0]) {
    logger.info("Resolved QuadClient design via probe", { designId: probed[0].id });
    return { designId: probed[0].id, source: "probe", templatesXml: probed[0].xml };
  }

  const ids = probed.map((item) => item.id);
  throw new DiscoveryError(
    probed.length === 0
      ? "Could not locate a QuadClient design/client_templates.xml"
      : `Multiple QuadClient designs found (${ids.join(", ")}); choose one in Connections`,
    { candidateDesignIds: ids },
  );
}

async function readConfigDesign(
  http: HsHttpClient,
  common: CommonHttp,
  logger: Logger,
): Promise<string | undefined> {
  const response = await http.request({
    ...common,
    path: "/quad/client/config.xml",
    acceptMissing: true,
  });
  if (response.status !== 200) {
    return undefined;
  }
  try {
    const root = parseXml(response.body.toString("utf8"));
    const design = descendant(root, "design");
    const key = design?.attributes.key?.trim();
    return key || undefined;
  } catch (error) {
    logger.debug("config.xml design parse failed", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return undefined;
  }
}

function readProjectDesignHint(projectXml: string): string | undefined {
  try {
    const root = parseXml(projectXml);
    const direct = root.attributes.design ?? root.attributes.designId;
    if (direct?.trim()) {
      return direct.trim();
    }
    const info = descendant(root, "info");
    const fromInfo = info?.attributes.design ?? info?.attributes.designId;
    if (fromInfo?.trim()) {
      return fromInfo.trim();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

async function tryTemplates(
  http: HsHttpClient,
  common: CommonHttp,
  designId: string,
): Promise<string | undefined> {
  if (!/^[A-Za-z0-9_-]{1,16}$/.test(designId)) {
    return undefined;
  }
  const response = await http.request({
    ...common,
    path: `/quad/client/design_${designId}/client_templates.xml`,
    acceptMissing: true,
  });
  if (response.status !== 200) {
    return undefined;
  }
  const xml = response.body.toString("utf8");
  try {
    const root = parseXml(xml);
    if (root.name.toLowerCase().includes("template") || descendant(root, "template")) {
      return xml;
    }
    if (root.children.length > 0) {
      return xml;
    }
  } catch {
    return undefined;
  }
  return undefined;
}
