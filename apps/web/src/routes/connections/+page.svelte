<script>
  import { api, ApiError } from "$lib/api";

  let editingId = $state("");
  let name = $state("Home");
  let host = $state("");
  let port = $state(443);
  let username = $state("");
  let password = $state("");
  let fingerprint = $state("");
  let useSystemCa = $state(false);
  let restEnabled = $state(false);
  let designId = $state("");
  let candidateDesignIds = $state([]);
  let message = $state("");
  let messageKind = $state("error");
  let certSubject = $state("");
  let connections = $state([]);
  let busy = $state("");
  let deletingId = $state("");
  let loaded = $state(false);

  function body() {
    return {
      id: editingId || undefined,
      name,
      host,
      port: Number(port),
      username,
      password,
      tls: {
        fingerprintSha256: fingerprint || undefined,
        useSystemCa: useSystemCa || undefined,
      },
      rest: { enabled: restEnabled },
      primary: true,
      designId: designId.trim() || undefined,
    };
  }

  function applyConnection(connection) {
    editingId = connection.id;
    name = connection.name;
    host = connection.host;
    port = connection.port;
    username = connection.username;
    fingerprint = connection.tls?.fingerprintSha256 ?? "";
    useSystemCa = Boolean(connection.tls?.useSystemCa);
    restEnabled = Boolean(connection.rest?.enabled);
    designId = connection.designId ?? "";
    password = "";
  }

  function resetForm() {
    editingId = "";
    name = "Home";
    host = "";
    port = 443;
    username = "";
    password = "";
    fingerprint = "";
    useSystemCa = false;
    restEnabled = false;
    designId = "";
    candidateDesignIds = [];
    certSubject = "";
    message = "";
  }

  function showError(error) {
    if (error instanceof ApiError && error.observedFingerprintSha256) {
      fingerprint = error.observedFingerprintSha256;
      certSubject = [error.subject, error.issuer].filter(Boolean).join(" · ");
    }
    if (error instanceof ApiError && error.candidateDesignIds?.length) {
      candidateDesignIds = error.candidateDesignIds;
    }
    messageKind = "error";
    message = error instanceof Error ? error.message : "Failed";
  }

  async function load(preferId) {
    connections = await api("/api/v1/connections");
    const selected =
      connections.find((item) => item.id === (preferId ?? editingId)) ??
      connections.find((item) => item.primary) ??
      connections[0];
    if (selected) {
      applyConnection(selected);
    } else {
      editingId = "";
    }
    loaded = true;
  }

  async function readCertificate() {
    message = "";
    certSubject = "";
    if (!host.trim()) {
      messageKind = "error";
      message = "Enter the HomeServer host first.";
      return;
    }
    busy = "probe";
    try {
      const probe = await api("/api/v1/connections/tls-probe", {
        method: "POST",
        body: JSON.stringify({ host: host.trim(), port: Number(port) || 443 }),
      });
      fingerprint = probe.fingerprintSha256;
      certSubject = [probe.subject, probe.issuer].filter(Boolean).join(" · ");
      messageKind = "ok";
      message = probe.authorized
        ? "Certificate is already trusted by Node. You can save without pinning."
        : "Certificate is not in Node’s trust store. Pin this fingerprint and save.";
    } catch (error) {
      showError(error);
    } finally {
      busy = "";
    }
  }

  function pickDesign(id) {
    designId = id;
    messageKind = "ok";
    message = `Design ${id} selected. Test or save the connection to use it.`;
  }

  async function testConnection() {
    message = "";
    busy = "test";
    try {
      const result = await api("/api/v1/connections/test", {
        method: "POST",
        body: JSON.stringify(body()),
      });
      candidateDesignIds = [];
      if (result.designId) {
        designId = result.designId;
      }
      messageKind = "ok";
      message = `Connection works${result.designId ? ` (design ${result.designId})` : ""} · ${result.deviceCount} devices, ${result.roomCount} rooms. Save to keep it.`;
    } catch (error) {
      showError(error);
    } finally {
      busy = "";
    }
  }

  async function save() {
    message = "";
    busy = "save";
    try {
      const result = await api("/api/v1/connections", {
        method: "PUT",
        body: JSON.stringify(body()),
      });
      candidateDesignIds = [];
      messageKind = "ok";
      message = "Saved and connected.";
      password = "";
      await load(result.id);
    } catch (error) {
      showError(error);
    } finally {
      busy = "";
    }
  }

  async function remove(id, label) {
    if (!confirm(`Delete connection “${label}”?`)) {
      return;
    }
    message = "";
    busy = "delete";
    deletingId = id;
    try {
      await api(`/api/v1/connections/${encodeURIComponent(id)}`, { method: "DELETE" });
      messageKind = "ok";
      message = "Connection deleted.";
      if (editingId === id) {
        editingId = "";
      }
      await load();
    } catch (error) {
      showError(error);
    } finally {
      busy = "";
      deletingId = "";
    }
  }

  void load();
