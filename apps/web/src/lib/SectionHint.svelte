<script lang="ts">
  let {
    message,
    section,
    dirty = false,
    fallback,
  }: {
    message: { section: string; kind: string; text: string };
    section: string;
    dirty?: boolean;
    fallback: string;
  } = $props();
</script>

{#if message.section === section && message.text}
  <span class="sec-hint" class:error={message.kind === "error"} class:ok={message.kind === "ok"}>{message.text}</span>
{:else}
  <span class="sec-hint">{dirty ? "Unsaved changes" : fallback}</span>
{/if}
