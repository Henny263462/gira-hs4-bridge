<script>
  import { api } from "$lib/api";
  import SkeletonGrid from "$lib/SkeletonGrid.svelte";

  let items = $state([]);
  let hostMode = $state("");
  let embedded = $state(false);
  let loaded = $state(false);

  void api("/api/v1/integrations")
    .then((value) => {
      items = value.items ?? [];
      hostMode = value.hostMode ?? "";
      embedded = Boolean(value.embeddedServer);
    })
    .finally(() => (loaded = true));
</script>

<h1>Integrations</h1>
<p class="lead">Every distribution embeds the same product host: API, authentication, and this UI.</p>

{#if !loaded}
  <SkeletonGrid />
{:else}
  {#if hostMode}
    <p class="muted">Running as <strong>{hostMode}</strong>{embedded ? " with an embedded management server." : "."}</p>
  {/if}

  <div class="grid">
    {#each items as item}
      <section class="card">
        <h2>{item.name}</h2>
        <span class="pill">{item.status === "coming_soon" ? "Coming Soon" : item.status === "active" ? "Active" : "Available"}</span>
        <p class="muted">{item.detail}</p>
      </section>
    {/each}
  </div>
{/if}
