<script>
  import { onMount } from "svelte";
  import { api } from "$lib/api";
  import { connection, refreshConnection } from "$lib/connection.svelte";
  import PageHeader from "$lib/PageHeader.svelte";
  import Sparkline from "$lib/Sparkline.svelte";

  const REFRESH_MS = 5000;
  const HISTORY = 60; // 5 minutes at 5 s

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
  let logQuery = $state("");
  let expanded = $state(new Set());

  let actionBusy = $state("");
  let actionMessage = $state("");
  let actionKind = $state("ok");

  function push(list, v, t) {
    const next = [...list, { t, v }];
    return next.length > HISTORY ? next.slice(next.length - HISTORY) : next;
  }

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
        cpu: push(history.cpu, sys.process.cpuPercent, t),
        memory: push(history.memory, sys.process.memory.rss, t),
        lag: push(history.lag, sys.process.eventLoopLagMs, t),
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

  // ---- formatting ---------------------------------------------------------
  function bytes(n) {
    if (!Number.isFinite(n)) return "—";
    const units = ["B", "KB", "MB", "GB"];
    let i = 0;
    while (n >= 1024 && i < units.length - 1) {
      n /= 1024;
      i += 1;
    }
    return `${n.toFixed(i >= 2 ? 1 : 0)} ${units[i]}`;
  }

  function duration(seconds) {
    if (!Number.isFinite(seconds)) return "—";
    const d = Math.floor(seconds / 86400);
    const h = Math.floor((seconds % 86400) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    if (d) return `${d}d ${h}h`;
    if (h) return `${h}h ${m}m`;
    if (m) return `${m}m ${s}s`;
    return `${s}s`;
  }

  function ago(iso) {
    if (!iso) return "never";
    const diff = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
    if (diff < 5) return "just now";
    return `${duration(diff)} ago`;
  }

  function clock(iso) {
    return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }

  function metaText(value) {
    return typeof value === "string" ? value : JSON.stringify(value);
  }

  // ---- health checks ------------------------------------------------------
  const uptime = $derived(system ? system.process.uptimeSeconds + Math.round((now - lastUpdated) / 1000) : 0);

  const checks = $derived.by(() => {
    const d = diagnostics;
    const out = [];
    const status = d.status ?? "disconnected";
    const configured = Boolean(connection.primaryConnectionId) || Boolean(system?.connection);
    out.push({
      key: "connection",
      label: "HomeServer connection",
      tone: !configured
        ? "warn"
        : status === "ready"
          ? "ok"
          : status === "error" || status === "disconnected"
            ? "danger"
            : "warn",
      detail: !configured
        ? "No HomeServer configured yet — add a connection"
        : status === "ready"
          ? `Connected${system?.connection ? ` to ${system.connection.host}` : ""}`
          : (d.lastError ?? `Status: ${status}`),
      href: !configured ? "/welcome" : status === "ready" ? undefined : "/connections",
    });
    out.push({
      key: "scan",
      label: "Project scan",
      tone: d.lastScanAt ? "ok" : status === "ready" ? "warn" : "idle",
      detail: d.lastScanAt
        ? `${d.deviceCount ?? 0} devices in ${d.roomCount ?? 0} rooms · scanned ${ago(d.lastScanAt)}`
        : "No project loaded yet",
    });
    out.push({
      key: "templates",
      label: "Device templates",
      tone: (d.unknownTemplateCount ?? 0) === 0 ? "ok" : "warn",
      detail:
        (d.unknownTemplateCount ?? 0) === 0
          ? "All devices use a known template"
          : `${d.unknownTemplateCount} devices use an unknown template and may be incomplete`,
      href: (d.unknownTemplateCount ?? 0) > 0 ? "/devices" : undefined,
    });
    out.push({
      key: "connects",
      label: "Datapoint links",
      tone: (d.unresolvedConnectCount ?? 0) === 0 ? "ok" : "warn",
      detail:
        (d.unresolvedConnectCount ?? 0) === 0
          ? `${d.datapointCount ?? 0} datapoints resolved`
          : `${d.unresolvedConnectCount} links could not be resolved`,
    });
    if (system?.connection) {
      out.push({
        key: "tls",
        label: "TLS certificate",
        tone: system.connection.tlsPinned ? "ok" : "warn",
        detail: system.connection.tlsPinned
          ? "Fingerprint pinned — man-in-the-middle protected"
          : "Certificate not pinned — re-save the connection to pin it",
        href: system.connection.tlsPinned ? undefined : "/connections",
      });
    }
    if (system) {
      out.push({
        key: "network",
        label: "Network exposure",
        tone: system.server.loopbackOnly ? "ok" : "info",
        detail: system.server.loopbackOnly
          ? `Only this computer (${system.server.bind}:${system.server.port})`
          : `Reachable in your network on port ${system.server.port} — login required`,
        href: "/settings",
      });
      out.push({
        key: "loop",
        label: "Server responsiveness",
        tone: system.process.eventLoopLagMs < 50 ? "ok" : system.process.eventLoopLagMs < 200 ? "warn" : "danger",
        detail: `Event loop delay ${system.process.eventLoopLagMs} ms`,
      });
    }
    out.push({
      key: "errors",
      label: "Recent errors",
      tone: logs.counts.error > 0 ? "danger" : logs.counts.warn > 0 ? "warn" : "ok",
      detail:
        logs.counts.error + logs.counts.warn === 0
          ? "No warnings or errors since start"
          : `${logs.counts.error} errors · ${logs.counts.warn} warnings in the log`,
      jump: logs.counts.error + logs.counts.warn > 0,
    });
    return out;
  });

  const summary = $derived({
    ok: checks.filter((c) => c.tone === "ok").length,
    warn: checks.filter((c) => c.tone === "warn").length,
    danger: checks.filter((c) => c.tone === "danger").length,
  });

  const overallTone = $derived(summary.danger ? "danger" : summary.warn ? "warn" : "ok");

  // ---- log ----------------------------------------------------------------
  const RANK = { error: 0, warn: 1, info: 2 };
  const visibleLogs = $derived.by(() => {
    const q = logQuery.trim().toLowerCase();
    return logs.items.filter((entry) => {
      if (RANK[entry.level] > RANK[logLevel]) return false;
      if (!q) return true;
      return (
        entry.message.toLowerCase().includes(q) ||
        (entry.meta && JSON.stringify(entry.meta).toLowerCase().includes(q))
      );
    });
  });

  function toggle(id) {
    const next = new Set(expanded);
    next.has(id) ? next.delete(id) : next.add(id);
    expanded = next;
  }

  function showProblems() {
    logLevel = "warn";
    document.getElementById("log")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // ---- actions ------------------------------------------------------------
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

{#snippet toneIcon(tone)}
  {#if tone === "ok"}
    <svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
  {:else if tone === "warn"}
    <svg viewBox="0 0 24 24"><path d="M12 7v6M12 17v.01" /></svg>
  {:else if tone === "danger"}
    <svg viewBox="0 0 24 24"><path d="M17 7 7 17M7 7l10 10" /></svg>
  {:else}
    <svg viewBox="0 0 24 24"><path d="M12 11v6M12 7v.01" /></svg>
  {/if}
{/snippet}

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

  <section class="status-hero" data-tone={overallTone}>
    <span class="status-hero-icon" aria-hidden="true">{@render toneIcon(overallTone)}</span>
    <div class="status-hero-text">
      <h2>
        {overallTone === "ok" ? "All systems operational" : overallTone === "warn" ? "Operational, with warnings" : "Action needed"}
      </h2>
      <p>
        {summary.ok} of {checks.length} checks passed{summary.warn ? ` · ${summary.warn} warning${summary.warn === 1 ? "" : "s"}` : ""}{summary.danger
          ? ` · ${summary.danger} problem${summary.danger === 1 ? "" : "s"}`
          : ""}
      </p>
    </div>
    <span class="status-hero-time">Updated {lastUpdated ? ago(new Date(lastUpdated).toISOString()) : "—"}</span>
  </section>

  {#if system}
    <div class="metric-row">
      <section class="metric">
        <span class="metric-label">Uptime</span>
        <strong>{duration(uptime)}</strong>
        <span class="metric-hint">since {new Date(system.process.startedAt).toLocaleString([], { dateStyle: "short", timeStyle: "short" })} · {system.server.webSocketClients} live client{system.server.webSocketClients === 1 ? "" : "s"}</span>
      </section>
      <section class="metric">
        <span class="metric-label">CPU</span>
        <strong>{system.process.cpuPercent.toFixed(1)}%</strong>
        <Sparkline points={history.cpu} label="CPU usage" format={(v) => `${v.toFixed(1)}%`} height={36} />
      </section>
      <section class="metric">
        <span class="metric-label">Memory</span>
        <strong>{bytes(system.process.memory.rss)}</strong>
        <Sparkline points={history.memory} label="Memory" format={bytes} height={36} />
      </section>
      <section class="metric">
        <span class="metric-label">Event loop delay</span>
        <strong>{system.process.eventLoopLagMs} ms</strong>
        <Sparkline points={history.lag} label="Event loop delay" format={(v) => `${v} ms`} height={36} />
      </section>
    </div>
  {/if}

  <div class="dev-grid">
    <section class="sec">
      <div class="sec-head"><div><h2>Components</h2><p>Each check runs on every refresh.</p></div></div>
      <ul class="comp-list">
        {#each checks as check (check.key)}
          <li>
            <span class="comp-icon" data-tone={check.tone} aria-hidden="true">{@render toneIcon(check.tone)}</span>
            <div class="comp-text">
              <strong>{check.label}</strong>
              <span>{check.detail}</span>
            </div>
            <span class="comp-state" data-tone={check.tone}>
              {check.tone === "ok" ? "Operational" : check.tone === "warn" ? "Warning" : check.tone === "danger" ? "Problem" : "Info"}
            </span>
            {#if check.jump}
              <button class="btn ghost compact" onclick={showProblems}>Show</button>
            {:else if check.href}
              <a class="btn ghost compact" href={check.href}>Fix</a>
            {/if}
          </li>
        {/each}
      </ul>
    </section>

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
            <div><dt>Last scan</dt><dd>{ago(diagnostics.lastScanAt)}</dd></div>
            <div><dt>Last reconnect</dt><dd>{ago(diagnostics.lastReconnectAt)}</dd></div>
            <div><dt>Devices</dt><dd>{diagnostics.deviceCount ?? 0} <small class="muted">+{diagnostics.hiddenDeviceCount ?? 0} hidden</small></dd></div>
            <div><dt>Datapoints</dt><dd>{diagnostics.datapointCount ?? 0}</dd></div>
            <div><dt>Logic plugins</dt><dd>{diagnostics.pluginInstanceCount ?? 0}</dd></div>
            <div><dt>REST API</dt><dd>{diagnostics.restAvailable ? "Available" : "Not available"}</dd></div>
          </dl>
          {#if diagnostics.lastError}<p class="note warn">{diagnostics.lastError}</p>{/if}
        </div>
        <div class="sec-foot">
          <span class="sec-hint"></span>
          <button class="btn ghost compact" class:loading={actionBusy === "rescan"} disabled={Boolean(actionBusy) || !connection.primaryConnectionId} onclick={() => run("rescan", "/api/v1/discovery/rescan", "Project rescanned.")}>Rescan</button>
          <button class="btn compact" class:loading={actionBusy === "reconnect"} disabled={Boolean(actionBusy) || !connection.primaryConnectionId} onclick={() => run("reconnect", "/api/v1/connections/reconnect", "Reconnected.")}>Reconnect</button>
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
  </div>

  <section class="sec log-sec" id="log">
    <div class="sec-head">
      <div>
        <h2>Server log</h2>
        <p>{logs.counts.error} errors · {logs.counts.warn} warnings · {logs.items.length} recent entries</p>
      </div>
      <div class="log-controls">
        <div class="segmented" role="group" aria-label="Log level">
          <button aria-pressed={logLevel === "info"} onclick={() => (logLevel = "info")}>All</button>
          <button aria-pressed={logLevel === "warn"} onclick={() => (logLevel = "warn")}>Warnings</button>
          <button aria-pressed={logLevel === "error"} onclick={() => (logLevel = "error")}>Errors</button>
        </div>
        <input class="log-search" type="search" placeholder="Filter…" bind:value={logQuery} aria-label="Filter log" />
      </div>
    </div>
    {#if visibleLogs.length === 0}
      <p class="empty-line">{logs.items.length ? "No entries match the filter." : "No log entries yet."}</p>
    {:else}
      <ol class="log-list terminal">
        {#each visibleLogs as entry (entry.id)}
          {@const metaEntries = Object.entries(entry.meta ?? {})}
          <li data-level={entry.level}>
            <button class="log-row" onclick={() => toggle(entry.id)} aria-expanded={expanded.has(entry.id)} disabled={metaEntries.length === 0}>
              <time datetime={entry.time} title={new Date(entry.time).toLocaleString()}>{clock(entry.time)}</time>
              <span class="log-level" data-level={entry.level}>{entry.level}</span>
              <span class="log-message">{entry.message}</span>
              {#if metaEntries.length && !expanded.has(entry.id)}
                <span class="log-meta-inline">{metaEntries.slice(0, 3).map(([k, v]) => `${k}=${metaText(v)}`).join("  ")}</span>
              {/if}
            </button>
            {#if expanded.has(entry.id)}
              <dl class="log-meta">
                {#each metaEntries as [key, value] (key)}
                  <dt>{key}</dt>
                  <dd><code>{metaText(value)}</code></dd>
                {/each}
              </dl>
            {/if}
          </li>
        {/each}
      </ol>
    {/if}
  </section>

  <details class="raw-json sec">
    <summary>Raw diagnostics (JSON)</summary>
    <pre><code>{JSON.stringify({ homeserver: diagnostics, system }, null, 2)}</code></pre>
  </details>
{/if}
