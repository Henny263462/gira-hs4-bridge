<script>
  import { api } from "$lib/api";

  let mcp = $state(null);
  void api("/api/v1/mcp").then((value) => (mcp = value));
</script>

<section class="card stack">
  <h2>MCP Server</h2>
  {#if mcp}
    <p><span class="pill" data-live="ready">Running</span></p>
    <p>HTTP Endpoint <code>{mcp.httpUrl}</code></p>
    <p>Available tools <strong>{mcp.tools.length}</strong></p>
    <p>Authentication API Key required</p>
    <a class="btn" href="/developer/api-keys">Create MCP Key</a>
    <h3>Client example</h3>
    <pre><code>{`{
  "mcpServers": {
    "gira": {
      "command": "npx",
      "args": ["-y", "@gira-hs/mcp"],
      "env": {
        "GIRA_HS_URL": "http://127.0.0.1:8787",
        "GIRA_HS_API_KEY": "gira_…"
      }
    }
  }
}`}</code></pre>
    <p class="muted">Remote HTTP clients use Authorization: Bearer and an MCP-capable key. Secrets are never shown again after creation.</p>
  {:else}
    <p class="muted">Loading MCP status…</p>
  {/if}
</section>
