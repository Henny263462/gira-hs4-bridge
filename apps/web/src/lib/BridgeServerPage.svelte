<script>
  import { onMount } from "svelte";
  import { api } from "$lib/api";
  import { connection, labelFor, refreshConnection, toneFor, watchConnection } from "$lib/connection.svelte";
  import CopyField from "$lib/CopyField.svelte";
  import { DISTRIBUTION_NAMES, instance as hostInstance } from "$lib/instance.svelte";
  import PageHeader from "$lib/PageHeader.svelte";
  import RemoteServerForm from "$lib/RemoteServerForm.svelte";
  import Section from "$lib/Section.svelte";

  // Client mode: this instance hosts the UI, the bridge server owns the HomeServer.
  let info = $state(null);
  let diag = $state({});
  let loading = $state(true);
  let checking = $state(false);
  let editing = $state(false);

  const platformName = $derived(DISTRIBUTION_NAMES[hostInstance.distribution] ?? hostInstance.distribution);
  const remote = $derived(info?.remote);
  const reachable = $derived(Boolean(remote?.ok));
  const tone = $derived(!info?.remoteUrl ? "idle" : reachable ? toneFor(connection.status, true) : "danger");
  const badge = $derived(
    !info?.remoteUrl ? "Not configured" : !reachable ? "Unreachable" : labelFor(connection.status, true),
  );

  async function load(probe = true) {
    checking = true;
    try {
      info = await api(`/api/v1/instance${probe ? "" : "?probe=0"}`);
      if (info.remote?.ok) diag = await api("/api/v1/diagnostics").catch(() => ({}));
    } finally {
      checking = false;
      loading = false;
    }
  }

  async function saved(next) {
    info = next;
    editing = false;
    await refreshConnection().catch(() => undefined);
    await load();
  }

  onMount(() => {
    void load();
    const stop = watchConnection();
    return stop;
  });
</script>

<PageHeader
  title="Bridge server"
  description={`This ${platformName} instance runs as a client. Devices, history and the HomeServer login live on the bridge server.`}
>
  {#snippet meta()}
    {#if !loading}<span class="badge" data-tone={tone}><span class="dot" data-tone={tone}></span>{badge}</span>{/if}
  {/snippet}
  {#snippet actions()}
    {#if info?.remoteUrl}
      <button class="btn ghost compact" class:loading={checking} disabled={checking} onclick={() => load()}>Check again</button>
      <a class="btn compact" href={info.remoteUrl} target="_blank" rel="noreferrer">Open server UI</a>
    {/if}
  {/snippet}
</PageHeader>

{#if loading}
  <div class="loading-block" role="status"><span class="spinner lg" aria-hidden="true"></span></div>
{:else}
  {#if info?.remoteUrl && remote && !remote.ok}
    <div class="banner" data-tone="danger"><p class="banner-text">{remote.error}</p></div>
  {:else if connection.lastError && reachable && tone !== "ok"}
    <div class="banner" data-tone="warn"><p class="banner-text">Server reached, but its HomeServer: {connection.lastError}</p></div>
  {/if}

  {#if info?.remoteUrl}
    <section class="prop-strip">
      <div class="prop"><span>Server</span><strong class="mono">{info.remoteUrl.replace(/^https?:\/\//, "")}</strong></div>
      <div class="prop"><span>Runs as</span><strong>{remote?.distribution ? (DISTRIBUTION_NAMES[remote.distribution] ?? remote.distribution) : "—"}{remote?.version ? ` · v${remote.version}` : ""}</strong></div>
      <div class="prop"><span>HomeServer</span><strong>{diag.homeserverVersion ?? "—"}</strong></div>
      <div class="prop"><span>Contents</span><strong>{remote?.deviceCount ?? "—"} devices · {diag.roomCount ?? "—"} rooms</strong></div>
      <div class="prop"><span>Key rights</span><strong>{remote?.ok ? (remote.admin ? "Admin" : "Read & control") : "—"}</strong></div>
    </section>
  {/if}

  <div class="detail-split aside-right">
    <Section
      title="Connection"
      description={info?.source === "platform"
        ? `Set in the ${platformName} configuration. Change it there and restart ${platformName}.`
        : "Address of the bridge server and an API key created on it."}
    >
      {#if info?.source === "platform"}
        <dl class="kv">
          <div><dt>Server address</dt><dd class="mono">{info.remoteUrl}</dd></div>
          <div><dt>API key</dt><dd>{info.apiKeyConfigured ? "Configured" : "Missing"}</dd></div>
        </dl>
      {:else if !info?.remoteUrl || editing}
        <RemoteServerForm initialUrl={info?.remoteUrl ?? ""} keySaved={info?.apiKeyConfigured} onsaved={saved} compact />
      {:else}
        <dl class="kv">
          <div><dt>Server address</dt><dd class="mono">{info.remoteUrl}</dd></div>
          <div><dt>API key</dt><dd>{info.apiKeyConfigured ? "Saved on this instance" : "Missing"}</dd></div>
        </dl>
      {/if}
      {#snippet footer()}
        <span class="sec-hint">{info?.source === "platform" ? "Managed by the platform" : "Changes are checked before saving."}</span>
        {#if info?.source !== "platform" && info?.remoteUrl}
          <button class="btn ghost compact" onclick={() => (editing = !editing)}>{editing ? "Cancel" : "Change"}</button>
        {/if}
      {/snippet}
    </Section>

    <aside class="aside-stack">
      <Section title="How client mode works">
        <ol class="setup-steps small-steps">
          <li><span class="setup-step-text"><strong>Login stays here.</strong> Users and API keys of this instance are separate from the server.</span></li>
          <li><span class="setup-step-text"><strong>Devices come from the server.</strong> Controls, rooms and history are forwarded with the API key.</span></li>
          <li><span class="setup-step-text"><strong>{platformName} gets the same devices.</strong> Hidden devices on the server stay hidden here.</span></li>
        </ol>
      </Section>
      {#if info?.remoteUrl}
        <Section title="Server address">
          <CopyField value={info.remoteUrl} />
        </Section>
      {/if}
    </aside>
  </div>
{/if}
