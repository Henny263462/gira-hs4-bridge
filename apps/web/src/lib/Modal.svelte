<script lang="ts">
  import type { Snippet } from "svelte";

  let {
    open = $bindable(false),
    title,
    description = "",
    wide = false,
    children,
    footer,
    onclose,
  }: {
    open?: boolean;
    title: string;
    description?: string;
    wide?: boolean;
    children?: Snippet;
    footer?: Snippet;
    onclose?: () => void;
  } = $props();

  let dialog: HTMLDialogElement | undefined = $state();

  $effect(() => {
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  });

  function handleClose() {
    open = false;
    onclose?.();
  }
</script>

<dialog
  bind:this={dialog}
  class="modal"
  class:wide
  onclose={handleClose}
  onclick={(event) => {
    if (event.target === dialog) open = false;
  }}
>
  <div class="modal-panel">
    <header class="modal-head">
      <div>
        <h2>{title}</h2>
        {#if description}<p>{description}</p>{/if}
      </div>
      <button type="button" class="icon-btn" aria-label="Close" onclick={() => (open = false)}>
        <svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12" /></svg>
      </button>
    </header>
    {#if children}<div class="modal-body">{@render children()}</div>{/if}
    {#if footer}<footer class="modal-foot">{@render footer()}</footer>{/if}
  </div>
</dialog>
