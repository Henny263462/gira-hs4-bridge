<script>
  import { onMount } from "svelte";
  import { connection } from "$lib/connection.svelte";
  import { home, setCapability, watchHome } from "$lib/home.svelte";
  import {
    CATEGORY_LABELS,
    CATEGORY_ORDER,
    capabilityOf,
    categoryOf,
    formatTemp,
    isOn,
    temperatureOf,
  } from "$lib/deviceState";
  import DeviceTile from "$lib/DeviceTile.svelte";
  import SkeletonGrid from "$lib/SkeletonGrid.svelte";

  let selected = $state("");
  let busy = $state("");

  const roomsOf = (device) => device.roomIds ?? [];

  const stats = $derived(
    new Map(
      home.rooms.map((room) => {
        const inRoom = home.devices.filter((device) => roomsOf(device).includes(room.id));
        const temps = inRoom.map(temperatureOf).filter((value) => value !== undefined);
        return [
          room.id,
          {
            devices: inRoom,
            lightsOn: inRoom.filter((device) => categoryOf(device) === "lights" && isOn(device)).length,
            open: inRoom.filter((device) => capabilityOf(device, "contact") && isOn(device)).length,
            temp: temps.length ? temps.reduce((a, b) => a + b, 0) / temps.length : undefined,
          },
        ];
      }),
    ),
  );

  const floors = $derived.by(() => {
    const groups = home.floors.map((floor) => ({
      ...floor,
      rooms: home.rooms.filter((room) => room.floorId === floor.id),
    }));
    const loose = home.rooms.filter((room) => !home.floors.some((floor) => floor.id === room.floorId));
    if (loose.length) groups.push({ id: "__none", name: home.floors.length ? "Other" : "", rooms: loose });
    return groups.filter((group) => group.rooms.length);
  });

  const room = $derived(home.rooms.find((item) => item.id === selected));
  const current = $derived(stats.get(selected));
  const groups = $derived(
    CATEGORY_ORDER.map((category) => ({
      category,
      devices: (current?.devices ?? []).filter((device) => categoryOf(device) === category),
    })).filter((group) => group.devices.length),
  );
  const floorName = $derived(home.floors.find((floor) => floor.id === room?.floorId)?.name ?? "");

  function select(id, push = true) {
    selected = id;
    if (push) {
      const url = new URL(window.location.href);
      if (id) url.searchParams.set("room", id);
      else url.searchParams.delete("room");
      history.replaceState(history.state, "", url);
    }
  }

  async function setAll(category, value) {
    if (!current) return;
    busy = `${category}:${value}`;
    try {
      await Promise.all(
        current.devices
          .filter((device) => categoryOf(device) === category)
          .map((device) => {
            const cap =
              category === "lights"
                ? (capabilityOf(device, "on", "binary") ?? capabilityOf(device, "brightness"))
                : capabilityOf(device, "position");
            if (!cap?.writable) return undefined;
            return setCapability(device, cap, cap.kind === "brightness" && value ? 100 : value);
          }),
      );
    } finally {
      busy = "";
    }
  }

  onMount(() => {
    const stop = watchHome();
    selected = new URLSearchParams(window.location.search).get("room") ?? "";
    return stop;
  });

  // Desktop: always show a room. Mobile shows the list until one is picked.
  $effect(() => {
    if (!selected && home.rooms.length && window.matchMedia("(min-width: 900px)").matches) {
      select(home.rooms[0].id, false);
    }
  });
</script>

<div class="page-heading"><h1>Rooms</h1></div>

{#if !home.loaded}
  <SkeletonGrid />
{:else if !home.rooms.length}
  <p class="quiet">No rooms yet. Connect a HomeServer first.</p>
{:else}
  <div class="split" class:has-detail={Boolean(room)}>
    <nav class="split-list card" aria-label="Rooms">
      {#each floors as floor (floor.id)}
        {#if floor.name}<p class="split-group">{floor.name}</p>{/if}
        {#each floor.rooms as item (item.id)}
          {@const s = stats.get(item.id)}
          <button type="button" class="split-item" class:active={item.id === selected} onclick={() => select(item.id)}>
            <span class="split-name">{item.name}</span>
            <span class="split-meta">
              {#if s?.lightsOn}<span class="flag on">{s.lightsOn}</span>{/if}
              {#if s?.open}<span class="flag warn">{s.open}</span>{/if}
              {#if s?.temp !== undefined}<span class="split-temp">{formatTemp(s.temp)}</span>{/if}
            </span>
          </button>
        {/each}
      {/each}
    </nav>

    {#if room && current}
      <section class="split-detail">
        <header class="detail-head">
          <button type="button" class="icon-btn back-btn" aria-label="All rooms" onclick={() => select("")}>
            <svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6" /></svg>
          </button>
          <div class="detail-title">
            <h2>{room.name}</h2>
            <p>
              {[floorName, `${current.devices.length} devices`, current.temp !== undefined ? formatTemp(current.temp) : ""]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </header>

        {#if !groups.length}
          <p class="quiet">No devices in this room.</p>
        {/if}
        {#each groups as group (group.category)}
          <section class="block">
            <header class="block-head">
              <h3>{CATEGORY_LABELS[group.category]}</h3>
              {#if group.category === "lights" && group.devices.length > 1}
                <div class="row-actions">
                  <button class="btn ghost compact" disabled={Boolean(busy) || connection.status !== "ready"} class:loading={busy === "lights:1"} onclick={() => setAll("lights", 1)}>All on</button>
                  <button class="btn ghost compact" disabled={Boolean(busy) || connection.status !== "ready"} class:loading={busy === "lights:0"} onclick={() => setAll("lights", 0)}>All off</button>
                </div>
              {:else if group.category === "shading" && group.devices.length > 1}
                <div class="row-actions">
                  <button class="btn ghost compact" disabled={Boolean(busy) || connection.status !== "ready"} class:loading={busy === "shading:0"} onclick={() => setAll("shading", 0)}>All up</button>
                  <button class="btn ghost compact" disabled={Boolean(busy) || connection.status !== "ready"} class:loading={busy === "shading:1"} onclick={() => setAll("shading", 1)}>All down</button>
                </div>
              {/if}
            </header>
            <div class="tile-grid">
              {#each group.devices as device (device.id)}
                <DeviceTile {device} />
              {/each}
            </div>
          </section>
        {/each}
      </section>
    {/if}
  </div>
{/if}
