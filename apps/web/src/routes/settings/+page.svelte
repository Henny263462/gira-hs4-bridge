<script>
  import { onMount } from "svelte";
  import { api } from "$lib/api";
  import CopyField from "$lib/CopyField.svelte";
  import PageHeader from "$lib/PageHeader.svelte";
  import Section from "$lib/Section.svelte";
  import { instance } from "$lib/instance.svelte";
  import { THEME_LABELS } from "$lib/theme";
  import { setTheme, theme } from "$lib/theme.svelte";
  import { uptimeText } from "./network.ts";
  import NetworkSection from "./NetworkSection.svelte";

  const allSections = [
    { id: "appearance", label: "Appearance" },
    { id: "network", label: "Network" },
    { id: "mcp", label: "AI access (MCP)" },
    { id: "account", label: "Account" },
    { id: "about", label: "About" },
  ];

  const nav = $derived(allSections.filter((item) => item.id !== "mcp" || instance.mode !== "client"));

  let settings = $state(null);
  let loadError = $state("");
  let now = $state(Date.now());
  let user = $state(null);
  let activeSection = $state("appearance");

  let mcpBusy = $state(false);
  let mcpMessage = $state("");

  const themeOptions = ["light", "dark", "system"];
  let networkSection = $state();

  async function load() {
    try {
      settings = await api("/api/v1/settings");
      networkSection?.applyForm(settings);
      loadError = "";
    } catch (error) {
      loadError = error instanceof Error ? error.message : "Could not load settings";
    }
    user = await api("/api/v1/auth/status").catch(() => null);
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

  onMount(() => {
    void load();
    const timer = setInterval(() => (now = Date.now()), 1000);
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

    <NetworkSection bind:this={networkSection} bind:settings {loadError} />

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
          <div><dt>Uptime</dt><dd>{uptimeText(settings.server.startedAt, now)}</dd></div>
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
