<script>
  import { onMount } from "svelte";
  import { api } from "$lib/api";
  import CopyField from "$lib/CopyField.svelte";
  import PageHeader from "$lib/PageHeader.svelte";
  import Section from "$lib/Section.svelte";
  import { instance } from "$lib/instance.svelte";
  import { THEME_LABELS } from "$lib/theme";
  import { setTheme, theme } from "$lib/theme.svelte";

  const allSections = [
    { id: "appearance", label: "Appearance" },
    { id: "network", label: "Network" },
    { id: "mcp", label: "AI access (MCP)" },
    { id: "account", label: "Account" },
    { id: "about", label: "About" },
  ];

  // MCP is served by the bridge server; client instances do not offer it.
  const nav = $derived(allSections.filter((item) => item.id !== "mcp" || instance.mode !== "client"));

  let settings = $state(null);
  let loadError = $state("");
  let now = $state(Date.now());
  let user = $state(null);
  let activeSection = $state("appearance");

  // Network form
  let bindMode = $state("local");
  let customBind = $state("");
  let port = $state(8787);
  let netBusy = $state("");
  let netMessage = $state("");
  let netKind = $state("ok");

  // MCP
  let mcpBusy = $state(false);
  let mcpMessage = $state("");

  const themeOptions = ["light", "dark", "system"];
  const bindOptions = [
    { id: "local", label: "This computer", hint: "Only reachable on 127.0.0.1" },
    { id: "lan", label: "Home network", hint: "Phones and tablets in your Wi-Fi" },
    { id: "custom", label: "Specific address", hint: "One network interface" },
  ];

  function bindFromForm() {
    if (bindMode === "local") return "127.0.0.1";
    if (bindMode === "lan") return "0.0.0.0";
    return customBind.trim();
  }

  function applyForm(value) {
    const bind = value.network.bind;
    bindMode = bind === "127.0.0.1" || bind === "localhost" ? "local" : bind === "0.0.0.0" ? "lan" : "custom";
    customBind = bindMode === "custom" ? bind : "";
    port = value.network.port;
  }

  async function load() {
    try {
      settings = await api("/api/v1/settings");
      applyForm(settings);
      loadError = "";
    } catch (error) {
      loadError = error instanceof Error ? error.message : "Could not load settings";
    }
    user = await api("/api/v1/auth/status").catch(() => null);
  }

  const formBind = $derived(bindFromForm());
  const dirty = $derived(
    Boolean(settings) && (formBind !== settings.network.bind || Number(port) !== settings.network.port),
  );
  const pendingApply = $derived(
    Boolean(settings) &&
      (settings.network.bind !== settings.network.activeBind || settings.network.port !== settings.network.activePort),
  );
  const lanUrls = $derived(
    settings && settings.network.activeBind === "0.0.0.0"
      ? settings.network.lanAddresses.map((ip) => `http://${ip}:${settings.network.activePort}`)
      : settings && !["127.0.0.1", "localhost", "::1"].includes(settings.network.activeBind)
        ? [`http://${settings.network.activeBind}:${settings.network.activePort}`]
        : [],
  );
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

  function targetOrigin(bind, targetPort) {
    const protocol = location.protocol;
    if (bind === "0.0.0.0" || bind === "::") return `${protocol}//${location.hostname}:${targetPort}`;
    if (bind === "127.0.0.1" || bind === "localhost") return `${protocol}//127.0.0.1:${targetPort}`;
    return `${protocol}//${bind.includes(":") ? `[${bind}]` : bind}:${targetPort}`;
  }

  async function applyNetwork() {
    netBusy = "apply";
    netMessage = "";
    try {
      const result = await api("/api/v1/settings/network/apply", { method: "POST" });
      const origin = targetOrigin(result.bind, result.port);
      netKind = "ok";
      netMessage = `Moving to ${origin} …`;
      const deadline = Date.now() + 15_000;
      await new Promise((resolve) => setTimeout(resolve, 800));
      while (Date.now() < deadline) {
        try {
          await fetch(`${origin}/api/v1/auth/status`, { mode: "no-cors", cache: "no-store" });
          window.location.href = `${origin}/settings`;
          return;
        } catch {
          await new Promise((resolve) => setTimeout(resolve, 700));
        }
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

  async function toggleMcp(enabled) {
    mcpBusy = true;
    mcpMessage = "";
    try {
      settings = await api("/api/v1/settings", { method: "PUT", body: JSON.stringify({ mcp: { enabled } }) });
      mcpMessage = enabled ? "Enabled" : "Disabled — clients now get HTTP 503";
    } catch (error) {
      mcpMessage = error instanceof Error ? error.message : "Save failed";
      await load();
    } finally {
      mcpBusy = false;
    }
  }

  async function logout() {
    await api("/api/v1/auth/logout", { method: "POST" }).catch(() => undefined);
    window.location.href = "/login";
  }

  function uptime(startedAt) {
    const seconds = Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 1000));
    const d = Math.floor(seconds / 86400);
    const h = Math.floor((seconds % 86400) / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    if (d) return `${d}d ${h}h`;
    if (h) return `${h}h ${m}m`;
    return `${m}m ${seconds % 60}s`;
  }

  onMount(() => {
    void load();
    const timer = setInterval(() => (now = Date.now()), 1000);
    // Highlight the sub-nav entry of the section that is in view.
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((entry) => entry.isIntersecting);
        if (visible.length) activeSection = visible[0].target.id;
      },
      { rootMargin: "-20% 0px -70% 0px" },
    );
    for (const item of nav) {
      const el = document.getElementById(item.id);
      if (el) observer.observe(el);
    }
    return () => {
      clearInterval(timer);
      observer.disconnect();
    };
  });
