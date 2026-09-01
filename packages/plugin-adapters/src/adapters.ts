import type { PluginInstance } from "@gira-hs/model";

const KNOWN_CLASSES = new Set([
  "hs_client_camera.QuadCamera",
  "hs_client_quad_diagramm.CQuadDiagramm",
  "hs_client_quad_camarchiv.CQuadCamArch",
  "hs_client_quad_weather.CQuadWeatherStation",
]);

export function inventoryPlugins(instances: PluginInstance[]): PluginInstance[] {
  return instances.map((instance) => ({
    ...instance,
    supported: KNOWN_CLASSES.has(instance.className),
  }));
}

export function assertNoPluginExecution(assembly: string | undefined): void {
  if (assembly && /\.dll$/i.test(assembly)) {
    throw new Error(`Refusing to load Gira plugin assembly ${assembly}`);
  }
}
