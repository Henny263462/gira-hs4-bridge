<script>
  import { onMount } from "svelte";
  import { page } from "$app/state";
  import { api } from "$lib/api";
  import BrandLogo from "$lib/BrandLogo.svelte";
  import PageHeader from "$lib/PageHeader.svelte";
  import HomeKitDetail from "./HomeKitDetail.svelte";
  import IntegrationGuide from "./IntegrationGuide.svelte";
  import { catalog, distributionLabels, guides, hrefFor, status } from "./integrations.ts";

  let items = $state([]);
  let distribution = $state("");
  let loaded = $state(false);
  let homekit = $state(null);
  let original = $state(null);
  let mcp = $state(null);
  let network = $state(null);

  const selectedId = $derived(page.url.searchParams.get("id") ?? "");
  const cards = $derived([
    ...items,
    ...(mcp
      ? [{ id: "mcp", name: "AI assistants", connection: "api", status: mcp.enabled ? "active" : "inactive", href: "/developer#mcp" }]
      : []),
  ]);
  const selected = $derived(cards.find((item) => item.id === selectedId));
  const origin = typeof window === "undefined" ? "" : window.location.origin;

  const loopbackOnly = $derived(
    network ? ["127.0.0.1", "localhost", "::1"].includes(network.activeBind) : false,
  );
  const reachableUrl = $derived(
    network && network.activeBind === "0.0.0.0" && network.lanAddresses[0]
      ? `http://${network.lanAddresses[0]}:${network.activePort}`
      : origin,
  );

  async function loadHomeKit() {
    const value = await api("/api/v1/integrations/homekit");
    homekit = { ...value };
    original = { ...value };
  }

  async function refreshItems() {
    items = (await api("/api/v1/integrations").catch(() => ({ items }))).items ?? items;
  }

  async function load() {
    const value = await api("/api/v1/integrations").catch(() => ({ items: [] }));
    items = value.items ?? [];
    distribution = value.distribution ?? value.hostMode ?? "";
    const jobs = [
      api("/api/v1/mcp").then((v) => (mcp = v)).catch(() => undefined),
      api("/api/v1/settings").then((v) => (network = v.network)).catch(() => undefined),
    ];
    if (distribution === "standalone") jobs.push(loadHomeKit().catch(() => undefined));
    await Promise.all(jobs);
  }

  onMount(() => {
    void load().finally(() => (loaded = true));
  });
</script>

{#if !loaded}
  <div class="loading-block" role="status"><span class="spinner lg" aria-hidden="true"></span></div>
{:else if selected && selected.id === "homekit" && homekit?.available}
  <HomeKitDetail bind:homekit {original} onreload={loadHomeKit} onsaved={refreshItems} />
{:else if selected && guides[selected.id] && selected.status !== "active"}
  <IntegrationGuide {selected} guide={guides[selected.id]} {loopbackOnly} {reachableUrl} />
{:else}
  <PageHeader title="Integrations" description="Make your HomeServer devices available in other platforms.">
    {#snippet meta()}
      {#if distribution}<span class="badge" data-tone="idle">{distributionLabels[distribution] ?? distribution}</span>{/if}
    {/snippet}
  </PageHeader>

  <div class="integ-cards">
    {#each cards as item (item.id)}
      {@const st = status(item)}
      {@const soon = item.status === "coming_soon"}
      <svelte:element this={soon ? "div" : "a"} href={soon ? undefined : hrefFor(item)} class="integ-card" class:soon>
        <div class="integ-card-top">
          <BrandLogo id={item.id} />
          <span class="badge" data-tone={st.tone}>{#if st.tone === "ok"}<span class="dot" data-tone="ok"></span>{/if}{st.label}</span>
        </div>
        <strong>{item.name}</strong>
        <p>{catalog[item.id]?.blurb ?? item.detail}</p>
        <span class="integ-card-foot">
          {#if soon}Planned{:else if item.connection === "embedded"}Built in{item.version ? ` · v${item.version}` : ""}{:else}Uses an API key{/if}
          {#if !soon}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>{/if}
        </span>
      </svelte:element>
    {/each}
  </div>
{/if}
