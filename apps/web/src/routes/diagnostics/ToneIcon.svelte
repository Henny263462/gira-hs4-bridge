<script>
  let { tone } = $props();
</script>

{#if tone === "ok"}
  <svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
{:else if tone === "warn"}
  <svg viewBox="0 0 24 24"><path d="M12 7v6M12 17v.01" /></svg>
{:else if tone === "danger"}
  <svg viewBox="0 0 24 24"><path d="M17 7 7 17M7 7l10 10" /></svg>
{:else}
  <svg viewBox="0 0 24 24"><path d="M12 11v6M12 7v.01" /></svg>
{/if}
