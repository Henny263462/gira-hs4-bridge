<script>
  let { count = 4 } = $props();
</script>

<div class="grid" aria-hidden="true">
  {#each Array(count) as _, index (index)}
    <div class="card skeleton-card">
      <div class="skeleton sk-title"></div>
      <div class="skeleton sk-line"></div>
    </div>
  {/each}
</div>
