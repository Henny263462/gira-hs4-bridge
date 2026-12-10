<script lang="ts">
  import type { Snippet } from "svelte";

  // Settings card in the Vercel/GitHub style: title + one-line description,
  // body, and an optional footer bar that holds the hint and the save action.
  let {
    title,
    description = "",
    id,
    danger = false,
    busy = false,
    aside,
    children,
    footer,
  }: {
    title: string;
    description?: string;
    id?: string;
    danger?: boolean;
    busy?: boolean;
    aside?: Snippet;
    children?: Snippet;
    footer?: Snippet;
  } = $props();
</script>

<section class="sec" class:danger {id} aria-busy={busy}>
  <div class="sec-head">
    <div>
      <h2>{title}</h2>
      {#if description}<p>{description}</p>{/if}
    </div>
    {#if aside}<div class="sec-aside">{@render aside()}</div>{/if}
  </div>
  {#if children}<div class="sec-body">{@render children()}</div>{/if}
  {#if footer}<div class="sec-foot">{@render footer()}</div>{/if}
</section>
