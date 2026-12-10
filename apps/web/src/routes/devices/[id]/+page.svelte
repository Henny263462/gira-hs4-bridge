<script lang="ts">
  import { onMount } from "svelte";
  import { page } from "$app/state";
  import { connection, labelFor } from "$lib/connection.svelte";
  import DeviceHistory from "$lib/DeviceHistory.svelte";
  import { openDeviceMenu } from "$lib/contextMenu.svelte";
  import { findDevice, home, pendingKey, roomName, setCapability, setDeviceHidden, watchHome } from "$lib/home.svelte";
  import {
    capabilityLabel,
    capabilityOf,
    capabilityValue,
    categoryOf,
    CATEGORY_LABELS,
    formatCapabilityValue,
    formatTemp,
    isActive,
    isOn,
    numericValue,
    stateText,
    temperatureOf,
    type DeviceCapability,
  } from "$lib/deviceState";
  import DeviceIcon from "$lib/DeviceIcon.svelte";

  const id = $derived(decodeURIComponent(page.params.id ?? ""));
  const device = $derived(findDevice(id));
  const hidden = $derived(Boolean(device?.hidden));
  const category = $derived(device ? categoryOf(device) : "other");
  const offline = $derived(connection.status !== "ready" || hidden);
  const rooms = $derived((device?.roomIds ?? []).filter((roomId) => home.rooms.some((room) => room.id === roomId)));

  const power = $derived(device ? capabilityOf(device, "on", "binary") : undefined);
  const brightness = $derived(device ? capabilityOf(device, "brightness") : undefined);
  const position = $derived(device ? capabilityOf(device, "position") : undefined);
  const stopCap = $derived(device ? capabilityOf(device, "tilt") : undefined);
  const target = $derived(device ? capabilityOf(device, "target_temperature") : undefined);
  const primaryIds = $derived(new Set([power, brightness, position, stopCap, target].filter(Boolean).map((cap) => cap!.id)));
  const others = $derived((device?.capabilities ?? []).filter((cap) => cap.kind !== "momentary" && cap.kind !== "tilt" && (!primaryIds.has(cap.id) || !cap.writable)));

  const busy = (cap?: DeviceCapability) => Boolean(device && cap && home.pending[pendingKey(device.id, cap.id)]);
  const value = (cap: DeviceCapability) => (device ? capabilityValue(cap, device.state) : undefined);

  let brightnessDraft = $state<number | null>(null);
  const brightnessValue = $derived(brightnessDraft ?? (brightness ? numericValue(value(brightness)) : 0));
  const targetValue = $derived(target ? numericValue(value(target), 20) : 20);

  function write(cap: DeviceCapability | undefined, next: number) {
    if (device && cap) void setCapability(device, cap, next);
  }

  function stepTarget(delta: number) {
    write(target, Math.min(35, Math.max(5, Math.round((targetValue + delta) * 2) / 2)));
  }

  onMount(() => watchHome());
</script>

