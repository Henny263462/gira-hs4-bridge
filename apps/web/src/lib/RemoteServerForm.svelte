<script>
  import { api } from "$lib/api";

  // Address + API key of the bridge server a client instance forwards to.
  // Used by the welcome wizard and the "Bridge server" page.
  let { initialUrl = "", keySaved = false, onsaved, compact = false } = $props();

  let url = $state(initialUrl);
  let apiKey = $state("");
  let busy = $state("");
  let result = $state(null);
  let error = $state("");

  const canSubmit = $derived(url.trim() && (apiKey.trim() || keySaved));

  const body = () => JSON.stringify({ url: url.trim(), apiKey: apiKey.trim() || undefined });

  async function test() {
    busy = "test";
    error = "";
    result = null;
    try {
      result = await api("/api/v1/instance/test", { method: "POST", body: body() });
      if (!result.ok) error = result.error ?? "Check failed";
    } catch (err) {
      error = err instanceof Error ? err.message : "Check failed";
    } finally {
      busy = "";
    }
  }

  async function save() {
    busy = "save";
    error = "";
    try {
      const saved = await api("/api/v1/instance", { method: "PUT", body: body() });
      apiKey = "";
      result = saved.remote ?? null;
      onsaved?.(saved);
    } catch (err) {
      error = err instanceof Error ? err.message : "Saving failed";
    } finally {
      busy = "";
    }
  }
</script>

<form
  class="remote-form"
  class:compact
  onsubmit={(event) => {
    event.preventDefault();
    void save();
  }}
>
  <label class="field">
    <span>Server address</span>
    <input
      bind:value={url}
      placeholder="http://192.168.1.20:8787"
      inputmode="url"
      spellcheck="false"
      autocomplete="off"
      required
    />
  </label>
  <label class="field">
    <span>API key</span>
    <input
      type="password"
      class="mono"
      bind:value={apiKey}
      placeholder={keySaved ? "Saved – leave empty to keep" : "gira_…"}
      autocomplete="off"
      spellcheck="false"
    />
    <small class="muted">On the server: Developer → API keys → New key → preset “Admin”.</small>
  </label>

  {#if result?.ok}
    <p class="remote-result ok">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
      Reached {result.distribution ? `Gira Bridge (${result.distribution})` : "the bridge"} ·
      {result.deviceCount ?? 0} devices{result.admin ? "" : " · key without admin rights, settings stay read-only"}
    </p>
  {/if}
  {#if error}<p class="error">{error}</p>{/if}

  <div class="remote-actions">
    <button type="button" class="btn ghost" class:compact class:loading={busy === "test"} disabled={Boolean(busy) || !canSubmit} onclick={test}>Test</button>
    <button type="submit" class="btn" class:compact class:loading={busy === "save"} disabled={Boolean(busy) || !canSubmit}>Connect</button>
  </div>
</form>

<style>
  .remote-form {
    display: grid;
    gap: 0.9rem;
  }
  .remote-form small {
    display: block;
    margin-top: 0.3rem;
    font-size: 0.78rem;
  }
  .remote-actions {
    display: flex;
    gap: 0.5rem;
    justify-content: flex-end;
  }
  .remote-form:not(.compact) .remote-actions .btn[type="submit"] {
    flex: 1;
  }
  .remote-result {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    margin: 0;
    font-size: 0.85rem;
    color: rgb(var(--ok));
  }
  .remote-result svg {
    width: 1rem;
    height: 1rem;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.2;
  }
</style>
