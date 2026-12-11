<script>
  import { api } from "$lib/api";
  import BrandLogo from "$lib/BrandLogo.svelte";
  import PageHeader from "$lib/PageHeader.svelte";
  import QrCode from "$lib/QrCode.svelte";
  import Section from "$lib/Section.svelte";
  import SectionHint from "$lib/SectionHint.svelte";
  import BackLink from "./BackLink.svelte";
  import { advertisers, catalog } from "./integrations.ts";

  let { homekit = $bindable(), original, onreload, onsaved } = $props();

  let busy = $state("");
  let message = $state({ section: "", kind: "ok", text: "" });

  const fields = ["enabled", "bridgeName", "pin", "port", "advertiser"];
  const changed = (keys) => Boolean(homekit && original) && keys.some((key) => String(homekit[key]) !== String(original[key]));
  const dirty = $derived({
    bridge: changed(["enabled", "bridgeName"]),
    pairing: changed(["pin"]),
    network: changed(["port", "advertiser"]),
  });
  const pinValid = $derived(!homekit?.pin || /^\d{3}-\d{2}-\d{3}$/.test(homekit.pin));

  async function saveHomeKit(section) {
    busy = section;
    message = { section: "", kind: "ok", text: "" };
    try {
      const body = Object.fromEntries(fields.map((key) => [key, key === "port" ? Number(homekit[key]) : homekit[key]]));
      await api("/api/v1/integrations/homekit", { method: "PUT", body: JSON.stringify(body) });
      await onreload();
      message = { section, kind: "ok", text: "Saved — HomeKit restarted" };
      await onsaved();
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
</script>

{#snippet saveButtons(section, extraDisabled = false)}
  {#if dirty[section]}
    <button class="btn ghost compact" disabled={Boolean(busy)} onclick={discard}>Discard</button>
    <button class="btn compact" class:loading={busy === section} disabled={Boolean(busy) || extraDisabled} onclick={() => saveHomeKit(section)}>Save</button>
  {/if}
{/snippet}

<BackLink />
<div class="integ-detail-head">
  <BrandLogo id="homekit" size="lg" />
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
        <SectionHint {message} section="bridge" dirty={dirty.bridge} fallback={homekit.enabled ? "Visible on your network" : "Bridge is switched off"} />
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
          <SectionHint {message} section="pairing" dirty={dirty.pairing} fallback="Changing it does not unpair existing homes." />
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
        <SectionHint {message} section="network" dirty={dirty.network} fallback="Saving restarts the HomeKit bridge." />
        {@render saveButtons("network")}
      {/snippet}
    </Section>
  </div>
</div>
