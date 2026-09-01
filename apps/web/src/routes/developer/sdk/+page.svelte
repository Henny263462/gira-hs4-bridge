<script>
  import { api } from "$lib/api";

  let info = $state(null);
  void api("/api/v1/sdk").then((value) => (info = value));
</script>

<section class="card stack">
  <h2>Public SDK</h2>
  {#if info}
    <p>Package <code>{info.packageName}</code></p>
    <p>Install <code>{info.install}</code></p>
    <p>API endpoint <code>/api/v1</code> with a Bearer API key.</p>
    <pre><code>{info.example}</code></pre>
    <p class="muted">See the repository documentation for the full client surface: status, host, rooms, devices, integrations, diagnostics, and events.</p>
  {:else}
    <p class="muted">Loading SDK details…</p>
  {/if}
</section>
