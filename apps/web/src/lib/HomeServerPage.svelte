<script>
  import { onMount } from "svelte";
  import { api, ApiError } from "$lib/api";
  import { connection, labelFor, refreshConnection, toneFor, watchConnection } from "$lib/connection.svelte";
  import Modal from "$lib/Modal.svelte";
  import PageHeader from "$lib/PageHeader.svelte";
  import Section from "$lib/Section.svelte";
  import SectionHint from "$lib/SectionHint.svelte";
  import HomeServerAdvanced from "./HomeServerAdvanced.svelte";
  import HomeServerCertificate from "./HomeServerCertificate.svelte";
  import { connectionBody, emptyForm as empty, formFromConnection, scanAgo as ago } from "./homeServerForm.ts";

  let connections = $state([]);
  let loaded = $state(false);
  let form = $state({ ...empty });
  let original = $state({ ...empty });
  let diag = $state({});

  let busy = $state("");
  let message = $state({ section: "", kind: "ok", text: "" });
  let certSubject = $state("");
  let candidateDesignIds = $state([]);
  let confirmDelete = $state(false);
  let action = $state("");
  let actionMessage = $state("");

  const primary = $derived(connections.find((item) => item.primary) ?? connections[0]);
  const tone = $derived(toneFor(connection.status, Boolean(primary)));
  const isNew = $derived(!form.id);

  const changed = (keys) => keys.some((key) => String(form[key]) !== String(original[key]));
  const dirty = $derived({
    connection: changed(["host", "port", "username", "password"]),
    security: changed(["fingerprint", "useSystemCa"]),
    advanced: changed(["name", "designId", "restEnabled"]),
  });
  const anyDirty = $derived(dirty.connection || dirty.security || dirty.advanced);
  const canSave = $derived(
    form.host.trim() && form.username.trim() && (form.id || form.password) && Number(form.port) > 0,
  );

  function select(item) {
    const next = item ? formFromConnection(item) : { ...empty };
    form = { ...next };
    original = { ...next };
    certSubject = "";
    candidateDesignIds = [];
    message = { section: "", kind: "ok", text: "" };
  }

  function discard() {
    form = { ...original };
    message = { section: "", kind: "ok", text: "" };
  }

  function fail(section, error) {
    if (error instanceof ApiError && error.observedFingerprintSha256) {
      form.fingerprint = error.observedFingerprintSha256;
      certSubject = [error.subject, error.issuer].filter(Boolean).join(" · ");
      section = "security";
    }
    if (error instanceof ApiError && error.candidateDesignIds?.length) {
      candidateDesignIds = error.candidateDesignIds;
      section = "advanced";
    }
    message = { section, kind: "error", text: error instanceof Error ? error.message : "Failed" };
  }

  async function load(preferId) {
    connections = await api("/api/v1/connections").catch(() => []);
    const selected =
      connections.find((item) => item.id === (preferId ?? form.id)) ??
      connections.find((item) => item.primary) ??
      connections[0];
    select(selected);
    loaded = true;
  }

  async function loadDiagnostics() {
    diag = await api("/api/v1/diagnostics").catch(() => ({}));
  }

  async function test() {
    busy = "test";
    message = { section: "", kind: "ok", text: "" };
    try {
      const result = await api("/api/v1/connections/test", { method: "POST", body: JSON.stringify(connectionBody(form)) });
      candidateDesignIds = [];
      if (result.designId) form.designId = result.designId;
      message = {
        section: "connection",
        kind: "ok",
        text: `Connection works — ${result.deviceCount} devices in ${result.roomCount} rooms`,
      };
    } catch (error) {
      fail("connection", error);
    } finally {
      busy = "";
    }
  }

  async function save(section) {
    busy = `save-${section}`;
    message = { section: "", kind: "ok", text: "" };
    try {
      const result = await api("/api/v1/connections", { method: "PUT", body: JSON.stringify(connectionBody(form)) });
      await load(result.id);
      message = { section, kind: "ok", text: "Saved and connected" };
      void loadDiagnostics();
    } catch (error) {
      fail(section, error);
    } finally {
      busy = "";
    }
  }

  async function readCertificate() {
    if (!form.host.trim()) {
      message = { section: "security", kind: "error", text: "Enter the address first" };
      return;
    }
    busy = "probe";
    message = { section: "", kind: "ok", text: "" };
    try {
      const probe = await api("/api/v1/connections/tls-probe", {
        method: "POST",
        body: JSON.stringify({ host: form.host.trim(), port: Number(form.port) || 443 }),
      });
      form.fingerprint = probe.fingerprintSha256;
      certSubject = [probe.subject, probe.issuer].filter(Boolean).join(" · ");
      message = {
        section: "security",
        kind: "ok",
        text: probe.authorized ? "Certificate is trusted by the system" : "Fingerprint read — save to pin it",
      };
    } catch (error) {
      fail("security", error);
    } finally {
      busy = "";
    }
  }

  async function remove() {
    busy = "delete";
    try {
      await api(`/api/v1/connections/${encodeURIComponent(form.id)}`, { method: "DELETE" });
      confirmDelete = false;
      await load("");
      await refreshConnection().catch(() => undefined);
    } catch (error) {
      confirmDelete = false;
      fail("danger", error);
    } finally {
      busy = "";
    }
  }

  async function run(kind) {
    action = kind;
    actionMessage = "";
    try {
      if (kind === "reconnect") await api("/api/v1/connections/reconnect", { method: "POST" });
      else await api("/api/v1/discovery/rescan", { method: "POST" });
      actionMessage = kind === "reconnect" ? "Reconnected" : "Project rescanned";
    } catch (error) {
      actionMessage = error instanceof Error ? error.message : "Failed";
    } finally {
      action = "";
      await Promise.all([refreshConnection().catch(() => undefined), loadDiagnostics()]);
      setTimeout(() => (actionMessage = ""), 4000);
    }
  }

  onMount(() => {
    void load();
    void loadDiagnostics();
    const stop = watchConnection();
    const timer = setInterval(() => void loadDiagnostics(), 15_000);
    return () => {
      stop();
      clearInterval(timer);
    };
  });
