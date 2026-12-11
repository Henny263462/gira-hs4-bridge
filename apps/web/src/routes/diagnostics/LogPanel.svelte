<script>
  import { clock, metaText } from "./diagnostics.ts";

  const RANK = { error: 0, warn: 1, info: 2 };

  let { logs, level = $bindable("info") } = $props();

  let query = $state("");
  let expanded = $state(new Set());

  const visibleLogs = $derived.by(() => {
    const q = query.trim().toLowerCase();
    return logs.items.filter((entry) => {
      if (RANK[entry.level] > RANK[level]) return false;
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
</script>

<section class="sec log-sec" id="log">
  <div class="sec-head">
    <div>
      <h2>Server log</h2>
      <p>{logs.counts.error} errors · {logs.counts.warn} warnings · {logs.items.length} recent entries</p>
    </div>
    <div class="log-controls">
      <div class="segmented" role="group" aria-label="Log level">
        <button aria-pressed={level === "info"} onclick={() => (level = "info")}>All</button>
        <button aria-pressed={level === "warn"} onclick={() => (level = "warn")}>Warnings</button>
        <button aria-pressed={level === "error"} onclick={() => (level = "error")}>Errors</button>
      </div>
      <input class="log-search" type="search" placeholder="Filter…" bind:value={query} aria-label="Filter log" />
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
