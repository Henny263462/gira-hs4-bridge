<script>
  import { instance } from "$lib/instance.svelte";
  import { onMount } from "svelte";
  import { page } from "$app/state";
  import { api } from "$lib/api";
  import CodeTabs from "$lib/CodeTabs.svelte";
  import CopyField from "$lib/CopyField.svelte";
  import Modal from "$lib/Modal.svelte";
  import PageHeader from "$lib/PageHeader.svelte";
  import { presetFor, presetOf, presets, quickstartTabs, relative } from "./developer.ts";

  let keys = $state([]);
  let loaded = $state(false);
  let mcp = $state(null);
  let sdk = $state(null);

  let createOpen = $state(false);
  let name = $state("");
  let preset = $state("automation");
  let creating = $state(false);
  let created = $state(null);
  let createError = $state("");

  let revokeTarget = $state(null);
  let revoking = $state(false);

  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const baseUrl = `${origin}/api/v1`;
  const wsUrl = origin.replace(/^http/, "ws") + "/api/v1/ws";
  const keyText = $derived(created?.token ?? "gira_…");

  const quickstart = $derived(quickstartTabs({ origin, baseUrl, wsUrl, keyText, sdk, mcp }));

  async function load() {
    keys = (await api("/api/v1/api-keys").catch(() => ({ items: [] }))).items ?? [];
    loaded = true;
  }

  function openCreate(presetId = "automation", initialName = "") {
    preset = presetOf(presetId) ? presetId : "automation";
    name = initialName;
    created = null;
    createError = "";
    createOpen = true;
  }

  async function create(event) {
    event?.preventDefault();
    createError = "";
    creating = true;
    try {
      const chosen = presetOf(preset);
      const body = await api("/api/v1/api-keys", {
        method: "POST",
        body: JSON.stringify({ name: name.trim() || chosen.name, scopes: chosen.scopes, preset }),
      });
      created = { token: body.token, name: name.trim() || chosen.name, preset };
      await load();
    } catch (err) {
      createError = err instanceof Error ? err.message : "Could not create key";
    } finally {
      creating = false;
    }
  }

  async function revoke() {
    if (!revokeTarget) return;
    revoking = true;
    try {
      await api(`/api/v1/api-keys/${encodeURIComponent(revokeTarget.id)}`, { method: "DELETE" });
      revokeTarget = null;
      await load();
    } finally {
      revoking = false;
    }
  }

  onMount(() => {
    void load();
    void api("/api/v1/mcp").then((value) => (mcp = value)).catch(() => undefined);
    void api("/api/v1/sdk").then((value) => (sdk = value)).catch(() => undefined);
    const requested = page.url.searchParams.get("new");
    if (requested) {
      openCreate(requested, page.url.searchParams.get("name") ?? "");
      history.replaceState(history.state, "", "/developer");
    }
  });
</script>

