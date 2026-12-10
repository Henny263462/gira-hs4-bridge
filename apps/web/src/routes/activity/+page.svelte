<script>
  import { onMount } from "svelte";
  import {
    changeText,
    capabilityText,
    clock,
    connectionText,
    fetchActivity,
    hourLabel,
    KIND_LABELS,
    KIND_ORDER,
    matches,
    originText,
  } from "$lib/activity";
  import DeviceIcon from "$lib/DeviceIcon.svelte";
  import { openDeviceMenu } from "$lib/contextMenu.svelte";
  import HistoryChart from "$lib/HistoryChart.svelte";
  import { findDevice, home, roomName, watchHome } from "$lib/home.svelte";
  import PageHeader from "$lib/PageHeader.svelte";
  import { connectEvents } from "$lib/ws";

  const PAGE = 150;

  let kind = $state("");
  let room = $state("");
  let deviceId = $state("");
  let query = $state("");
  let data = $state(null);
  let items = $state([]);
  let loading = $state(true);
  let loadingMore = $state(false);
  let error = $state("");
  let live = $state(false);
  let fresh = $state(new Set());

  const params = $derived({
    kinds: kind ? [kind] : [],
    roomId: room || undefined,
    deviceId: deviceId || undefined,
    q: query.trim() || undefined,
  });
  const device = $derived(deviceId ? findDevice(deviceId) : undefined);
  const hasMore = $derived(Boolean(data) && items.length < data.total);
  const allCount = $derived(data ? Object.values(data.counts).reduce((sum, n) => sum + n, 0) : 0);

  // Group rows under hour headings.
  const groups = $derived.by(() => {
    const out = [];
    for (const entry of items) {
      const hour = new Date(entry.at);
      hour.setMinutes(0, 0, 0);
      const key = hour.toISOString();
      if (out.at(-1)?.key !== key) out.push({ key, entries: [] });
      out.at(-1).entries.push(entry);
    }
    return out;
  });

  let requestSeq = 0;
  async function load() {
    const seq = ++requestSeq;
    loading = true;
    try {
      const result = await fetchActivity({ ...params, limit: PAGE });
      if (seq !== requestSeq) return;
      data = result;
      items = result.items;
      error = "";
    } catch (err) {
      if (seq === requestSeq) error = err instanceof Error ? err.message : "Could not load activity";
    } finally {
      if (seq === requestSeq) loading = false;
    }
  }

  async function loadMore() {
    if (!items.length) return;
    loadingMore = true;
    try {
      const result = await fetchActivity({ ...params, limit: PAGE, before: items.at(-1).id });
      items = [...items, ...result.items];
    } finally {
      loadingMore = false;
    }
  }

  function onLive(entry) {
    if (!data) return;
    data.counts[entry.kind] = (data.counts[entry.kind] ?? 0) + (matches(entry, { ...params, kinds: [] }) ? 1 : 0);
    if (!matches(entry, params)) return;
    data.total += 1;
    const bucket = Math.floor((Date.parse(entry.at) - Date.parse(data.histogram.start)) / data.histogram.bucketMs);
    if (bucket >= data.histogram.values.length) data.histogram.values.push(0);
    const index = Math.min(bucket, data.histogram.values.length - 1);
    if (index >= 0) data.histogram.values[index] += 1;
    items = [entry, ...items];
    fresh = new Set([...fresh, entry.id]);
    setTimeout(() => {
      const next = new Set(fresh);
      next.delete(entry.id);
      fresh = next;
    }, 2500);
  }

  // Debounced reload when filters change; the URL keeps the view shareable.
  let timer;
  $effect(() => {
    void [kind, room, deviceId, query];
    clearTimeout(timer);
    timer = setTimeout(() => {
      void load();
      const url = new URL(window.location.href);
      for (const [name, value] of [["kind", kind], ["room", room], ["device", deviceId], ["q", query.trim()]]) {
        if (value) url.searchParams.set(name, value);
        else url.searchParams.delete(name);
      }
      history.replaceState(history.state, "", url);
    }, 200);
  });

  const roomsText = (entry) => (entry.roomIds ?? []).map(roomName).filter(Boolean).join(", ");
  const iconDevice = (entry) => findDevice(entry.deviceId ?? "") ?? { semanticType: "other" };

  onMount(() => {
    const url = new URLSearchParams(window.location.search);
    kind = url.get("kind") ?? "";
    room = url.get("room") ?? "";
    deviceId = url.get("device") ?? "";
    query = url.get("q") ?? "";
    const stopHome = watchHome();
    const stopEvents = connectEvents((event) => {
      if (event.type === "activity") onLive(event.payload);
    });
    live = true;
    return () => {
      stopHome();
      stopEvents();
      clearTimeout(timer);
    };
  });
</script>

