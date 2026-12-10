<script lang="ts">
  import type { Snippet } from "svelte";

  let {
    title,
    description = "",
    actions,
    meta,
  }: { title: string; description?: string; actions?: Snippet; meta?: Snippet } = $props();
</script>

<header class="ph">
  <div class="ph-text">
    <div class="ph-title">
      <h1>{title}</h1>
      {#if meta}{@render meta()}{/if}
    </div>
    {#if description}<p>{description}</p>{/if}
  </div>
  {#if actions}<div class="ph-actions">{@render actions()}</div>{/if}
</header>
