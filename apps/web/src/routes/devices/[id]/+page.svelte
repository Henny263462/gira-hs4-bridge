<script>
  import { onMount } from "svelte";
  import { api } from "$lib/api";

  let device = $state(null);
  let error = $state("");

  async function load() {
    const id = decodeURIComponent(window.location.pathname.split("/").filter(Boolean).pop() ?? "");
    device = await api(`/api/v1/devices/${encodeURIComponent(id)}`);
  }

  async function write(capability, value) {
    error = "";
    try {
      await api(`/api/v1/devices/${encodeURIComponent(device.id)}/capabilities/${encodeURIComponent(capability.id)}`, {
        method: "PUT",
        body: JSON.stringify({ value }),
      });
    } catch (err) {
      error = err instanceof Error ? err.message : "Write failed";
    }
  }

  onMount(() => {
    void load();
  });
</script>

{#if device}
  <h1>{device.name}</h1>
  <p class="lead">{device.semanticType} · {device.templateId}</p>
  {#if error}<p class="muted">{error}</p>{/if}
  <div class="grid">
    {#each device.capabilities as capability}
      <section class="card">
        <h3>{capability.kind}</h3>
        <p class="muted">{capability.slot} {capability.writable ? "writable" : "read-only"}</p>
        {#if capability.writable && (capability.kind === "on" || capability.kind === "binary")}
          <div class="row">
            <button class="btn" onclick={() => write(capability, 1)}>On</button>
            <button class="btn ghost" onclick={() => write(capability, 0)}>Off</button>
          </div>
        {:else if capability.writable}
          <button class="btn" onclick={() => write(capability, 1)}>Set 1</button>
        {/if}
      </section>
    {/each}
  </div>
{/if}
