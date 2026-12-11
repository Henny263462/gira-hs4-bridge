<script>
  import { api } from "$lib/api";
  import Section from "$lib/Section.svelte";
  import { bindFor, bindModeOf, bindOptions, reachableUrls, targetOrigin, waitForOrigin } from "./network.ts";

  let { settings = $bindable(), loadError } = $props();

  let bindMode = $state("local");
  let customBind = $state("");
  let port = $state(8787);
  let netBusy = $state("");
  let netMessage = $state("");
  let netKind = $state("ok");

  export function applyForm(value) {
    const bind = value.network.bind;
    bindMode = bindModeOf(bind);
    customBind = bindMode === "custom" ? bind : "";
    port = value.network.port;
  }

  const formBind = $derived(bindFor(bindMode, customBind));
  const dirty = $derived(
    Boolean(settings) && (formBind !== settings.network.bind || Number(port) !== settings.network.port),
  );
  const pendingApply = $derived(
    Boolean(settings) &&
      (settings.network.bind !== settings.network.activeBind || settings.network.port !== settings.network.activePort),
  );
  const lanUrls = $derived(reachableUrls(settings?.network));
  const loopbackFromRemote = $derived(
    formBind === "127.0.0.1" && !["127.0.0.1", "localhost", "[::1]"].includes(location.hostname),
  );
  const portValid = $derived(Number.isInteger(Number(port)) && Number(port) >= 1 && Number(port) <= 65535);

  function resetNetwork() {
    if (settings) applyForm(settings);
    netMessage = "";
  }

  async function saveNetwork() {
    netBusy = "save";
    netMessage = "";
    try {
      settings = await api("/api/v1/settings", {
        method: "PUT",
        body: JSON.stringify({ network: { bind: formBind, port: Number(port) } }),
      });
      applyForm(settings);
      netKind = "ok";
      netMessage = "Saved. Apply it now or on the next restart.";
    } catch (error) {
      netKind = "error";
      netMessage = error instanceof Error ? error.message : "Save failed";
    } finally {
      netBusy = "";
    }
  }

  async function applyNetwork() {
    netBusy = "apply";
    netMessage = "";
    try {
      const result = await api("/api/v1/settings/network/apply", { method: "POST" });
      const origin = targetOrigin(result.bind, result.port);
      netKind = "ok";
      netMessage = `Moving to ${origin} …`;
      if (await waitForOrigin(origin, 15_000)) {
        window.location.href = `${origin}/settings`;
        return;
      }
      netKind = "error";
      netMessage = `No answer on ${origin}. An invalid address is rolled back automatically — reload this page.`;
    } catch (error) {
      netKind = "error";
      netMessage = error instanceof Error ? error.message : "Apply failed";
    } finally {
      netBusy = "";
    }
  }
</script>

<Section
  id="network"
  title="Network"
  description="Where the web interface and API listen. Use “Home network” to open it from your phone."
  busy={Boolean(netBusy)}
>
  {#if settings}
    <div class="choice-cards three" role="radiogroup" aria-label="Listen on">
      {#each bindOptions as option (option.id)}
        <button
          type="button"
          class="choice"
          role="radio"
          aria-checked={bindMode === option.id}
          aria-pressed={bindMode === option.id}
          onclick={() => (bindMode = option.id)}
        >
          <strong>{option.label}</strong>
          <small>{option.hint}</small>
        </button>
      {/each}
    </div>
    <div class="form-grid">
      {#if bindMode === "custom"}
        <label class="field">
          <span>IP address</span>
          <input
            bind:value={customBind}
            placeholder={settings.network.lanAddresses[0] ?? "192.168.1.20"}
            spellcheck="false"
          />
        </label>
      {/if}
      <label class="field">
        <span>Port</span>
        <input type="number" min="1" max="65535" bind:value={port} />
      </label>
    </div>
    <div class="field">
      <span>Currently reachable at</span>
      <div class="url-chips">
        <code>http://127.0.0.1:{settings.network.activePort}</code>
        {#each lanUrls as url (url)}<a href={url}><code>{url}</code></a>{/each}
      </div>
    </div>
    {#if settings.network.sources.bind === "env" || settings.network.sources.port === "env"}
      <p class="note warn">GIRA_HS_BIND / GIRA_HS_HTTP_PORT override this on the next start.</p>
    {/if}
    {#if loopbackFromRemote}
      <p class="note warn">You are on another device — it loses access once this is applied.</p>
    {/if}
    {#if settings.network.lastError}
      <p class="note warn">Last change was rolled back: {settings.network.lastError}</p>
    {/if}
  {:else if !loadError}
    <div class="loading-block"><span class="spinner" aria-hidden="true"></span></div>
  {/if}
  {#snippet footer()}
    <span class="sec-hint" class:error={netKind === "error" && netMessage}>
      {netMessage || (dirty ? "Unsaved changes" : pendingApply ? "Saved, not applied yet" : "Changes take effect after Apply")}
    </span>
    {#if dirty}
      <button class="btn ghost compact" disabled={Boolean(netBusy)} onclick={resetNetwork}>Discard</button>
      <button
        class="btn compact"
        class:loading={netBusy === "save"}
        disabled={Boolean(netBusy) || !portValid || (bindMode === "custom" && !customBind.trim())}
        onclick={saveNetwork}>Save</button
      >
    {:else}
      <button
        class="btn compact"
        class:loading={netBusy === "apply"}
        disabled={Boolean(netBusy) || !pendingApply}
        onclick={applyNetwork}>Apply now</button
      >
    {/if}
  {/snippet}
</Section>
