<script lang="ts">
  import { onMount } from "svelte";
  import type { RoomDto } from "@gira-hs/api-contract";
  import { api } from "$lib/api";
  import {
    deviceSummary,
    patchState,
    type DeviceWithState,
  } from "$lib/deviceState";
  import { connectEvents } from "$lib/ws";
  import SkeletonGrid from "$lib/SkeletonGrid.svelte";

  let devices = $state<DeviceWithState[]>([]);
  let rooms = $state<RoomDto[]>([]);
  let room = $state<string | null>(null);
  let loaded = $state(false);
  let error = $state("");
  let visible = $derived(room ? devices.filter((device) => device.roomIds?.includes(room)) : devices);
  let roomName = $derived(rooms.find((item) => item.id === room)?.name);

  onMount(() => {
    room = new URLSearchParams(window.location.search).get("room");
    void Promise.all([
      api<DeviceWithState[]>("/api/v1/devices"),
      api<RoomDto[]>("/api/v1/rooms"),
    ])
      .then(([deviceItems, roomItems]) => {
        devices = deviceItems;
        rooms = roomItems;
      })
      .catch((err: unknown) => {
        error = err instanceof Error ? err.message : "Devices could not be loaded";
      })
      .finally(() => (loaded = true));

    return connectEvents((event) => {
      if (event.type === "capability") {
        devices = devices.map((device) =>
          device.id === event.payload.deviceId
            ? patchState(device, event.payload.capability, event.payload.value)
            : device,
        );
      }
      if (event.type === "state") {
        devices = devices.map((device) => patchState(device, event.payload.ko, event.payload.value));
      }
    });
  });
</script>

<h1>Devices</h1>
<p class="lead">Live status and controls for the devices connected to your HomeServer.</p>
{#if room}
  <div class="filter-bar">
    <span>Room: <strong>{roomName ?? room}</strong></span>
    <a class="btn ghost compact" href="/devices">Show all devices</a>
  </div>
{/if}
{#if error}<p class="error">{error}</p>{/if}
{#if !loaded}
  <SkeletonGrid count={6} />
{:else if !visible.length}
  <p class="muted">No devices yet.</p>
{:else}
  <div class="grid">
    {#each visible as device}
      <a class="card" href="/devices/{encodeURIComponent(device.id)}">
        <div class="card-heading">
          <h3>{device.name}</h3>
          <span class="status-value">{deviceSummary(device)}</span>
        </div>
        <p class="muted">{device.semanticType} · {device.templateId}</p>
      </a>
    {/each}
  </div>
{/if}
