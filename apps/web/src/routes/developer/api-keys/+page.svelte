<script>
  import { api } from "$lib/api";

  const presets = [
    { id: "read-only", name: "Read Only" },
    { id: "automation", name: "Home Automation" },
    { id: "full-access", name: "Full Access" },
    { id: "mcp", name: "MCP" },
    { id: "custom", name: "Custom" },
  ];
  const allScopes = [
    "devices:read",
    "devices:write",
    "rooms:read",
    "diagnostics:read",
    "integrations:read",
    "admin",
    "mcp",
    "mcp:read",
    "mcp:write",
  ];

  let keys = $state([]);
  let name = $state("Automation");
  let preset = $state("automation");
  let scopes = $state(["devices:read", "devices:write", "rooms:read", "diagnostics:read", "integrations:read"]);
  let created = $state("");
  let error = $state("");

  async function load() {
    keys = (await api("/api/v1/api-keys")).items ?? [];
  }

  function applyPreset() {
    if (preset === "read-only") scopes = ["devices:read", "rooms:read", "diagnostics:read", "integrations:read"];
    else if (preset === "automation") scopes = ["devices:read", "devices:write", "rooms:read", "diagnostics:read", "integrations:read"];
    else if (preset === "full-access") scopes = ["admin"];
    else if (preset === "mcp") scopes = ["mcp", "mcp:read", "mcp:write", "devices:read", "devices:write", "rooms:read", "diagnostics:read", "integrations:read"];
  }

  function toggleScope(scope) {
    preset = "custom";
    scopes = scopes.includes(scope) ? scopes.filter((item) => item !== scope) : [...scopes, scope];
  }

  async function create() {
    error = "";
    created = "";
    try {
      const body = await api("/api/v1/api-keys", {
        method: "POST",
        body: JSON.stringify({ name, scopes, preset }),
      });
      created = body.token;
      name = "Automation";
      await load();
    } catch (err) {
      error = err instanceof Error ? err.message : "Create failed";
    }
  }

  async function revoke(id) {
    await api(`/api/v1/api-keys/${id}`, { method: "DELETE" });
    await load();
  }

  void load();
</script>

<section class="card stack">
  <h2>Create API key</h2>
  <p class="muted">The full token is shown only once. Afterwards you will only see a prefix.</p>
  <label class="field"><span>Name</span><input bind:value={name} /></label>
  <label class="field">
    <span>Preset</span>
    <select bind:value={preset} onchange={applyPreset}>
      {#each presets as item}
        <option value={item.id}>{item.name}</option>
      {/each}
    </select>
  </label>
  <div class="scope-list">
    {#each allScopes as scope}
      <label><input type="checkbox" checked={scopes.includes(scope)} onchange={() => toggleScope(scope)} /> {scope}</label>
    {/each}
  </div>
  <button class="btn" onclick={() => void create()}>Create key</button>
  {#if created}
    <p class="ok">Copy now: <code>{created}</code></p>
  {/if}
  {#if error}<p class="error">{error}</p>{/if}
</section>

<section class="card">
  <h2>Keys</h2>
  {#if !keys.length}
    <p class="muted">No API keys yet.</p>
  {:else}
    {#each keys as key}
      <div class="card-heading">
        <div>
          <strong>{key.name}</strong>
          <p class="muted">{key.prefix}•••••••••• · {key.scopes.join(", ")}</p>
        </div>
        <button class="btn ghost compact danger" onclick={() => void revoke(key.id)}>Revoke</button>
      </div>
    {/each}
  {/if}
</section>
