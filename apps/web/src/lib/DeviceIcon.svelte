<script lang="ts">
  import { categoryOf } from "./deviceState.ts";

  let { device, size = 18 }: { device: { semanticType: string }; size?: number } = $props();

  const kind = $derived.by(() => {
    const type = device.semanticType;
    if (type === "window" || type === "contact") return "window";
    if (type === "dimmer") return "dimmer";
    if (type === "button") return "button";
    return categoryOf(device as never);
  });
</script>

<svg class="device-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
  {#if kind === "lights" || kind === "dimmer"}
    <path d="M9 18h6M10 21h4" />
    <path d="M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3Z" />
    {#if kind === "dimmer"}<path d="M12 6.5a3.5 3.5 0 0 1 3.5 3.5" />{/if}
  {:else if kind === "shading"}
    <rect x="4" y="3.5" width="16" height="3" rx="1" />
    <path d="M5.5 6.5v8h13v-8M5.5 10h13M12 14.5v3" />
    <circle cx="12" cy="19" r="1.4" />
  {:else if kind === "climate"}
    <path d="M10 4.5a2 2 0 0 1 4 0v9.3a4 4 0 1 1-4 0Z" />
    <path d="M12 9v7" />
  {:else if kind === "window"}
    <rect x="5" y="3.5" width="14" height="17" rx="1.5" />
    <path d="M12 3.5v17M5 12h14" />
  {:else if kind === "scenes" || kind === "button"}
    <path d="m12 3 2.4 5 5.4.6-4 3.7 1.1 5.4L12 15l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6Z" />
  {:else if kind === "sensors"}
    <circle cx="12" cy="12" r="2" />
    <path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14" />
  {:else}
    <rect x="4.5" y="4.5" width="15" height="15" rx="3" />
    <path d="M9 12h6" />
  {/if}
</svg>
