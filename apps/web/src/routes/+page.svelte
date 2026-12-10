<script>
  import { onMount } from "svelte";
  import { api } from "$lib/api";
  import { changeText, fetchActivity, KIND_LABELS } from "$lib/activity";
  import { connection, labelFor, refreshConnection, toneFor } from "$lib/connection.svelte";
  import { connectEvents } from "$lib/ws";
  import { home, setCapability, watchHome } from "$lib/home.svelte";
  import {
    capabilityOf,
    categoryOf,
    formatTemp,
    isOn,
    temperatureOf,
  } from "$lib/deviceState";
  import HistoryChart from "$lib/HistoryChart.svelte";
  import DeviceTile from "$lib/DeviceTile.svelte";
  import Logo from "$lib/Logo.svelte";
  import SkeletonGrid from "$lib/SkeletonGrid.svelte";

  let reconnecting = $state(false);
  let reconnectError = $state("");
  let switchingOff = $state(false);
  let tick = $state(0);
  let feed = $state(null);
  let recent = $state([]);

  const hasConnection = $derived(Boolean(connection.primaryConnectionId));
  const tone = $derived(toneFor(connection.status, hasConnection));
  const devices = $derived(home.devices);

  const lights = $derived(devices.filter((device) => categoryOf(device) === "lights"));
  const lightsOn = $derived(lights.filter(isOn));
  const shading = $derived(devices.filter((device) => categoryOf(device) === "shading"));
  const shadingDown = $derived(shading.filter(isOn));
  const openings = $derived(devices.filter((device) => capabilityOf(device, "contact")));
  const open = $derived(openings.filter(isOn));
  const temps = $derived(devices.map(temperatureOf).filter((value) => value !== undefined));
  const avgTemp = $derived(temps.length ? temps.reduce((a, b) => a + b, 0) / temps.length : undefined);

  const active = $derived([...lightsOn, ...open]);

  const floorName = (id) => home.floors.find((floor) => floor.id === id)?.name ?? "";

  const roomCards = $derived(
    home.rooms.map((room) => {
      const inRoom = devices.filter((device) => device.roomIds?.includes(room.id));
      const roomTemps = inRoom.map(temperatureOf).filter((value) => value !== undefined);
      return {
        ...room,
        count: inRoom.length,
        lightsOn: inRoom.filter((device) => categoryOf(device) === "lights" && isOn(device)).length,
        open: inRoom.filter((device) => capabilityOf(device, "contact") && isOn(device)).length,
        temp: roomTemps.length ? roomTemps.reduce((a, b) => a + b, 0) / roomTemps.length : undefined,
      };
    }),
  );

  const timeAgo = (iso) => {
    const seconds = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
    if (seconds < 60) return "now";
    if (seconds < 3600) return `${Math.floor(seconds / 60)} min`;
    return `${Math.floor(seconds / 3600)} h`;
  };

  async function loadFeed() {
    // Status changes and commands; measurements would drown out the rest.
    feed = await fetchActivity({ kinds: ["state", "command"], limit: 8, bucketMs: 1_800_000 }).catch(() => null);
    recent = feed?.items ?? [];
  }

  async function allLightsOff() {
    switchingOff = true;
    try {
      await Promise.all(
        lightsOn.map((device) => {
          const power = capabilityOf(device, "on", "binary");
          const dim = capabilityOf(device, "brightness");
          if (power?.writable) return setCapability(device, power, 0);
          if (dim?.writable) return setCapability(device, dim, 0);
          return undefined;
        }),
      );
    } finally {
      switchingOff = false;
    }
  }

  async function reconnect() {
    reconnecting = true;
    reconnectError = "";
    try {
      await api("/api/v1/connections/reconnect", { method: "POST" });
    } catch (error) {
      reconnectError = error instanceof Error ? error.message : "Reconnect failed";
    } finally {
      reconnecting = false;
      await refreshConnection().catch(() => undefined);
    }
  }

  function hint(message) {
    if (!message) return "";
    if (/HTTP 403/.test(message)) return "Check the QuadClient rights of the user, or restart the HomeServer to lift an IP block.";
    if (/HTTP 401/.test(message)) return "Wrong user or password.";
    if (/certificate|fingerprint|TLS/i.test(message)) return "The certificate changed. Re-check it in HomeServer settings.";
    if (/ECONNREFUSED|EHOSTUNREACH|ETIMEDOUT|ENOTFOUND/.test(message)) return "HomeServer not reachable on the network.";
    return message;
  }

  onMount(() => {
    const stop = watchHome();
    void loadFeed();
    const stopEvents = connectEvents((event) => {
      if (event.type !== "activity" || !["state", "command"].includes(event.payload.kind)) return;
      recent = [event.payload, ...recent].slice(0, 8);
      if (feed) {
        feed.total += 1;
        const values = feed.histogram.values;
        if (values.length) values[values.length - 1] += 1;
      }
    });
    const timer = setInterval(() => (tick += 1), 30_000);
    return () => {
      stop();
      stopEvents();
      clearInterval(timer);
    };
  });