<PageHeader title="Developer" description="Build on the bridge with the REST API, live events, the TypeScript SDK or MCP.">
  {#snippet actions()}
    <a class="btn ghost compact" href="/api/v1/openapi.json" target="_blank" rel="noreferrer">OpenAPI</a>
    <button class="btn compact" onclick={() => openCreate()}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
      Create API key
    </button>
  {/snippet}
</PageHeader>

<section class="endpoint-strip">
  <div class="endpoint"><span>REST API</span><CopyField value={baseUrl} /></div>
  <div class="endpoint"><span>Live events</span><CopyField value={wsUrl} /></div>
  <div class="endpoint" id="mcp">
    <span>MCP endpoint {#if mcp}<em class="badge" data-tone={mcp.enabled ? "ok" : "idle"}>{mcp.enabled ? "On" : "Off"}</em>{/if}</span>
    <CopyField value={mcp?.httpUrl ?? `${origin}/mcp`} />
  </div>
</section>

<div class="dev-grid">
  <section class="sec">
    <div class="sec-head">
      <div>
        <h2>Quickstart</h2>
        <p>{created ? "Your new key is filled in below." : "Create a key, then paste one of these."}</p>
      </div>
    </div>
    <div class="sec-body"><CodeTabs tabs={quickstart} /></div>
  </section>

  <aside class="sec-stack">
    <section class="sec">
      <div class="sec-head"><div><h2>TypeScript SDK</h2><p>Typed client for Node.js 20+.</p></div></div>
      <div class="sec-body">
        <CopyField value={sdk?.install?.replace(/^pnpm add/, "npm install") ?? "npm install gira-hs-sdk"} />
        <ul class="api-list">
          <li><code>devices.list()</code><span>All devices with state</span></li>
          <li><code>devices.setCapability()</code><span>Switch, dim, move</span></li>
          <li><code>events.subscribe()</code><span>Live state changes</span></li>
        </ul>
      </div>
    </section>
    <section class="sec">
      <div class="sec-head"><div><h2>MCP tools</h2><p>What an assistant can do with an “AI assistant” key.</p></div></div>
      <div class="sec-body">
        {#if mcp}
          <div class="tool-chips">{#each mcp.tools as tool (tool)}<code>{tool}</code>{/each}</div>
        {:else}<p class="quiet">Loading…</p>{/if}
      </div>
      {#if mcp && !mcp.enabled}
        <div class="sec-foot"><span class="sec-hint">MCP is switched off.</span>{#if instance.mode === "client"}<span class="muted small">Use the MCP endpoint of the bridge server.</span>{:else}<a class="btn ghost compact" href="/settings#mcp">Turn on</a>{/if}</div>
      {/if}
    </section>
  </aside>
</div>

<section class="sec table-sec">
  <div class="sec-head">
    <div><h2>API keys</h2><p>Each app gets its own key so you can revoke it without affecting the others.</p></div>
    {#if keys.length}<span class="muted small">{keys.length} {keys.length === 1 ? "key" : "keys"}</span>{/if}
  </div>
  {#if !loaded}
    <div class="loading-block"><span class="spinner" aria-hidden="true"></span></div>
  {:else if !keys.length}
    <div class="empty-state">
      <strong>No API keys yet</strong>
      <p>Create one for a script, Homebridge or an AI assistant.</p>
      <button class="btn compact" onclick={() => openCreate()}>Create API key</button>
    </div>
  {:else}
    <div class="table-scroll">
      <table class="data-table keys-table">
        <thead>
          <tr><th><span>Name</span></th><th><span>Key</span></th><th><span>Access</span></th><th class="col-room"><span>Created</span></th><th><span>Last used</span></th><th></th></tr>
        </thead>
        <tbody>
          {#each keys as key (key.id)}
            {@const kind = presetFor(key.scopes)}
            <tr>
              <td><strong>{key.name}</strong></td>
              <td class="mono muted">{key.prefix}…</td>
              <td><span class="badge" data-tone={kind?.id === "full-access" ? "warn" : "idle"} title={key.scopes.join(", ")}>{kind?.name ?? "Custom"}</span></td>
              <td class="col-room muted">{new Date(key.createdAt).toLocaleDateString()}</td>
              <td class="muted">{relative(key.lastUsedAt)}</td>
              <td class="col-control"><button class="btn ghost compact danger-text" onclick={() => (revokeTarget = key)}>Revoke</button></td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</section>

<Modal
  bind:open={createOpen}
  title={created ? "Save your API key" : "Create API key"}
  description={created ? "This is the only time the full key is shown. Store it in a password manager or your app's secrets." : "Pick what the key may do. You can revoke it at any time."}
  wide={!created}
>
  {#if created}
    <div class="token-reveal">
      <CopyField value={created.token} />
    </div>
    <dl class="props two">
      <div><dt>Name</dt><dd>{created.name}</dd></div>
      <div><dt>Access</dt><dd>{presetOf(created.preset)?.name}</dd></div>
    </dl>
  {:else}
    <form id="create-key" class="stack-form" onsubmit={create}>
      <label class="field">
        <span>Name</span>
        <input bind:value={name} placeholder={`e.g. ${presetOf(preset)?.name === "AI assistant" ? "Claude Desktop" : "Living room tablet"}`} maxlength="64" />
      </label>
      <div class="field">
        <span>Access</span>
        <div class="choice-cards two" role="radiogroup" aria-label="Access">
          {#each presets as item (item.id)}
            <button type="button" class="choice" role="radio" aria-checked={preset === item.id} aria-pressed={preset === item.id} onclick={() => (preset = item.id)}>
              <strong>{item.name}</strong>
              <small>{item.summary}</small>
            </button>
          {/each}
        </div>
      </div>
      {#if createError}<p class="error">{createError}</p>{/if}
    </form>
  {/if}
  {#snippet footer()}
    {#if created}
      <button class="btn" onclick={() => (createOpen = false)}>Done</button>
    {:else}
      <button class="btn ghost" type="button" onclick={() => (createOpen = false)}>Cancel</button>
      <button class="btn" class:loading={creating} disabled={creating} type="submit" form="create-key">Create key</button>
    {/if}
  {/snippet}
</Modal>

<Modal
  open={Boolean(revokeTarget)}
  title="Revoke this key?"
  description={revokeTarget ? `Apps using “${revokeTarget.name}” (${revokeTarget.prefix}…) stop working immediately.` : ""}
  onclose={() => (revokeTarget = null)}
>
  {#snippet footer()}
    <button class="btn ghost" onclick={() => (revokeTarget = null)}>Cancel</button>
    <button class="btn danger" class:loading={revoking} disabled={revoking} onclick={revoke}>Revoke key</button>
  {/snippet}
</Modal>
