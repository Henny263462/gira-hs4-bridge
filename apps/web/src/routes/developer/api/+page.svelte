<script>
  import { api } from "$lib/api";

  let host = $state(null);
  let status = $state(null);

  void Promise.all([api("/api/v1/host"), api("/api/v1/status")]).then(([hostValue, statusValue]) => {
    host = hostValue;
    status = statusValue;
  });
</script>

<section class="card stack">
  <h2>Public API</h2>
  <p>Base URL <code>http://127.0.0.1:8787</code></p>
  <p>API Version <code>{status?.apiVersion ?? "v1"}</code></p>
  <p>Authentication Session cookie for this UI. Bearer API key for SDK, MCP, and external integrations.</p>
  <p>WebSocket URL <code>ws://127.0.0.1:8787/api/v1/ws</code></p>
  {#if host}
    <p class="muted">Distribution {host.distribution} · management {host.managementEnabled ? "enabled" : "disabled"}</p>
  {/if}
  <p><a href="/api/v1/openapi.json">OpenAPI schema</a></p>
</section>
