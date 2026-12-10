<script lang="ts">
  let { steps, current }: { steps: string[]; current: number } = $props();
</script>

<ol class="steps" aria-label="Setup progress">
  {#each steps as label, index}
    <li class:done={index < current} class:current={index === current} aria-current={index === current ? "step" : undefined}>
      <span class="steps-dot" aria-hidden="true">
        {#if index < current}
          <svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
        {:else}
          {index + 1}
        {/if}
      </span>
      <span class="steps-label">{label}</span>
    </li>
  {/each}
</ol>
