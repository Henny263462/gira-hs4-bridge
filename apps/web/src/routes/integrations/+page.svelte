<script>
  import { onMount } from "svelte";
  import { page } from "$app/state";
  import { api } from "$lib/api";
  import BrandLogo from "$lib/BrandLogo.svelte";
  import CodeTabs from "$lib/CodeTabs.svelte";
  import CopyField from "$lib/CopyField.svelte";
  import PageHeader from "$lib/PageHeader.svelte";
  import QrCode from "$lib/QrCode.svelte";
  import Section from "$lib/Section.svelte";

  // Short, user-facing copy per integration. The API's `detail` is technical.
  const catalog = {
    homekit: { blurb: "Control HomeServer devices in Apple Home and with Siri." },
    homebridge: { blurb: "Add the devices to an existing Homebridge installation." },
    "home-assistant": { blurb: "Native integration for Home Assistant." },
    iobroker: { blurb: "Adapter for ioBroker automations." },
    mcp: { blurb: "Let Claude, Cursor and other assistants read and switch devices." },
  };

  const distributionLabels = {
    standalone: "Standalone",
    homebridge: "Homebridge plugin",
    "home-assistant": "Home Assistant",
    iobroker: "ioBroker",
  };

  const advertisers = [
    ["ciao", "Ciao", "Built in, works everywhere"],
    ["bonjour", "Bonjour", "Apple mDNS service"],
    ["avahi", "Avahi", "Linux system daemon"],
  ];

  let items = $state([]);
  let distribution = $state("");
  let loaded = $state(false);
  let homekit = $state(null);
  let original = $state(null);
  let mcp = $state(null);
  let network = $state(null);
  let busy = $state("");
  let message = $state({ section: "", kind: "ok", text: "" });

  const selectedId = $derived(page.url.searchParams.get("id") ?? "");
  const cards = $derived([
    ...items,
    ...(mcp
      ? [{ id: "mcp", name: "AI assistants", connection: "api", status: mcp.enabled ? "active" : "inactive", href: "/developer#mcp" }]
      : []),
  ]);
  const selected = $derived(cards.find((item) => item.id === selectedId));
  const origin = typeof window === "undefined" ? "" : window.location.origin;

  const fields = ["enabled", "bridgeName", "pin", "port", "advertiser"];
  const changed = (keys) => Boolean(homekit && original) && keys.some((key) => String(homekit[key]) !== String(original[key]));
  const dirty = $derived({
    bridge: changed(["enabled", "bridgeName"]),
    pairing: changed(["pin"]),
    network: changed(["port", "advertiser"]),
  });
  const pinValid = $derived(!homekit?.pin || /^\d{3}-\d{2}-\d{3}$/.test(homekit.pin));
  const loopbackOnly = $derived(
    network ? ["127.0.0.1", "localhost", "::1"].includes(network.activeBind) : false,
  );
  const reachableUrl = $derived(
    network && network.activeBind === "0.0.0.0" && network.lanAddresses[0]
      ? `http://${network.lanAddresses[0]}:${network.activePort}`
      : origin,
  );

  function status(item) {
    if (item.status === "active") return { tone: "ok", label: "Active" };
    if (item.status === "available") return { tone: "idle", label: "Available" };
    if (item.status === "coming_soon") return { tone: "idle", label: "Coming soon" };
    return { tone: "idle", label: "Off" };
  }

  function hrefFor(item) {
    return item.href ?? `/integrations?id=${encodeURIComponent(item.id)}`;
  }

  async function loadHomeKit() {
    const value = await api("/api/v1/integrations/homekit");
    homekit = { ...value };
    original = { ...value };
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

  async function saveHomeKit(section) {
    busy = section;
    message = { section: "", kind: "ok", text: "" };
    try {
      const body = Object.fromEntries(fields.map((key) => [key, key === "port" ? Number(homekit[key]) : homekit[key]]));
      await api("/api/v1/integrations/homekit", { method: "PUT", body: JSON.stringify(body) });
      await loadHomeKit();
      message = { section, kind: "ok", text: "Saved — HomeKit restarted" };
      items = (await api("/api/v1/integrations").catch(() => ({ items }))).items ?? items;
    } catch (error) {
      message = { section, kind: "error", text: error instanceof Error ? error.message : "Save failed" };
    } finally {
      busy = "";
    }
  }

  function discard() {
    homekit = { ...original };
    message = { section: "", kind: "ok", text: "" };
  }

  // Platform plugins in client mode: they host their own web UI and use this
  // bridge as server. Admin keys let their UI change settings here too.
  const json = (value) => JSON.stringify(value, null, 2);
  const guides = {
    homebridge: {
      intro: "The Homebridge plugin hosts its own web UI and takes the devices from this bridge.",
      preset: "full-access",
      keyHint: "Use “Admin” access so the plugin’s web UI can also hide devices and change settings here.",
      installTitle: "Install the plugin",
      install: "In the Homebridge UI open <em>Plugins</em> and search for <code>homebridge-gira-hs</code>, or run:",
      installCommand: "npm install -g homebridge-gira-hs",
      configTitle: "Choose client mode",
      configHint: "In the plugin settings pick <em>Client</em>, or paste this into the <code>platforms</code> list.",
      config: (url) => [
        {
          id: "json",
          label: "config.json",
          code: json({ platform: "GiraHomeServer", name: "Gira HomeServer", mode: "client", client: { url, apiKey: "gira_…" } }),
        },
      ],
      finishTitle: "Restart Homebridge",
      finish: "Devices appear within a few seconds. Hidden devices are left out.",
      serverNote: "In server mode the plugin connects to the HomeServer itself and does not need this bridge.",
    },
    iobroker: {
      intro: "The ioBroker adapter hosts its own web UI and mirrors the devices from this bridge as states.",
      preset: "full-access",
      keyHint: "Use “Admin” access so the adapter’s web UI can also hide devices and change settings here.",
      installTitle: "Install the adapter",
      install: "In ioBroker Admin open <em>Adapters</em> and install <code>gira-hs</code>, or run on the ioBroker host:",
      installCommand: "iobroker add gira-hs",
      configTitle: "Choose client mode",
      configHint: "Open the instance settings, pick <em>Client</em> and enter address and key:",
      config: (url) => [
        { id: "cfg", label: "Instance settings", code: json({ mode: "client", serverUrl: url, serverApiKey: "gira_…" }) },
      ],
      finishTitle: "Save and start",
      finish: "States appear under gira-hs.0.devices. Writing a state switches the device.",
      serverNote: "In server mode the adapter connects to the HomeServer itself and does not need this bridge.",
    },
    "home-assistant": {
      intro: "Use the add-on as client (own web UI), or add just the integration for entities in Home Assistant.",
      preset: "full-access",
      keyHint: "Use “Admin” for the add-on. The integration alone works with “Automation” access.",
      installTitle: "Install add-on and integration",
      install: "Add the Gira repository under <em>Settings → Add-ons → Add-on store → Repositories</em>, install <em>Gira HomeServer Bridge</em>, and copy <code>custom_components/gira_hs</code> into your config folder (or use HACS).",
      installCommand: "",
      configTitle: "Configure",
      configHint: "Add-on options for client mode, and the values the integration asks for under <em>Settings → Devices & services → Add integration → Gira HomeServer</em>:",
      config: (url) => [
        { id: "addon", label: "Add-on options", code: `mode: client\nserver_url: ${url}\nserver_api_key: gira_…` },
        { id: "integration", label: "Integration", code: json({ url, api_key: "gira_…" }) },
      ],
      finishTitle: "Start and check",
      finish: "Lights, covers, climate, sensors and scenes show up as entities and update live.",
      serverNote: "In server mode the add-on connects to the HomeServer itself; point the integration at the add-on instead.",
    },
  };

  onMount(() => {
    void load().finally(() => (loaded = true));
  });
</script>

{#snippet logo(id, size = "")}
  <BrandLogo {id} {size} />
{/snippet}

{#snippet hint(section, fallback)}
  {#if message.section === section && message.text}
    <span class="sec-hint" class:error={message.kind === "error"} class:ok={message.kind === "ok"}>{message.text}</span>
  {:else}
    <span class="sec-hint">{dirty[section] ? "Unsaved changes" : fallback}</span>
  {/if}
{/snippet}

{#snippet saveButtons(section, extraDisabled = false)}
  {#if dirty[section]}
    <button class="btn ghost compact" disabled={Boolean(busy)} onclick={discard}>Discard</button>
    <button class="btn compact" class:loading={busy === section} disabled={Boolean(busy) || extraDisabled} onclick={() => saveHomeKit(section)}>Save</button>
  {/if}
{/snippet}

{#if !loaded}
  <div class="loading-block" role="status"><span class="spinner lg" aria-hidden="true"></span></div>
{:else if selected && selected.id === "homekit" && homekit?.available}
  <a class="back-link" href="/integrations">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg> Integrations
  </a>
  <div class="integ-detail-head">
    {@render logo("homekit", "lg")}
    <PageHeader title="HomeKit" description={catalog.homekit.blurb}>
      {#snippet meta()}<span class="badge" data-tone={homekit.status === "active" ? "ok" : "idle"}>{homekit.status === "active" ? "Active" : "Off"}</span>{/snippet}
    </PageHeader>
  </div>

  <div class="detail-split">
    <aside class="pair-card">
      <div class="pair-qr" class:off={homekit.status !== "active"}>
        {#if homekit.setupUri && homekit.status === "active"}
          <QrCode value={homekit.setupUri} label="HomeKit setup code" />
        {:else}
          <div class="pair-qr-empty">{homekit.enabled ? "Starting…" : "HomeKit is off"}</div>
        {/if}
      </div>
      <div class="pair-pin">
        <span>Setup code</span>
        <strong>{homekit.pin ?? "•••-••-•••"}</strong>
      </div>
      <ol class="num-steps">
        <li>Open the <strong>Home</strong> app on your iPhone or iPad.</li>
        <li>Tap <strong>+</strong> → <strong>Add Accessory</strong>.</li>
        <li>Scan the code, or choose “More options” and enter the setup code.</li>
      </ol>
      <dl class="props two">
        <div><dt>Accessories</dt><dd>{homekit.accessoryCount}</dd></div>
        <div><dt>Bridge port</dt><dd>{original?.port}</dd></div>
      </dl>
    </aside>

    <div class="sec-stack">
      <Section title="Bridge" description="How the bridge appears in the Home app." busy={busy === "bridge"}>
        {#snippet aside()}
          <label class="switch"><input type="checkbox" bind:checked={homekit.enabled} aria-label="HomeKit enabled" /><span></span></label>
        {/snippet}
        <label class="field">
          <span>Name</span>
          <input bind:value={homekit.bridgeName} maxlength="64" />
        </label>
        {#snippet footer()}
          {@render hint("bridge", homekit.enabled ? "Visible on your network" : "Bridge is switched off")}
          {@render saveButtons("bridge", !homekit.bridgeName?.trim())}
        {/snippet}
      </Section>

      <Section title="Setup code" description="Eight digits the Home app asks for when pairing." busy={busy === "pairing"}>
        <label class="field narrow">
          <span>Code</span>
          <input class="mono" bind:value={homekit.pin} placeholder="123-45-678" autocomplete="off" spellcheck="false" aria-invalid={!pinValid} />
        </label>
        {#snippet footer()}
          {#if !pinValid}
            <span class="sec-hint error">Use the format 123-45-678</span>
          {:else}
            {@render hint("pairing", "Changing it does not unpair existing homes.")}
          {/if}
          {@render saveButtons("pairing", !pinValid)}
        {/snippet}
      </Section>

      <Section title="Network" description="Change only if another HomeKit bridge already uses this port." busy={busy === "network"}>
        <label class="field narrow">
          <span>Port</span>
          <input type="number" min="1" max="65535" bind:value={homekit.port} />
        </label>
        <div class="field">
          <span>mDNS advertiser</span>
          <div class="choice-cards three">
            {#each advertisers as [value, label, note] (value)}
              <button type="button" class="choice" aria-pressed={homekit.advertiser === value} onclick={() => (homekit.advertiser = value)}>
                <strong>{label}</strong><small>{note}</small>
              </button>
            {/each}
          </div>
        </div>
        {#snippet footer()}
          {@render hint("network", "Saving restarts the HomeKit bridge.")}
          {@render saveButtons("network")}
        {/snippet}
      </Section>
    </div>
  </div>
{:else if selected && guides[selected.id] && selected.status !== "active"}
  {@const guide = guides[selected.id]}
  <a class="back-link" href="/integrations">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg> Integrations
  </a>
  <div class="integ-detail-head">
    {@render logo(selected.id, "lg")}
    <PageHeader title={selected.name} description={catalog[selected.id]?.blurb}>
      {#snippet meta()}<span class="badge" data-tone="idle">Available</span>{/snippet}
    </PageHeader>
  </div>

  {#if loopbackOnly}
    <div class="banner" data-tone="warn">
      <p class="banner-text">The bridge only listens on this computer. If {selected.name} runs on another device, switch Network to “Home network” first.</p>
      <a class="btn ghost compact" href="/settings#network">Network settings</a>
    </div>
  {/if}

  <div class="detail-split aside-right">
    <section class="sec">
      <div class="sec-head"><div><h2>Use this bridge as server</h2><p>{guide.intro}</p></div></div>
      <ol class="setup-steps">
        <li>
          <div class="setup-step-text">
            <strong>Create an API key</strong>
            <p>{guide.keyHint}</p>
          </div>
          <a class="btn compact" href={`/developer?new=${guide.preset}&name=${encodeURIComponent(selected.name)}`}>Create key</a>
        </li>
        <li>
          <div class="setup-step-text">
            <strong>{guide.installTitle}</strong>
            <p>{@html guide.install}</p>
            {#if guide.installCommand}<CopyField value={guide.installCommand} />{/if}
          </div>
        </li>
        <li>
          <div class="setup-step-text">
            <strong>{guide.configTitle}</strong>
            <p>{@html guide.configHint}</p>
            <CodeTabs tabs={guide.config(reachableUrl)} />
          </div>
        </li>
        <li>
          <div class="setup-step-text">
            <strong>{guide.finishTitle}</strong>
            <p>{guide.finish}</p>
          </div>
        </li>
      </ol>
    </section>
    <aside class="sec-stack">
      <section class="sec">
        <div class="sec-head"><div><h2>Connection details</h2></div></div>
        <div class="sec-body">
          <div class="field"><span>Server address</span><CopyField value={reachableUrl} /></div>
          <dl class="props two">
            <div><dt>Mode on {selected.name}</dt><dd>Client</dd></div>
            <div><dt>Key access</dt><dd>{guide.preset === "full-access" ? "Admin" : "Automation"}</dd></div>
          </dl>
        </div>
      </section>
      <section class="sec">
        <div class="sec-head">
          <div>
            <h2>Server or client?</h2>
            <p>{guide.serverNote}</p>
          </div>
        </div>
      </section>
    </aside>
  </div>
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
          {@render logo(item.id)}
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