{#if !home.loaded}
  <div class="loading-block" role="status"><span class="spinner lg" aria-hidden="true"></span></div>
{:else if !device}
  <div class="page-heading"><h1>Device not found</h1></div>
  <a class="btn ghost" href="/devices">All devices</a>
{:else}
  <nav class="crumbs" aria-label="Breadcrumb">
    <a href="/devices">Devices</a>
    {#each rooms as roomId (roomId)}
      <span>/</span><a href="/rooms?room={encodeURIComponent(roomId)}">{roomName(roomId)}</a>
    {/each}
  </nav>

  <div class="device-head" oncontextmenu={(event) => openDeviceMenu(event, device.id)}>
    <span class="device-head-icon" class:on={isOn(device) && category === "lights"}><DeviceIcon {device} size={24} /></span>
    <div>
      <h1>{device.name}</h1>
      <p class="muted">{CATEGORY_LABELS[category]} · {device.semanticType}</p>
    </div>
    <span class="spacer"></span>
    {#if hidden}
      <button class="btn compact" onclick={() => setDeviceHidden(device, false)}>Use again</button>
    {:else}
      <button class="btn ghost compact" onclick={() => setDeviceHidden(device, true)}>Hide device</button>
    {/if}
  </div>

  {#if hidden}
    <div class="banner" data-tone="warn">
      <p class="banner-text">This device is hidden. It is not shown in Home, Rooms or HomeKit and cannot be switched.</p>
    </div>
  {:else if offline}<p class="note warn">{labelFor(connection.status, true)}. Controls are paused.</p>{/if}
  {#if home.writeError}<p class="error">{home.writeError}</p>{/if}

  <div class="detail-grid">
    <div class="detail-main">
      <section class="card hero-control">
        <div class="hero-state">
          <span class="hero-label">{category === "climate" ? "Current" : "State"}</span>
          <span class="hero-value">{category === "climate" ? formatTemp(temperatureOf(device)) : stateText(device)}</span>
        </div>

        {#if category === "lights" && (power?.writable || brightness?.writable)}
          <div class="hero-actions">
            <button class="btn lg" class:ghost={!isOn(device)} class:loading={busy(power)} disabled={offline} onclick={() => (power?.writable ? write(power, isOn(device) ? 0 : 1) : write(brightness, isOn(device) ? 0 : 100))}>
              {isOn(device) ? "Turn off" : "Turn on"}
            </button>
          </div>
          {#if brightness?.writable}
            <label class="hero-slider">
              <span>Brightness <strong>{brightnessValue} %</strong></span>
              <input
                type="range"
                min="0"
                max="100"
                step="1"
                value={brightnessValue}
                style={`--fill-pct: ${brightnessValue}%`}
                disabled={offline}
                oninput={(event) => (brightnessDraft = Number((event.currentTarget as HTMLInputElement).value))}
                onchange={() => {
                  if (brightnessDraft !== null) write(brightness, brightnessDraft);
                  brightnessDraft = null;
                }}
              />
            </label>
          {/if}
        {:else if category === "shading" && position?.writable}
          <div class="hero-actions">
            <button class="btn lg ghost" class:active-control={value(position) !== undefined && !isActive(value(position))} disabled={offline} onclick={() => write(position, 0)}>Up</button>
            {#if stopCap?.writable}<button class="btn lg ghost" disabled={offline} class:loading={busy(stopCap)} onclick={() => write(stopCap, 1)}>Stop</button>{/if}
            <button class="btn lg ghost" class:active-control={isActive(value(position))} disabled={offline} onclick={() => write(position, 1)}>Down</button>
          </div>
        {:else if category === "climate" && target?.writable}
          <div class="hero-stepper">
            <span class="hero-label">Target</span>
            <div class="stepper">
              <button type="button" class="btn ghost lg" aria-label="Lower" disabled={offline} onclick={() => stepTarget(-0.5)}>−</button>
              <strong>{formatTemp(targetValue)}</strong>
              <button type="button" class="btn ghost lg" aria-label="Raise" disabled={offline} onclick={() => stepTarget(0.5)}>+</button>
            </div>
          </div>
        {/if}
      </section>

      {#if others.length}
        <section class="card list-card">
          <h2 class="card-title">Values</h2>
          <ul class="kv-rows">
            {#each others as cap (cap.id)}
              <li>
                <span>{capabilityLabel(cap.kind)}</span>
                <strong>{formatCapabilityValue(cap.kind, value(cap))}</strong>
                {#if cap.writable && (cap.kind === "on" || cap.kind === "binary")}
                  <label class="switch"><input type="checkbox" checked={isActive(value(cap))} disabled={offline} onchange={() => write(cap, isActive(value(cap)) ? 0 : 1)} aria-label={capabilityLabel(cap.kind)} /><span></span></label>
                {:else if cap.writable && cap.kind === "scene_recall"}
                  <button class="btn ghost compact" disabled={offline} class:loading={busy(cap)} onclick={() => write(cap, 1)}>Trigger</button>
                {/if}
              </li>
            {/each}
          </ul>
        </section>
      {/if}

      <DeviceHistory {device} />
    </div>

    <aside class="detail-side">
      <section class="card list-card">
        <h2 class="card-title">Details</h2>
        <dl class="kv">
          <div><dt>Type</dt><dd>{device.semanticType}</dd></div>
          <div><dt>Template</dt><dd class="mono">{device.templateId}</dd></div>
          <div><dt>Rooms</dt><dd>{rooms.map(roomName).join(", ") || "—"}</dd></div>
          <div><dt>ID</dt><dd class="mono">{device.id}</dd></div>
        </dl>
      </section>
      <section class="card list-card">
        <h2 class="card-title">Datapoints</h2>
        <table class="mini-table">
          <thead><tr><th>Slot</th><th>KO</th><th>Value</th><th></th></tr></thead>
          <tbody>
            {#each device.capabilities as cap (cap.id)}
              <tr>
                <td>{cap.slot ?? cap.kind}</td>
                <td class="mono">{cap.ko ?? "—"}</td>
                <td class="mono">{value(cap) ?? "—"}</td>
                <td class="muted">{cap.writable ? "RW" : "R"}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </section>
    </aside>
  </div>
{/if}
