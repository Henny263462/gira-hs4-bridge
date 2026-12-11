<script>
  import Sparkline from "$lib/Sparkline.svelte";
  import { bytes, duration } from "./diagnostics.ts";
  import ToneIcon from "./ToneIcon.svelte";

  let { overallTone, summary, total, updated, system, uptime, history } = $props();
</script>

<section class="status-hero" data-tone={overallTone}>
  <span class="status-hero-icon" aria-hidden="true"><ToneIcon tone={overallTone} /></span>
  <div class="status-hero-text">
    <h2>
      {overallTone === "ok" ? "All systems operational" : overallTone === "warn" ? "Operational, with warnings" : "Action needed"}
    </h2>
    <p>
      {summary.ok} of {total} checks passed{summary.warn ? ` · ${summary.warn} warning${summary.warn === 1 ? "" : "s"}` : ""}{summary.danger
        ? ` · ${summary.danger} problem${summary.danger === 1 ? "" : "s"}`
        : ""}
    </p>
  </div>
  <span class="status-hero-time">Updated {updated}</span>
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
