<script>
  import { onMount } from "svelte";
  import { api } from "$lib/api";
  import { connection, refreshConnection } from "$lib/connection.svelte";
  import PageHeader from "$lib/PageHeader.svelte";
  import ComponentChecks from "./ComponentChecks.svelte";
  import { ago, buildChecks, duration, pushPoint } from "./diagnostics.ts";
  import HealthOverview from "./HealthOverview.svelte";
  import LogPanel from "./LogPanel.svelte";
  import ServerInfo from "./ServerInfo.svelte";

  const REFRESH_MS = 5000;

  let diagnostics = $state({});
  let system = $state(null);
  let logs = $state({ items: [], counts: { error: 0, warn: 0, info: 0 } });
  let loaded = $state(false);
  let loadError = $state("");
  let refreshing = $state(false);
  let autoRefresh = $state(true);
  let lastUpdated = $state(0);
  let now = $state(Date.now());
  let history = $state({ cpu: [], memory: [], lag: [] });

  let logLevel = $state("info");

  let actionBusy = $state("");
  let actionMessage = $state("");
  let actionKind = $state("ok");

  async function load() {
    refreshing = true;
    try {
      const [diag, sys, log] = await Promise.all([
        api("/api/v1/diagnostics"),
        api("/api/v1/diagnostics/system"),
        api("/api/v1/diagnostics/logs?limit=300"),
      ]);
      diagnostics = diag;
      system = sys;
      logs = log;
      const t = Date.parse(sys.now) || Date.now();
      history = {
        cpu: pushPoint(history.cpu, sys.process.cpuPercent, t),
        memory: pushPoint(history.memory, sys.process.memory.rss, t),
        lag: pushPoint(history.lag, sys.process.eventLoopLagMs, t),
      };
      lastUpdated = Date.now();
      loadError = "";
    } catch (error) {
      loadError = error instanceof Error ? error.message : String(error);
    } finally {
      refreshing = false;
      loaded = true;
    }
  }

  onMount(() => {
    void load();
    const poll = setInterval(() => {
      if (autoRefresh && document.visibilityState === "visible") void load();
    }, REFRESH_MS);
    const tick = setInterval(() => (now = Date.now()), 1000);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  });

  const uptime = $derived(system ? system.process.uptimeSeconds + Math.round((now - lastUpdated) / 1000) : 0);

  const checks = $derived(
    buildChecks(
      diagnostics,
      system,
      logs.counts,
      Boolean(connection.primaryConnectionId) || Boolean(system?.connection),
      now,
    ),
  );

  const summary = $derived({
    ok: checks.filter((c) => c.tone === "ok").length,
    warn: checks.filter((c) => c.tone === "warn").length,
    danger: checks.filter((c) => c.tone === "danger").length,
  });

  const overallTone = $derived(summary.danger ? "danger" : summary.warn ? "warn" : "ok");

  function showProblems() {
    logLevel = "warn";
    document.getElementById("log")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function run(kind, path, success) {
    actionBusy = kind;
    actionMessage = "";
    try {
      await api(path, { method: "POST" });
      actionKind = "ok";
      actionMessage = success;
      await refreshConnection();
    } catch (error) {
      actionKind = "error";
      actionMessage = error instanceof Error ? error.message : String(error);
    } finally {
      actionBusy = "";
      void load();
    }
  }

  function download() {
    const report = {
      generatedAt: new Date().toISOString(),
      checks: checks.map(({ label, tone, detail }) => ({ label, tone, detail })),
      homeserver: diagnostics,
      system,
      logs: logs.items,
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gira-hs-diagnostics-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  let copied = $state(false);
  async function copySummary() {
    const lines = [
      `Gira HomeServer bridge ${system?.server.version ?? ""} (${system?.server.distribution ?? ""})`,
      `Node ${system?.process.nodeVersion ?? "?"} · ${system?.process.platform ?? "?"} · uptime ${duration(uptime)}`,
      `HomeServer: ${diagnostics.status ?? "?"} · design ${diagnostics.designId ?? "?"} · ${diagnostics.deviceCount ?? 0} devices`,
      ...checks.map((c) => `[${c.tone.toUpperCase()}] ${c.label}: ${c.detail}`),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      copied = true;
      setTimeout(() => (copied = false), 1600);
    } catch {
      actionKind = "error";
      actionMessage = "Clipboard not available in this browser.";
    }
  }
</script>

<PageHeader title="Diagnostics" description="Health of the bridge, its HomeServer connection and the server log.">
  {#snippet actions()}
    <label class="live-toggle" title="Refresh every 5 seconds">
      <span class="switch"><input type="checkbox" bind:checked={autoRefresh} aria-label="Live refresh" /><span></span></span>
      Live
    </label>
    <button class="btn ghost compact" class:loading={refreshing} disabled={refreshing} onclick={load}>Refresh</button>
    <button class="btn ghost compact" onclick={copySummary}>{copied ? "Copied" : "Copy summary"}</button>
    <button class="btn compact" onclick={download}>Download report</button>
  {/snippet}
</PageHeader>

{#if !loaded}
  <div class="loading-block" role="status"><span class="spinner lg" aria-hidden="true"></span><span>Loading diagnostics…</span></div>
{:else}
  {#if loadError}
    <div class="banner" data-tone="danger"><p class="banner-text"><strong>Could not load diagnostics:</strong> {loadError}</p></div>
  {/if}
  {#if actionMessage}<p class={actionKind}>{actionMessage}</p>{/if}

  <HealthOverview
    {overallTone}
    {summary}
    total={checks.length}
    updated={lastUpdated ? ago(new Date(lastUpdated).toISOString(), now) : "—"}
    {system}
    {uptime}
    {history}
  />

  <div class="dev-grid">
    <ComponentChecks {checks} onshowproblems={showProblems} />
    <ServerInfo {diagnostics} {system} {now} {actionBusy} onrun={run} />
  </div>

  <LogPanel {logs} bind:level={logLevel} />

  <details class="raw-json sec">
    <summary>Raw diagnostics (JSON)</summary>
    <pre><code>{JSON.stringify({ homeserver: diagnostics, system }, null, 2)}</code></pre>
  </details>
{/if}
