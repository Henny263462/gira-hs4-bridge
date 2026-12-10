<script>
  import { onMount } from "svelte";
  import { api, ApiError } from "$lib/api";
  import { connection, labelFor, refreshConnection, toneFor, watchConnection } from "$lib/connection.svelte";
  import Modal from "$lib/Modal.svelte";
  import PageHeader from "$lib/PageHeader.svelte";
  import Section from "$lib/Section.svelte";

  const empty = {
    id: "",
    name: "Home",
    host: "",
    port: 443,
    username: "",
    password: "",
    fingerprint: "",
    useSystemCa: false,
    restEnabled: false,
    designId: "",
  };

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

  const ago = (value) => {
    if (!value) return "never";
    const seconds = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 1000));
    if (seconds < 60) return "just now";
    if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
    if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
    return new Date(value).toLocaleDateString();
  };

  function fromConnection(item) {
    return {
      id: item.id,
      name: item.name,
      host: item.host,
      port: item.port,
      username: item.username,
      password: "",
      fingerprint: item.tls?.fingerprintSha256 ?? "",
      useSystemCa: Boolean(item.tls?.useSystemCa),
      restEnabled: Boolean(item.rest?.enabled),
      designId: item.designId ?? "",
    };
  }

  function select(item) {
    const next = item ? fromConnection(item) : { ...empty };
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

  function body() {
    return {
      id: form.id || undefined,
      name: form.name,
      host: form.host.trim(),
      port: Number(form.port),
      username: form.username.trim(),
      password: form.password,
      tls: { fingerprintSha256: form.fingerprint || undefined, useSystemCa: form.useSystemCa || undefined },
      rest: { enabled: form.restEnabled },
      primary: true,
      designId: form.designId.trim() || undefined,
    };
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
      const result = await api("/api/v1/connections/test", { method: "POST", body: JSON.stringify(body()) });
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
      const result = await api("/api/v1/connections", { method: "PUT", body: JSON.stringify(body()) });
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

{#snippet hint(section, fallback)}
  {#if message.section === section && message.text}
    <span class="sec-hint" class:error={message.kind === "error"} class:ok={message.kind === "ok"}>{message.text}</span>
  {:else}
    <span class="sec-hint">{dirty[section] ? "Unsaved changes" : fallback}</span>
  {/if}
{/snippet}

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
        {@render hint("connection", "Test checks the login without saving.")}
        <button class="btn ghost compact" class:loading={busy === "test"} disabled={Boolean(busy) || !canSave} onclick={test}>Test</button>
        <button class="btn compact" class:loading={busy === "save-connection"} disabled={Boolean(busy) || !canSave || (!isNew && !anyDirty)} onclick={() => save("connection")}>{isNew ? "Connect" : "Save"}</button>
      {/snippet}
    </Section>

    <Section
      title="Certificate"
      description="The HomeServer uses a self-signed certificate. Pinning its fingerprint protects the login."
      busy={busy === "probe" || busy === "save-security"}
    >
      <label class="field">
        <span>SHA-256 fingerprint</span>
        <div class="input-action">
          <input class="mono" bind:value={form.fingerprint} placeholder="Read automatically on first connect" spellcheck="false" />
          <button class="btn ghost compact" class:loading={busy === "probe"} type="button" disabled={Boolean(busy)} onclick={readCertificate}>Read</button>
        </div>
      </label>
      {#if certSubject}<p class="muted small">{certSubject}</p>{/if}
      <label class="check-line">
        <input type="checkbox" bind:checked={form.useSystemCa} />
        <span><strong>Trust system certificates</strong><small>Only if the HomeServer has a certificate from a trusted authority.</small></span>
      </label>
      {#snippet footer()}
        {@render hint("security", form.fingerprint ? "Fingerprint pinned" : "Not pinned yet")}
        {#if dirty.security && !isNew}
          <button class="btn ghost compact" disabled={Boolean(busy)} onclick={discard}>Discard</button>
          <button class="btn compact" class:loading={busy === "save-security"} disabled={Boolean(busy) || !canSave} onclick={() => save("security")}>Save</button>
        {/if}
      {/snippet}
    </Section>

    <Section title="Advanced" description="Only needed for unusual projects." busy={busy === "save-advanced"}>
      <div class="form-grid">
        <label class="field"><span>Display name</span><input bind:value={form.name} /></label>
        <label class="field"><span>QuadClient design ID</span><input bind:value={form.designId} placeholder="Automatic" spellcheck="false" /></label>
      </div>
      {#if candidateDesignIds.length}
        <div class="field">
          <span>The project contains several designs — pick one</span>
          <div class="chips">
            {#each candidateDesignIds as id (id)}
              <button type="button" class="chip" aria-pressed={form.designId === id} onclick={() => (form.designId = id)}>Design {id}</button>
            {/each}
          </div>
        </div>
      {/if}
      <label class="check-line">
        <input type="checkbox" bind:checked={form.restEnabled} />
        <span><strong>REST API v2 enrichment</strong><small>Reads extra metadata if the HomeServer has the REST API enabled.</small></span>
      </label>
      {#snippet footer()}
        {@render hint("advanced", diag.designId ? `Using design ${diag.designId} (${diag.designSource ?? "auto"})` : "Defaults work for most projects.")}
        {#if dirty.advanced && !isNew}
          <button class="btn ghost compact" disabled={Boolean(busy)} onclick={discard}>Discard</button>
          <button class="btn compact" class:loading={busy === "save-advanced"} disabled={Boolean(busy) || !canSave} onclick={() => save("advanced")}>Save</button>
        {/if}
      {/snippet}
    </Section>

    {#if !isNew}
      <Section title="Remove connection" description="Devices disappear from HomeKit and every integration until you connect again." danger>
        {#snippet footer()}
          {@render hint("danger", "This cannot be undone.")}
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