</script>

<div class="page-heading">
  <h1>Home</h1>
  {#if hasConnection}
    <a class="pill" data-live={connection.status} href="/connections">{labelFor(connection.status, true)}</a>
  {/if}
</div>

{#if !connection.loaded || (hasConnection && !home.loaded)}
  <SkeletonGrid />
{:else if !hasConnection}
  <section class="card empty-hero">
    <Logo size={52} />
    <h2>Connect your HomeServer</h2>
    <p class="muted">Rooms, devices and live values appear here.</p>
    <a class="btn lg" href="/welcome">Connect</a>
  </section>
{:else}
  {#if tone !== "ok"}
    <section class="banner" data-tone={tone}>
      <div class="banner-body">
        <p class="banner-title">{labelFor(connection.status, true)}</p>
        <p class="banner-text">{reconnectError || hint(connection.lastError)}</p>
      </div>
      <div class="banner-actions">
        <button class="btn" class:loading={reconnecting} disabled={reconnecting} onclick={reconnect}>Reconnect</button>
        <a class="btn ghost" href="/connections">Settings</a>
      </div>
    </section>
  {/if}

  <div class="summary-strip">
    <a class="summary" href="/devices?cat=lights">
      <span class="summary-label">Lights on</span>
      <span class="summary-value">{lightsOn.length}<small>/ {lights.length}</small></span>
    </a>
    <a class="summary" href="/devices?cat=shading">
      <span class="summary-label">Blinds down</span>
      <span class="summary-value">{shadingDown.length}<small>/ {shading.length}</small></span>
    </a>
    <a class="summary" class:warn={open.length > 0} href="/devices?cat=sensors">
      <span class="summary-label">Windows open</span>
      <span class="summary-value">{open.length}<small>/ {openings.length}</small></span>
    </a>
    <a class="summary" href="/devices?cat=climate">
      <span class="summary-label">Indoor</span>
      <span class="summary-value">{formatTemp(avgTemp)}{#if temps.length > 1}<small>{formatTemp(Math.min(...temps), 0)} – {formatTemp(Math.max(...temps), 0)}</small>{/if}</span>
    </a>
  </div>

  <div class="dash">
    <div class="dash-main">
      <section class="block">
        <header class="block-head">
          <h2>Active now</h2>
          {#if lightsOn.length}
            <button class="btn ghost compact" class:loading={switchingOff} disabled={switchingOff || connection.status !== "ready"} onclick={allLightsOff}>All lights off</button>
          {/if}
        </header>
        {#if active.length}
          <div class="tile-grid">
            {#each active as device (device.id)}
              <DeviceTile {device} showRoom />
            {/each}
          </div>
        {:else}
          <p class="quiet">Everything is off and closed.</p>
        {/if}
      </section>

      <section class="block">
        <header class="block-head">
          <h2>Rooms</h2>
          <a class="link-btn" href="/rooms">All rooms</a>
        </header>
        <div class="room-grid">
          {#each roomCards as room (room.id)}
            <a class="room-card" href="/rooms?room={encodeURIComponent(room.id)}">
              <div class="room-card-top">
                <strong>{room.name}</strong>
                {#if room.temp !== undefined}<span class="room-temp">{formatTemp(room.temp)}</span>{/if}
              </div>
              <span class="room-floor">{floorName(room.floorId) || `${room.count} devices`}</span>
              <div class="room-flags">
                {#if room.lightsOn}<span class="flag on">{room.lightsOn} on</span>{/if}
                {#if room.open}<span class="flag warn">{room.open} open</span>{/if}
                {#if !room.lightsOn && !room.open}<span class="flag">{room.count} devices</span>{/if}
              </div>
            </a>
          {/each}
        </div>
      </section>
    </div>

    <aside class="dash-side">
      <section class="card chart-card">
        <div class="chart-head">
          <h2 class="chart-title">Activity</h2>
          <a class="chart-meta link-meta" href="/activity">{feed ? `${feed.total} in 12 h` : "12 h"} →</a>
        </div>
        <HistoryChart histogram={feed?.histogram} label="changes" height={96} />
      </section>
      <section class="card chart-card feed-card">
        <div class="chart-head">
          <h2 class="chart-title">Latest</h2>
          <a class="chart-meta link-meta" href="/activity">All</a>
        </div>
        {#if recent.length}
          <ul class="feed">
            {#each recent as entry (entry.id)}
              {@const change = changeText(entry)}
              <li>
                <a class="feed-name" href="/devices/{encodeURIComponent(entry.deviceId)}">{entry.deviceName ?? entry.deviceId}</a>
                <span class="feed-value">{change.to}</span>
                <span class="feed-meta">{entry.kind === "command" ? "Command" : KIND_LABELS[entry.kind].replace(/s$/, "")} · {(void tick, timeAgo(entry.at))}</span>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="chart-empty">No changes recorded yet.</p>
        {/if}
      </section>
    </aside>
  </div>
{/if}
