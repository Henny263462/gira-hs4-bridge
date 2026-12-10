<script lang="ts">
  import DeviceControl from "./DeviceControl.svelte";
  import DeviceIcon from "./DeviceIcon.svelte";
  import { openDeviceMenu } from "./contextMenu.svelte.ts";
  import { deviceRooms } from "./home.svelte.ts";
  import { capabilityOf, categoryOf, isOn, stateText, type DeviceWithState } from "./deviceState.ts";

  let { device, showRoom = false }: { device: DeviceWithState; showRoom?: boolean } = $props();

  const on = $derived(isOn(device));
  const category = $derived(categoryOf(device));
  const alert = $derived(category === "sensors" && on);
  const dimmable = $derived(Boolean(capabilityOf(device, "brightness")?.writable));
  const sub = $derived([stateText(device), showRoom ? deviceRooms(device) : ""].filter(Boolean).join(" · "));
  const href = $derived(`/devices/${encodeURIComponent(device.id)}`);
</script>

<article
  class="tile"
  class:on={on && category === "lights"}
  class:alert
  oncontextmenu={(event) => openDeviceMenu(event, device.id)}
>
  <div class="tile-top">
    <a class="tile-icon" {href} aria-label="Open {device.name}"><DeviceIcon {device} /></a>
    <DeviceControl {device} />
  </div>
  <a class="tile-text" {href}>
    <strong>{device.name}</strong>
    <span>{sub}</span>
  </a>
  {#if dimmable}
    <div class="tile-slider"><DeviceControl {device} slider /></div>
  {/if}
</article>