</script>

<PageHeader
  title="HomeServer"
  description={isNew ? "Connect the bridge to your Gira HomeServer 4." : "Connection, certificate and project of your Gira HomeServer."}
>
  {#snippet meta()}
    {#if primary}<span class="badge" data-tone={tone}><span class="dot" data-tone={tone}></span>{labelFor(connection.status, true)}</span>{/if}
  {/snippet}
  {#snippet actions()}
    {#if actionMessage}<span class="muted small">{actionMessage}</span>{/if}
    {#if primary}
      <button class="btn ghost compact" class:loading={action === "rescan"} disabled={Boolean(action) || tone !== "ok"} onclick={() => run("rescan")}>Rescan project</button>
      <button class="btn compact" class:loading={action === "reconnect"} disabled={Boolean(action)} onclick={() => run("reconnect")}>Reconnect</button>
    {:else}
      <a class="btn ghost compact" href="/welcome">Setup wizard</a>
    {/if}
  {/snippet}
</PageHeader>

{#if !loaded}
  <div class="loading-block" role="status"><span class="spinner lg" aria-hidden="true"></span></div>
{:else}
  {#if primary}
    {#if connection.lastError && tone !== "ok"}
      <div class="banner" data-tone="danger"><p class="banner-text">{connection.lastError}</p></div>
    {/if}
    <section class="prop-strip">
      <div class="prop"><span>Address</span><strong class="mono">{primary.host}:{primary.port}</strong></div>
      <div class="prop"><span>Firmware</span><strong>{diag.homeserverVersion ?? "—"}</strong></div>
      <div class="prop"><span>Project</span><strong class="mono">{diag.projectId ?? "—"}</strong></div>
      <div class="prop"><span>Contents</span><strong>{diag.deviceCount ?? "—"} devices · {diag.roomCount ?? "—"} rooms</strong></div>
      <div class="prop"><span>Datapoints</span><strong>{diag.datapointCount ?? "—"}</strong></div>
      <div class="prop"><span>Last scan</span><strong>{ago(diag.lastScanAt)}</strong></div>
    </section>
  {/if}

  {#if connections.length > 1}
    <div class="chips" role="group" aria-label="Connections">
      {#each connections as item (item.id)}
        <button type="button" class="chip" aria-pressed={item.id === form.id} onclick={() => select(item)}>{item.name} · {item.host}</button>
      {/each}
    </div>
  {/if}

  <div class="sec-grid">
    <Section
      title={isNew ? "New connection" : "Connection"}
      description="Address and login of a HomeServer user with access to the QuadClient."
      busy={busy === "test" || busy === "save-connection"}
    >
      <div class="form-grid">
        <label class="field span-2"><span>Address</span><input bind:value={form.host} placeholder="192.168.1.10" spellcheck="false" autocomplete="off" /></label>
        <label class="field"><span>Port</span><input type="number" min="1" max="65535" bind:value={form.port} /></label>
        <label class="field span-2"><span>Username</span><input bind:value={form.username} autocomplete="off" spellcheck="false" /></label>
        <label class="field">
          <span>Password</span>
          <input type="password" bind:value={form.password} autocomplete="new-password" placeholder={isNew ? "" : "Unchanged"} />
        </label>
      </div>
      {#snippet footer()}
        <SectionHint {message} section="connection" dirty={dirty.connection} fallback="Test checks the login without saving." />
        <button class="btn ghost compact" class:loading={busy === "test"} disabled={Boolean(busy) || !canSave} onclick={test}>Test</button>
        <button class="btn compact" class:loading={busy === "save-connection"} disabled={Boolean(busy) || !canSave || (!isNew && !anyDirty)} onclick={() => save("connection")}>{isNew ? "Connect" : "Save"}</button>
      {/snippet}
    </Section>

    <HomeServerCertificate
      bind:form
      {busy}
      {message}
      dirty={dirty.security}
      {isNew}
      {canSave}
      {certSubject}
      onread={readCertificate}
      onsave={save}
      ondiscard={discard}
    />

    <HomeServerAdvanced
      bind:form
      {busy}
      {message}
      dirty={dirty.advanced}
      {isNew}
      {canSave}
      {candidateDesignIds}
      {diag}
      onsave={save}
      ondiscard={discard}
    />

    {#if !isNew}
      <Section title="Remove connection" description="Devices disappear from HomeKit and every integration until you connect again." danger>
        {#snippet footer()}
          <SectionHint {message} section="danger" fallback="This cannot be undone." />
          <button class="btn danger compact" onclick={() => (confirmDelete = true)}>Remove…</button>
        {/snippet}
      </Section>
    {/if}
  </div>
{/if}

<Modal bind:open={confirmDelete} title="Remove this connection?" description={`“${form.name}” at ${form.host}. You can add it again later.`}>
  {#snippet footer()}
    <button class="btn ghost" onclick={() => (confirmDelete = false)}>Cancel</button>
    <button class="btn danger" class:loading={busy === "delete"} disabled={busy === "delete"} onclick={remove}>Remove</button>
  {/snippet}
</Modal>