</script>

<h1>Connections</h1>
<p class="lead">
  Test talks to the HomeServer without saving. Save stores the connection and keeps it connected.
  TLS stays on — pin the SHA-256 fingerprint for a self-signed HomeServer certificate.
</p>

{#if !loaded}
  <div class="loading-block" role="status">
    <span class="spinner lg" aria-hidden="true"></span>
    <span>Loading connections…</span>
  </div>
{:else}
<section class="card form-card" aria-busy={Boolean(busy)}>
  <div class="row" style="margin-bottom: 14px;">
    <button class="btn ghost" type="button" disabled={Boolean(busy)} onclick={() => resetForm()}>New connection</button>
  </div>
  <div class="field"><span>Name</span><input bind:value={name} disabled={Boolean(busy)} /></div>
  <div class="field"><span>Host</span><input bind:value={host} placeholder="192.168.1.10" disabled={Boolean(busy)} /></div>
  <div class="field"><span>Port</span><input type="number" bind:value={port} disabled={Boolean(busy)} /></div>
  <div class="field"><span>Username</span><input bind:value={username} disabled={Boolean(busy)} /></div>
  <div class="field">
    <span>Password</span>
    <input type="password" bind:value={password} placeholder={editingId ? "Leave blank to keep current" : ""} disabled={Boolean(busy)} />
  </div>
  <div class="field">
    <span>TLS SHA-256 fingerprint</span>
    <input bind:value={fingerprint} placeholder="Read certificate, then save" disabled={Boolean(busy)} />
  </div>
  {#if certSubject}<p class="muted">{certSubject}</p>{/if}
  <div class="field">
    <span>QuadClient design ID</span>
    <input bind:value={designId} placeholder="Leave empty unless several designs exist" disabled={Boolean(busy)} />
  </div>
  {#if candidateDesignIds.length}
    <p class="muted">This HomeServer has several designs. Choose the QuadClient UI you actually use:</p>
    <div class="row">
      {#each candidateDesignIds as id}
        <button class="btn ghost" type="button" disabled={Boolean(busy)} onclick={() => pickDesign(id)}>Design {id}</button>
      {/each}
    </div>
  {/if}
  <div class="field">
    <label class="muted"><input type="checkbox" bind:checked={useSystemCa} disabled={Boolean(busy)} /> Also trust OS certificate store (Windows/macOS)</label>
  </div>
  <div class="field"><span>REST v2 enrichment</span>
    <label class="muted"><input type="checkbox" bind:checked={restEnabled} disabled={Boolean(busy)} /> Enable optional IoT REST (QC stays canonical)</label>
  </div>
  <div class="row">
    <button class="btn ghost" class:loading={busy === "probe"} type="button" disabled={Boolean(busy)} onclick={() => void readCertificate()}>
      {busy === "probe" ? "Reading…" : "Read certificate"}
    </button>
    <button class="btn ghost" class:loading={busy === "test"} type="button" disabled={Boolean(busy)} onclick={() => void testConnection()}>
      {busy === "test" ? "Testing…" : "Test connection"}
    </button>
    <button class="btn" class:loading={busy === "save"} type="button" disabled={Boolean(busy)} onclick={() => void save()}>
      {busy === "save" ? "Saving…" : "Save connection"}
    </button>
  </div>
  {#if message}<p class={messageKind === "ok" ? "ok" : "error"}>{message}</p>{/if}
</section>

{#if connections.length}
  <h2>Configured</h2>
  <div class="stack">
    {#each connections as connection}
      <section class="card" class:active-card={connection.id === editingId} aria-busy={busy === "delete" && deletingId === connection.id}>
        <h3>{connection.name}</h3>
        <p class="muted">{connection.host}:{connection.port}{connection.designId ? ` · design ${connection.designId}` : ""}</p>
        <div class="row">
          <button class="btn ghost" type="button" disabled={Boolean(busy)} onclick={() => applyConnection(connection)}>Edit</button>
          <button
            class="btn danger"
            class:loading={busy === "delete" && deletingId === connection.id}
            type="button"
            disabled={Boolean(busy)}
            onclick={() => void remove(connection.id, connection.name)}
          >
            {busy === "delete" && deletingId === connection.id ? "Deleting…" : "Delete"}
          </button>
        </div>
      </section>
    {/each}
  </div>
{/if}
{/if}
