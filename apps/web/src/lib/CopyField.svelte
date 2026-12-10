<script lang="ts">
  let { value, block = false }: { value: string; block?: boolean } = $props();
  let copied = $state(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      copied = true;
      setTimeout(() => (copied = false), 1500);
    } catch {
      /* clipboard unavailable (e.g. plain http on a phone) */
    }
  }
</script>

<div class="copy-field" class:block>
  {#if block}<pre><code>{value}</code></pre>{:else}<code>{value}</code>{/if}
  <button type="button" class="copy-btn" onclick={copy} aria-label="Copy">
    {#if copied}
      <svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
    {:else}
      <svg viewBox="0 0 24 24"><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" /></svg>
    {/if}
  </button>
</div>
