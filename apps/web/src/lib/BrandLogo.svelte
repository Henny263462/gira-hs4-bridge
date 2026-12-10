<script lang="ts">
  // Brand marks from simple-icons (CC0). HomeKit has no public mark there, so
  // it uses the Apple Home house on its orange tile.
  import { siHomeassistant, siHomebridge, siIobroker, siModelcontextprotocol } from "simple-icons";

  let { id, size = "" }: { id: string; size?: string } = $props();

  const HOUSE =
    "M12 2.6 1.9 10.4a.9.9 0 0 0 1.1 1.4L4 11v9.1c0 .8.6 1.4 1.4 1.4h4.4v-6.3h4.4v6.3h4.4c.8 0 1.4-.6 1.4-1.4V11l1 .8a.9.9 0 0 0 1.1-1.4Z";

  const brands: Record<string, { path: string; color: string; tile?: string; dark?: boolean }> = {
    homekit: { path: HOUSE, color: "#ffffff", tile: "linear-gradient(160deg, #ffb340, #ff8a00)" },
    homebridge: { path: siHomebridge.path, color: `#${siHomebridge.hex}`, dark: true },
    "home-assistant": { path: siHomeassistant.path, color: `#${siHomeassistant.hex}` },
    iobroker: { path: siIobroker.path, color: `#${siIobroker.hex}` },
    mcp: { path: siModelcontextprotocol.path, color: "currentColor", dark: true },
  };

  const brand = $derived(brands[id]);
</script>

<span
  class="integ-logo brand {size}"
  class:filled={Boolean(brand?.tile)}
  data-dark-brand={brand?.dark ? "" : undefined}
  style:background={brand?.tile}
  aria-hidden="true"
>
  {#if brand}
    <svg viewBox="0 0 24 24" style:fill={brand.color}><path d={brand.path} /></svg>
  {:else}
    <svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3" /></svg>
  {/if}
</span>