<PageHeader title="Activity" description="Everything that happened in your home during the last 12 hours — recorded by the bridge, even while this page is closed.">
  {#snippet actions()}
    {#if live}<span class="badge" data-tone="ok"><span class="dot" data-tone="ok"></span>Live</span>{/if}
  {/snippet}
</PageHeader>

<div class="toolbar">
  <label class="search">
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></svg>
    <input type="search" placeholder="Search devices" bind:value={query} aria-label="Search devices" />
  </label>
  <div class="chips" role="group" aria-label="Kind">
    <button type="button" class="chip" aria-pressed={!kind} onclick={() => (kind = "")}>All <span>{allCount}</span></button>
    {#each KIND_ORDER as key (key)}
      <button type="button" class="chip" aria-pressed={kind === key} onclick={() => (kind = kind === key ? "" : key)}>
        {KIND_LABELS[key]} <span>{data?.counts[key] ?? 0}</span>
      </button>
    {/each}
  </div>
  <select bind:value={room} aria-label="Room" class="toolbar-select">
    <option value="">All rooms</option>
    {#each home.rooms as item (item.id)}
      <option value={item.id}>{item.name}</option>
    {/each}
  </select>
  {#if deviceId}
    <button type="button" class="chip" aria-pressed="true" onclick={() => (deviceId = "")}>
      {device?.name ?? deviceId} ✕
    </button>
  {/if}
</div>

{#if error}
  <div class="banner" data-tone="danger"><p class="banner-text">{error}</p><button class="btn ghost compact" onclick={load}>Retry</button></div>
{/if}

<section class="sec chart-sec">
  <div class="sec-head">
    <div>
      <h2>{kind ? KIND_LABELS[kind] : "All events"} per 10 minutes</h2>
      <p>
        {data ? `${data.total} in the last ${data.retentionHours} h` : "Loading…"}{data?.recordingSince &&
        Date.now() - Date.parse(data.recordingSince) < data.retentionHours * 3_600_000
          ? ` · recording since ${new Date(data.recordingSince).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
          : ""}
      </p>
    </div>
  </div>
  <div class="sec-body"><HistoryChart histogram={data?.histogram} label="events" height={140} /></div>
</section>

<section class="sec feed-sec">
  {#if loading && !items.length}
    <div class="loading-block"><span class="spinner" aria-hidden="true"></span></div>
  {:else if !items.length}
    <div class="empty-state">
      <strong>Nothing recorded yet</strong>
      <p>
        {kind || room || deviceId || query
          ? "No events match these filters."
          : "Switch a light or wait for a sensor — every change on the HomeServer shows up here."}
      </p>
    </div>
  {:else}
    {#each groups as group (group.key)}
      <h3 class="feed-hour">{hourLabel(group.key)}<span>{group.entries.length}</span></h3>
      <ol class="event-list">
        {#each group.entries as entry (entry.id)}
          {@const change = changeText(entry)}
          <li
            class:fresh={fresh.has(entry.id)}
            data-kind={entry.kind}
            oncontextmenu={entry.deviceId ? (event) => openDeviceMenu(event, entry.deviceId) : undefined}
          >
            <time datetime={entry.at}>{clock(entry.at)}</time>
            <span class="event-icon" aria-hidden="true">
              {#if entry.kind === "connection"}
                <svg class="device-icon" width="16" height="16" viewBox="0 0 24 24" fill="none"><rect x="3" y="3" width="18" height="7" rx="2" /><rect x="3" y="14" width="18" height="7" rx="2" /><path d="M7 6.5h.01M7 17.5h.01" /></svg>
              {:else}
                <DeviceIcon device={iconDevice(entry)} size={16} />
              {/if}
            </span>
            <div class="event-main">
              {#if entry.kind === "connection"}
                <strong>{connectionText(entry.status)}</strong>
              {:else}
                <a href="/devices/{encodeURIComponent(entry.deviceId)}"><strong>{entry.deviceName ?? entry.deviceId}</strong></a>
                <span class="event-sub">{[capabilityText(entry), roomsText(entry)].filter(Boolean).join(" · ")}</span>
              {/if}
            </div>
            <span class="event-change">
              {#if change.from}<span class="from">{change.from}</span><span class="arrow" aria-label="to">→</span>{/if}
              <span class="to">{change.to}</span>
            </span>
            <span class="event-origin" data-origin={entry.origin}>{originText(entry)}</span>
          </li>
        {/each}
      </ol>
    {/each}
    {#if hasMore}
      <div class="feed-more">
        <button class="btn ghost compact" class:loading={loadingMore} disabled={loadingMore} onclick={loadMore}>
          Load older events
        </button>
        <span class="muted small">{items.length} of {data.total}</span>
      </div>
    {/if}
  {/if}
</section>
