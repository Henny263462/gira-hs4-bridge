<script lang="ts">
  import { goto } from "$app/navigation";
  import { connection } from "./connection.svelte.ts";
  import { capabilityOf, isOn } from "./deviceState.ts";
  import { closeDeviceMenu, deviceMenu } from "./contextMenu.svelte.ts";
  import { findDevice, home, notify, setCapability, setDeviceHidden } from "./home.svelte.ts";

  let menu: HTMLDivElement | undefined = $state();
  let pos = $state({ x: 0, y: 0 });

  const device = $derived(deviceMenu.open ? findDevice(deviceMenu.deviceId) : undefined);
  const power = $derived(device && !device.hidden ? capabilityOf(device, "on", "binary") : undefined);
  const canSwitch = $derived(Boolean(power?.writable) && connection.status === "ready");
  const lit = $derived(device ? isOn(device) : false);

  // Keep the menu inside the viewport once its size is known.
  $effect(() => {
    if (!deviceMenu.open || !menu) return;
    const { width, height } = menu.getBoundingClientRect();
    pos = {
      x: Math.min(deviceMenu.x, window.innerWidth - width - 8),
      y: Math.min(deviceMenu.y, window.innerHeight - height - 8),
    };
    menu.querySelector<HTMLElement>("[role=menuitem]")?.focus();
  });

  $effect(() => {
    if (!deviceMenu.open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      if (event.type === "pointerdown" && menu?.contains(event.target as Node)) return;
      closeDeviceMenu();
    };
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("keydown", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("pointerdown", close, true);
      window.removeEventListener("keydown", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  });

  function run(action: () => void | Promise<void>) {
    closeDeviceMenu();
    void action();
  }

  async function copyId() {
    if (!device) return;
    try {
      await navigator.clipboard.writeText(device.id);
      notify("Device ID copied");
    } catch {
      notify(device.id);
    }
  }

  function onKeydown(event: KeyboardEvent) {
    if (!menu || !["ArrowDown", "ArrowUp"].includes(event.key)) return;
    event.preventDefault();
    const items = [...menu.querySelectorAll<HTMLElement>("[role=menuitem]")];
    const index = items.indexOf(document.activeElement as HTMLElement);
    const next = event.key === "ArrowDown" ? index + 1 : index - 1;
    items[(next + items.length) % items.length]?.focus();
  }
</script>

{#if deviceMenu.open && device}
  <div
    bind:this={menu}
    class="ctx-menu"
    role="menu"
    tabindex="-1"
    aria-label={device.name}
    style="left: {pos.x || deviceMenu.x}px; top: {pos.y || deviceMenu.y}px"
    onkeydown={onKeydown}
  >
    <div class="ctx-title">{device.name}</div>
    <button role="menuitem" type="button" onclick={() => run(() => goto(`/devices/${encodeURIComponent(device.id)}`))}>
      <svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-8 8M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
      Open details
    </button>
    <button
      role="menuitem"
      type="button"
      onclick={() => run(() => goto(`/activity?device=${encodeURIComponent(device.id)}`))}
    >
      <svg viewBox="0 0 24 24"><path d="M12 7v5l3 2" /><circle cx="12" cy="12" r="8.5" /></svg>
      Show history
    </button>
    {#if power}
      <button
        role="menuitem"
        type="button"
        disabled={!canSwitch || Boolean(home.pending[`${device.id}|${power.id}`])}
        onclick={() => run(() => setCapability(device, power, lit ? 0 : 1))}
      >
        <svg viewBox="0 0 24 24"><path d="M12 3.5v8M7.2 6.6a7 7 0 1 0 9.6 0" /></svg>
        {lit ? "Turn off" : "Turn on"}
      </button>
    {/if}
    <button role="menuitem" type="button" onclick={() => run(copyId)}>
      <svg viewBox="0 0 24 24"><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" /></svg>
      Copy device ID
    </button>
    <hr />
    {#if device.hidden}
      <button role="menuitem" type="button" onclick={() => run(() => setDeviceHidden(device, false))}>
        <svg viewBox="0 0 24 24"><path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="2.8" /></svg>
        Use device again
      </button>
    {:else}
      <button role="menuitem" type="button" class="danger" onclick={() => run(() => setDeviceHidden(device, true))}>
        <svg viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 5.6A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3 3.8M6.4 6.4C3.9 8.1 2.5 12 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4.2-1M9.9 9.9a2.8 2.8 0 0 0 4 4" /></svg>
        Hide and don't use
      </button>
    {/if}
  </div>
{/if}

{#if home.notice}
  {#key home.notice.id}
    <div class="toast" role="status">
      <span>{home.notice.text}</span>
      {#if home.notice.undo}
        <button
          type="button"
          onclick={() => {
            const undo = home.notice?.undo;
            home.notice = null;
            undo?.();
          }}>Undo</button
        >
      {/if}
    </div>
  {/key}
{/if}
