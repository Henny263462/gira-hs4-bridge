<script>
  import { onMount } from "svelte";
  import { THEME_LABELS } from "$lib/theme";
  import { cycleTheme, initTheme, theme } from "$lib/theme.svelte";

  let { bordered = false } = $props();

  onMount(initTheme);
</script>

<button
  type="button"
  class="icon-btn"
  class:bordered
  title={`Theme: ${THEME_LABELS[theme.mode]} (click to switch)`}
  aria-label={`Switch theme, currently ${THEME_LABELS[theme.mode]}`}
  onclick={cycleTheme}
>
  {#if theme.mode === "light"}
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </svg>
  {:else if theme.mode === "dark"}
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  {:else}
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </svg>
  {/if}
</button>
