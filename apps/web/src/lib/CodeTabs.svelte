<script lang="ts">
  let { tabs }: { tabs: { id: string; label: string; code: string; note?: string }[] } = $props();

  let active = $state("");
  let copied = $state(false);
  const current = $derived(tabs.find((tab) => tab.id === active) ?? tabs[0]);

  async function copy() {
    if (!current) return;
    try {
      await navigator.clipboard.writeText(current.code);
      copied = true;
      setTimeout(() => (copied = false), 1500);
    } catch {
      /* clipboard unavailable on plain http */
    }
  }
</script>

<div class="code-tabs">
  <div class="code-tabs-bar">
    <div class="code-tabs-list" role="tablist">
      {#each tabs as tab (tab.id)}
        <button
          type="button"
          role="tab"
          aria-selected={current?.id === tab.id}
          onclick={() => (active = tab.id)}>{tab.label}</button
        >
      {/each}
    </div>
    <button type="button" class="copy-btn" onclick={copy} aria-label="Copy code">
      {#if copied}
        <svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
      {:else}
        <svg viewBox="0 0 24 24"
          ><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path
            d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"
          /></svg
        >
      {/if}
    </button>
  </div>
  {#if current}
    <pre role="tabpanel"><code>{current.code}</code></pre>
    {#if current.note}<p class="code-tabs-note">{current.note}</p>{/if}
  {/if}
</div>