</script>

<PageHeader title="Settings" description="Preferences for this bridge and the device you are using." />

{#if loadError}
  <div class="banner" data-tone="danger">
    <p class="banner-text">{loadError}</p>
    <button class="btn ghost compact" onclick={load}>Retry</button>
  </div>
{/if}

<div class="with-subnav">
  <nav class="subnav" aria-label="Settings sections">
    {#each nav as item (item.id)}
      <a href={`#${item.id}`} aria-current={activeSection === item.id ? "true" : undefined}>{item.label}</a>
    {/each}
  </nav>

  <div class="sec-stack">
    <Section id="appearance" title="Appearance" description="Only affects this browser.">
      <div class="choice-cards three">
        {#each themeOptions as option (option)}
          <button type="button" class="choice" aria-pressed={theme.mode === option} onclick={() => setTheme(option)}>
            <span class="theme-swatch" data-swatch={option} aria-hidden="true"><i></i><i></i></span>
            <strong>{THEME_LABELS[option]}</strong>
          </button>
        {/each}
      </div>
    </Section>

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

    {#if instance.mode !== "client"}
    <Section
      id="mcp"
      title="AI access (MCP)"
      description="Lets assistants like Claude or Cursor read and control devices with an MCP API key."
      busy={mcpBusy}
    >
      {#snippet aside()}
        <label class="switch">
          <input
            type="checkbox"
            checked={settings?.mcp.enabled ?? true}
            disabled={!settings || mcpBusy}
            aria-label="Enable MCP endpoint"
            onchange={(event) => toggleMcp(event.currentTarget.checked)}
          />
          <span></span>
        </label>
      {/snippet}
      {#snippet footer()}
        <span class="sec-hint">{mcpMessage || "Takes effect immediately."}</span>
        <a class="btn ghost compact" href="/developer">Keys & setup</a>
      {/snippet}
    </Section>
    {/if}

    <Section id="account" title="Account" description="The administrator login for this bridge.">
      <div class="account-row">
        <span class="avatar lg" aria-hidden="true">{(user?.username ?? "?").slice(0, 1).toUpperCase()}</span>
        <div>
          <strong>{user?.username ?? "—"}</strong>
          <small class="muted">Administrator</small>
        </div>
      </div>
      {#snippet footer()}
        <span class="sec-hint">Use a password you do not use anywhere else.</span>
        <button class="btn ghost compact" onclick={logout}>Log out</button>
        <a class="btn compact" href="/account">Change password</a>
      {/snippet}
    </Section>

    <Section id="about" title="About" description="Include this when you report a problem.">
      {#if settings}
        <dl class="props">
          <div><dt>Version</dt><dd>{settings.server.version}</dd></div>
          <div><dt>Distribution</dt><dd class="cap">{settings.server.distribution}</dd></div>
          <div><dt>Uptime</dt><dd>{uptime(settings.server.startedAt)}</dd></div>
          <div><dt>Runtime</dt><dd>Node {settings.server.nodeVersion?.replace(/^v/, "")} · {settings.server.platform}</dd></div>
        </dl>
        <div class="field">
          <span>Data folder</span>
          <CopyField value={settings.server.dataDir} />
        </div>
      {/if}
      {#snippet footer()}
        <span class="sec-hint">Config, keys and the HomeKit identity live in the data folder.</span>
        <a class="btn ghost compact" href="/diagnostics">Diagnostics</a>
      {/snippet}
    </Section>
  </div>
</div>
