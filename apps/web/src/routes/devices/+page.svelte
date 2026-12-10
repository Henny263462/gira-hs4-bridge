<script>
  import { onMount } from "svelte";
  import { openDeviceMenu } from "$lib/contextMenu.svelte";
  import { deviceRooms, home, setDeviceHidden, watchHome } from "$lib/home.svelte";
  import { CATEGORY_LABELS, CATEGORY_ORDER, categoryOf, isOn, stateText } from "$lib/deviceState";
  import DeviceControl from "$lib/DeviceControl.svelte";
  import DeviceIcon from "$lib/DeviceIcon.svelte";
  import SkeletonGrid from "$lib/SkeletonGrid.svelte";

  let query = $state("");
  let category = $state("");
  let room = $state("");
  let type = $state("");
  let sort = $state("name");

  const showHidden = $derived(category === "hidden");
  const inScope = $derived(
    (showHidden ? home.hidden : home.devices).filter((device) => (!room || device.roomIds?.includes(room)) && (!type || device.semanticType === type)),
  );

  const counts = $derived.by(() => {
    const map = new Map();
    for (const device of inScope) {
      const key = categoryOf(device);
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  });

  const visible = $derived.by(() => {
    const needle = query.trim().toLowerCase();
    const list = inScope.filter(
      (device) =>
        (!category || showHidden || categoryOf(device) === category) &&
        (!needle ||
          device.name.toLowerCase().includes(needle) ||
          deviceRooms(device).toLowerCase().includes(needle) ||
          device.semanticType.includes(needle)),
    );
    const key = {
      name: (device) => device.name,
      room: (device) => deviceRooms(device) || "~",
      type: (device) => device.semanticType,
      state: (device) => (isOn(device) ? "0" : "1") + device.name,
    }[sort];
    return [...list].sort((a, b) => key(a).localeCompare(key(b), undefined, { numeric: true }));
  });

  function syncUrl() {
    const url = new URL(window.location.href);
    for (const [name, value] of [["q", query.trim()], ["cat", category], ["room", room], ["type", type]]) {
      if (value) url.searchParams.set(name, value);
      else url.searchParams.delete(name);
    }
    history.replaceState(history.state, "", url);
  }

  $effect(() => {
    void [query, category, room, type];
    if (home.loaded) syncUrl();
  });

  onMount(() => {
    const params = new URLSearchParams(window.location.search);
    query = params.get("q") ?? "";
    category = params.get("cat") ?? "";
    room = params.get("room") ?? "";
    type = params.get("type") ?? "";
    return watchHome();
  });

  const sortButton = (key) => ({ "aria-sort": sort === key ? "ascending" : "none" });
</script>

<div class="page-heading">
  <h1>Devices</h1>
  {#if home.loaded}<span class="muted">{visible.length} of {home.devices.length}</span>{/if}
</div>

{#if !home.loaded}
  <SkeletonGrid count={6} />
{:else}
  <div class="toolbar">
    <label class="search">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></svg>
      <input type="search" placeholder="Search devices" bind:value={query} aria-label="Search devices" />
    </label>
    <div class="chips" role="group" aria-label="Category">
      <button type="button" class="chip" aria-pressed={!category} onclick={() => (category = "")}>All <span>{inScope.length}</span></button>
      {#each CATEGORY_ORDER.filter((key) => counts.get(key)) as key (key)}
        <button type="button" class="chip" aria-pressed={category === key} onclick={() => (category = category === key ? "" : key)}>
          {CATEGORY_LABELS[key]} <span>{counts.get(key)}</span>
        </button>
      {/each}
      {#if home.hidden.length}
        <button type="button" class="chip chip-muted" aria-pressed={showHidden} onclick={() => (category = showHidden ? "" : "hidden")}>
          Hidden <span>{home.hidden.length}</span>
        </button>
      {/if}
    </div>
    <select bind:value={room} aria-label="Room" class="toolbar-select">
      <option value="">All rooms</option>
      {#each home.rooms as item (item.id)}
        <option value={item.id}>{item.name}</option>
      {/each}
    </select>
    {#if type}
      <button type="button" class="chip" aria-pressed="true" onclick={() => (type = "")}>{type} ✕</button>
    {/if}
  </div>

  {#if home.error}<p class="error">{home.error}</p>{/if}
  {#if home.writeError}<p class="error">{home.writeError}</p>{/if}

  {#if showHidden}
    <p class="hint-line">Hidden devices are not shown, not switchable and not exposed to HomeKit, MCP or the API.</p>
  {:else}
    <p class="hint-line">Right-click a device to hide it or see its history.</p>
  {/if}

  {#if !visible.length}
    <p class="quiet">No devices match.</p>
  {:else}
    <div class="card table-card">
      <table class="data-table">
        <thead>
          <tr>
            <th {...sortButton("name")}><button type="button" onclick={() => (sort = "name")}>Device</button></th>
            <th class="col-room" {...sortButton("room")}><button type="button" onclick={() => (sort = "room")}>Room</button></th>
            <th class="col-type" {...sortButton("type")}><button type="button" onclick={() => (sort = "type")}>Type</button></th>
            <th {...sortButton("state")}><button type="button" onclick={() => (sort = "state")}>State</button></th>
            <th class="col-control"><span class="sr-only">Control</span></th>
          </tr>
        </thead>
        <tbody>
          {#each visible as device (device.id)}
            <tr
              class:on={!showHidden && isOn(device) && categoryOf(device) === "lights"}
              class:alert={!showHidden && isOn(device) && categoryOf(device) === "sensors"}
              class:is-hidden={showHidden}
              oncontextmenu={(event) => openDeviceMenu(event, device.id)}
            >
              <td>
                <a class="cell-device" href="/devices/{encodeURIComponent(device.id)}">
                  <span class="cell-icon"><DeviceIcon {device} size={16} /></span>
                  <span>{device.name}</span>
                </a>
              </td>
              <td class="col-room muted">{deviceRooms(device) || "—"}</td>
              <td class="col-type muted">{device.semanticType}</td>
              <td class="cell-state">{showHidden ? "Hidden" : stateText(device)}</td>
              <td class="col-control">
                {#if showHidden}
                  <button type="button" class="btn ghost compact" onclick={() => setDeviceHidden(device, false)}>Use again</button>
                {:else}
                  <DeviceControl {device} />
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
{/if}
