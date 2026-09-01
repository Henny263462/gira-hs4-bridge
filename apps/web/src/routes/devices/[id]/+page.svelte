<script lang="ts">
  import { onMount } from "svelte";
  import type { RoomDto, StatusResponse } from "@gira-hs/api-contract";
  import { api } from "$lib/api";
  import {
    capabilityLabel,
    capabilityValue,
    formatCapabilityValue,
    isActive,
    numericValue,
    patchState,
    type DeviceCapability,
    type DeviceDetail,
  } from "$lib/deviceState";
  import { connectEvents } from "$lib/ws";

  let device = $state<DeviceDetail | null>(null);
  let rooms = $state<RoomDto[]>([]);
  let status = $state<StatusResponse["status"]>("disconnected");
  let error = $state("");
  let loaded = $state(false);
  let writing = $state("");
  let writingValue = $state<string | number | boolean | null>(null);

  async function load() {
    const id = decodeURIComponent(window.location.pathname.split("/").filter(Boolean).pop() ?? "");
    try {
      const [deviceValue, roomValues, statusValue] = await Promise.all([
        api<DeviceDetail>(`/api/v1/devices/${encodeURIComponent(id)}`),
        api<RoomDto[]>("/api/v1/rooms"),
        api<StatusResponse>("/api/v1/status"),
      ]);
      device = deviceValue;
      rooms = roomValues;
      status = statusValue.status;
    } catch (err) {
      error = err instanceof Error ? err.message : "Device could not be loaded";
    } finally {
      loaded = true;
    }
  }

  async function write(capability: DeviceCapability, value: string | number | boolean) {
    if (!device) return;
    error = "";
    writing = capability.id;
    writingValue = value;
    try {
      await api(`/api/v1/devices/${encodeURIComponent(device.id)}/capabilities/${encodeURIComponent(capability.id)}`, {
        method: "PUT",
        body: JSON.stringify({ value }),
      });
      if (capability.ko) device = patchState(device, capability.id, Number(value));
    } catch (err) {
      error = err instanceof Error ? err.message : "Write failed";
    } finally {
      writing = "";
      writingValue = null;
    }
  }

  function writeFromInput(capability: DeviceCapability, event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    void write(capability, Number(input.value));
  }

  function roomName(roomId: string): string {
    return rooms.find((room) => room.id === roomId)?.name ?? roomId;
  }

  onMount(() => {
    void load();
    return connectEvents((event) => {
      if (event.type === "connection") status = event.payload.status;
      if (event.type === "capability" && device && event.payload.deviceId === device.id) {
        device = patchState(device, event.payload.capability, event.payload.value);
      }
      if (event.type === "state" && device) {
        device = patchState(device, event.payload.ko, event.payload.value);
      }
    });
  });
</script>

{#if !loaded}
  <div class="loading-block" role="status">
    <span class="spinner lg" aria-hidden="true"></span>
    <span>Loading device…</span>
  </div>
{:else if device}
  <div class="page-heading">
    <div>
      <h1>{device.name}</h1>
      <p class="lead">{device.semanticType} · {device.templateId}</p>
    </div>
    <span class="pill" data-live={status}>{status.replaceAll("_", " ")}</span>
  </div>
  {#if status !== "ready"}
    <p class="connection-warning">Controls are unavailable while the HomeServer is {status.replaceAll("_", " ")}.</p>
  {/if}
  {#if device.placements.length}
    <div class="placement-list" aria-label="Rooms">
      {#each device.placements as placement}
        <a class="pill" href="/devices?room={encodeURIComponent(placement.roomId)}">
          {placement.label || roomName(placement.roomId)}
        </a>
      {/each}
    </div>
  {/if}
  {#if error}<p class="error">{error}</p>{/if}
  <div class="grid capability-grid">
    {#each device.capabilities as capability}
      {@const value = capabilityValue(capability, device.state)}
      <section class="card capability-card" aria-busy={writing === capability.id}>
        <div class="card-heading">
          <div>
            <h3>{capabilityLabel(capability.kind)}</h3>
            <p class="muted">{capability.slot ?? capability.id}</p>
          </div>
          <strong class="capability-value">{formatCapabilityValue(capability.kind, value)}</strong>
        </div>
        {#if capability.writable && (capability.kind === "on" || capability.kind === "binary")}
          <div class="segmented-control" aria-label="{capabilityLabel(capability.kind)} control">
            <button
              class="btn ghost"
              class:active-control={isActive(value)}
              class:loading={writing === capability.id && writingValue === 1}
              disabled={Boolean(writing) || status !== "ready"}
              aria-pressed={isActive(value)}
              type="button"
              onclick={() => write(capability, 1)}
            >On</button>
            <button
              class="btn ghost"
              class:active-control={!isActive(value)}
              class:loading={writing === capability.id && writingValue === 0}
              disabled={Boolean(writing) || status !== "ready"}
              aria-pressed={!isActive(value)}
              type="button"
              onclick={() => write(capability, 0)}
            >Off</button>
          </div>
        {:else if capability.writable && capability.kind === "position"}
          <div class="segmented-control" aria-label="Blind direction">
            <button
              class="btn ghost"
              class:active-control={value !== undefined && !isActive(value)}
              class:loading={writing === capability.id && writingValue === 0}
              disabled={Boolean(writing) || status !== "ready"}
              aria-pressed={value !== undefined && !isActive(value)}
              type="button"
              onclick={() => write(capability, 0)}
            >Up</button>
            <button
              class="btn ghost"
              class:active-control={value !== undefined && isActive(value)}
              class:loading={writing === capability.id && writingValue === 1}
              disabled={Boolean(writing) || status !== "ready"}
              aria-pressed={value !== undefined && isActive(value)}
              type="button"
              onclick={() => write(capability, 1)}
            >Down</button>
          </div>
        {:else if capability.writable && capability.kind === "tilt"}
          <button
            class="btn"
            class:loading={writing === capability.id}
            disabled={Boolean(writing) || status !== "ready"}
            type="button"
            onclick={() => write(capability, 1)}
          >Stop</button>
        {:else if capability.writable && capability.kind === "brightness"}
          <label class="range-control">
            <span class="sr-only">{capabilityLabel(capability.kind)}</span>
            <input
              type="range"
              min="0"
              max="100"
              step="1"
              value={numericValue(value)}
              disabled={Boolean(writing) || status !== "ready"}
              onchange={(event) => writeFromInput(capability, event)}
            />
            <span class="range-limits"><span>0</span><span>100</span></span>
          </label>
        {:else if capability.writable && capability.kind === "target_temperature"}
          <label class="field compact-field">
            <span>Set temperature</span>
            <input
              type="number"
              min="5"
              max="35"
              step="0.5"
              value={numericValue(value, 20)}
              disabled={Boolean(writing) || status !== "ready"}
              onchange={(event) => writeFromInput(capability, event)}
            />
          </label>
        {:else if capability.writable}
          <p class="muted">This capability cannot yet be controlled from the web interface.</p>
        {:else}
          <span class="read-only-label">Read only</span>
        {/if}
      </section>
    {/each}
  </div>
{:else}
  <p class="muted">Device not found.</p>
{/if}
