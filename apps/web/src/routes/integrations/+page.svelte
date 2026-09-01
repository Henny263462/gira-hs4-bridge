<script>
  import { api } from "$lib/api";
  import SkeletonGrid from "$lib/SkeletonGrid.svelte";

  let items = $state([]);
  let distribution = $state("");
  let headline = $state("");
  let loaded = $state(false);
  let homekit = $state(null);
  let saving = $state(false);
  let message = $state("");

  const headlines = {
    standalone: "Running as Standalone",
    homebridge: "Running inside Homebridge",
    "home-assistant": "Running inside Home Assistant",
    iobroker: "Running inside ioBroker",
  };

  async function load() {
    const value = await api("/api/v1/integrations");
    items = value.items ?? [];
    distribution = value.distribution ?? value.hostMode ?? "";
    headline = headlines[distribution] ?? `Running as ${distribution}`;
    if (distribution === "standalone") {
      homekit = await api("/api/v1/integrations/homekit");
    }
  }

  async function saveHomeKit() {
    if (!homekit) return;
    saving = true;
    message = "";
    try {
      await api("/api/v1/integrations/homekit", {
        method: "PUT",
        body: JSON.stringify({
          enabled: homekit.enabled,
          bridgeName: homekit.bridgeName,
          pin: homekit.pin,
          port: Number(homekit.port),
          advertiser: homekit.advertiser,
        }),
      });
      homekit = await api("/api/v1/integrations/homekit");
      message = "HomeKit settings saved.";
    } catch (error) {
      message = error instanceof Error ? error.message : "Save failed";
    } finally {
      saving = false;
    }
  }

  void load().finally(() => (loaded = true));
</script>

<h1>Integrations</h1>
<p class="lead">The product host stays shared. Only the active distribution and embedded integrations change.</p>

{#if !loaded}
  <SkeletonGrid />
{:else}
  {#if headline}
    <p class="muted">{headline}</p>
  {/if}

  <div class="grid">
    {#each items as item}
      <section class="card" class:active-card={item.status === "active"}>
        <div class="card-heading">
          <h2>{item.name}</h2>
          <span class="pill" data-live={item.status === "active" ? "ready" : undefined}>
            {item.status === "coming_soon" ? "Coming Soon" : item.status === "active" ? "Active" : item.status === "available" ? "Available" : "Inactive"}
          </span>
        </div>
        <p class="muted">{item.connection === "embedded" ? "Embedded" : item.connection === "api" ? "External connection supported" : item.connection}</p>
        {#if item.version}
          <p class="muted">Plugin v{item.version}</p>
        {/if}
        <p class="muted">{item.detail}</p>
      </section>
    {/each}
  </div>

  {#if homekit?.available}
    <h2>HomeKit</h2>
    <section class="card stack">
      <label class="field"><span>Enabled</span><input type="checkbox" bind:checked={homekit.enabled} /></label>
      <label class="field"><span>Bridge name</span><input bind:value={homekit.bridgeName} /></label>
      <label class="field"><span>PIN</span><input bind:value={homekit.pin} autocomplete="off" /></label>
      <label class="field"><span>Port</span><input type="number" bind:value={homekit.port} /></label>
      <label class="field">
        <span>Advertiser</span>
        <select bind:value={homekit.advertiser}>
          <option value="ciao">Ciao</option>
          <option value="bonjour">Bonjour</option>
          <option value="avahi">Avahi</option>
        </select>
      </label>
      <p class="muted">Accessories: {homekit.accessoryCount} · {homekit.status}</p>
      {#if homekit.setupUri}
        <p class="muted">Setup URI: {homekit.setupUri}</p>
      {/if}
      <div class="row">
        <button class="btn" class:loading={saving} disabled={saving} onclick={() => void saveHomeKit()}>Save HomeKit</button>
      </div>
      {#if message}<p class="ok">{message}</p>{/if}
    </section>
  {/if}
{/if}
