<script>
  import { connection } from "$lib/connection.svelte";
  import { ago } from "./diagnostics.ts";

  let { diagnostics, system, now, actionBusy, onrun } = $props();
</script>

<aside class="sec-stack">
  <section class="sec">
    <div class="sec-head">
      <div><h2>HomeServer</h2><p>{system?.connection ? `${system.connection.host}:${system.connection.port}` : "Not configured"}</p></div>
      <span class="pill" data-live={diagnostics.status ?? "disconnected"}>{diagnostics.status ?? "disconnected"}</span>
    </div>
    <div class="sec-body">
      <dl class="props two">
        <div><dt>Firmware</dt><dd>{diagnostics.homeserverVersion ?? "—"}</dd></div>
        <div><dt>Design</dt><dd>{diagnostics.designId ?? "—"}{diagnostics.designSource ? ` (${diagnostics.designSource})` : ""}</dd></div>
        <div><dt>Last scan</dt><dd>{ago(diagnostics.lastScanAt, now)}</dd></div>
        <div><dt>Last reconnect</dt><dd>{ago(diagnostics.lastReconnectAt, now)}</dd></div>
        <div><dt>Devices</dt><dd>{diagnostics.deviceCount ?? 0} <small class="muted">+{diagnostics.hiddenDeviceCount ?? 0} hidden</small></dd></div>
        <div><dt>Datapoints</dt><dd>{diagnostics.datapointCount ?? 0}</dd></div>
        <div><dt>Logic plugins</dt><dd>{diagnostics.pluginInstanceCount ?? 0}</dd></div>
        <div><dt>REST API</dt><dd>{diagnostics.restAvailable ? "Available" : "Not available"}</dd></div>
      </dl>
      {#if diagnostics.lastError}<p class="note warn">{diagnostics.lastError}</p>{/if}
    </div>
    <div class="sec-foot">
      <span class="sec-hint"></span>
      <button class="btn ghost compact" class:loading={actionBusy === "rescan"} disabled={Boolean(actionBusy) || !connection.primaryConnectionId} onclick={() => onrun("rescan", "/api/v1/discovery/rescan", "Project rescanned.")}>Rescan</button>
      <button class="btn compact" class:loading={actionBusy === "reconnect"} disabled={Boolean(actionBusy) || !connection.primaryConnectionId} onclick={() => onrun("reconnect", "/api/v1/connections/reconnect", "Reconnected.")}>Reconnect</button>
    </div>
  </section>

  {#if system}
    <section class="sec">
      <div class="sec-head"><div><h2>Bridge</h2><p>v{system.server.version} · {system.server.distribution}</p></div></div>
      <div class="sec-body">
        <dl class="props two">
          <div><dt>Listening</dt><dd class="mono">{system.server.bind}:{system.server.port}</dd></div>
          <div><dt>MCP</dt><dd>{system.server.mcpEnabled ? "Enabled" : "Disabled"}</dd></div>
          <div><dt>Node.js</dt><dd>{system.process.nodeVersion}</dd></div>
          <div><dt>Platform</dt><dd>{system.process.platform}/{system.process.arch} · PID {system.process.pid}</dd></div>
        </dl>
      </div>
    </section>
  {/if}
</aside>
