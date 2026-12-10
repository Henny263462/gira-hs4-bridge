<script lang="ts">
  import { connection } from "./connection.svelte.ts";
  import { home, pendingKey, setCapability } from "./home.svelte.ts";
  import {
    capabilityOf,
    capabilityValue,
    categoryOf,
    formatTemp,
    isOn,
    numericValue,
    type DeviceWithState,
  } from "./deviceState.ts";

  /** Compact inline control for a device: switch, blind buttons or a thermostat stepper. */
  let { device, slider = false }: { device: DeviceWithState; slider?: boolean } = $props();

  const category = $derived(categoryOf(device));
  const offline = $derived(connection.status !== "ready");
  const power = $derived(capabilityOf(device, "on", "binary"));
  const brightness = $derived(capabilityOf(device, "brightness"));
  const position = $derived(capabilityOf(device, "position"));
  const stopCap = $derived(capabilityOf(device, "tilt"));
  const target = $derived(capabilityOf(device, "target_temperature"));
  const busy = (id?: string) => Boolean(id && home.pending[pendingKey(device.id, id)]);
  const targetValue = $derived(target ? numericValue(capabilityValue(target, device.state), 20) : 20);

  function toggle() {
    const on = isOn(device);
    if (power?.writable) void setCapability(device, power, on ? 0 : 1);
    else if (brightness?.writable) void setCapability(device, brightness, on ? 0 : 100);
  }

  function step(delta: number) {
    if (!target) return;
    const next = Math.min(35, Math.max(5, Math.round((targetValue + delta) * 2) / 2));
    void setCapability(device, target, next);
  }
</script>

{#if slider}
  {#if brightness?.writable}
    <input
      class="dc-slider"
      type="range"
      min="0"
      max="100"
      step="1"
      aria-label="Brightness"
      value={numericValue(capabilityValue(brightness, device.state))}
      style={`--fill-pct: ${numericValue(capabilityValue(brightness, device.state))}%`}
      disabled={offline}
      onchange={(event) => void setCapability(device, brightness, Number((event.currentTarget as HTMLInputElement).value))}
    />
  {/if}
{:else if category === "lights" && (power?.writable || brightness?.writable)}
  <div class="dc dc-light">
    <label class="switch" class:busy={busy(power?.id) || busy(brightness?.id)}>
      <input type="checkbox" checked={isOn(device)} disabled={offline} aria-label="Power" onchange={toggle} />
      <span></span>
    </label>
  </div>
{:else if category === "shading" && position?.writable}
  <div class="dc dc-group" role="group" aria-label="Blind">
    <button type="button" class="dc-btn" aria-label="Up" disabled={offline} class:busy={busy(position.id)} onclick={() => void setCapability(device, position, 0)}>
      <svg viewBox="0 0 24 24"><path d="m6 14 6-6 6 6" /></svg>
    </button>
    {#if stopCap?.writable}
      <button type="button" class="dc-btn" aria-label="Stop" disabled={offline} class:busy={busy(stopCap.id)} onclick={() => void setCapability(device, stopCap, 1)}>
        <svg viewBox="0 0 24 24"><rect x="8" y="8" width="8" height="8" rx="1.5" /></svg>
      </button>
    {/if}
    <button type="button" class="dc-btn" aria-label="Down" disabled={offline} class:busy={busy(position.id)} onclick={() => void setCapability(device, position, 1)}>
      <svg viewBox="0 0 24 24"><path d="m6 10 6 6 6-6" /></svg>
    </button>
  </div>
{:else if category === "climate" && target?.writable}
  <div class="dc dc-group" role="group" aria-label="Target temperature" class:busy={busy(target.id)}>
    <button type="button" class="dc-btn" aria-label="Lower" disabled={offline} onclick={() => step(-0.5)}>
      <svg viewBox="0 0 24 24"><path d="M7 12h10" /></svg>
    </button>
    <span class="dc-value">{formatTemp(targetValue)}</span>
    <button type="button" class="dc-btn" aria-label="Raise" disabled={offline} onclick={() => step(0.5)}>
      <svg viewBox="0 0 24 24"><path d="M7 12h10M12 7v10" /></svg>
    </button>
  </div>
{/if}
