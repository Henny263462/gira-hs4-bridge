<script>
  import { onMount } from "svelte";
  import { api } from "$lib/api";
  import { connectEvents } from "$lib/ws";
  import SkeletonGrid from "$lib/SkeletonGrid.svelte";

  let status = $state("disconnected");
  let devices = $state([]);
  let rooms = $state([]);
  let diagnostics = $state({});
  let loaded = $state(false);

  onMount(() => {
    const load = async () => {
      try {
        status = (await api("/api/v1/status")).status;
        devices = await api("/api/v1/devices");
        rooms = await api("/api/v1/rooms");
        diagnostics = await api("/api/v1/diagnostics");
      } finally {
        loaded = true;
      }
    };
    void load();
    return connectEvents((event) => {
      if (event.type === "connection" && event.payload.status) {
        status = String(event.payload.status);
      }
    });
  });
</script>

<h1>Dashboard</h1>
<p class="lead">A quiet overview of the connected HomeServer — not a crowded control wall.</p>

{#if !loaded}
  <SkeletonGrid />
{:else}
  <div class="grid">
    <section class="card">
      <h2>Connection</h2>
      <span class="pill" data-live={status}>{status}</span>
      <p class="muted">Project {diagnostics.projectId ?? "—"}</p>
    </section>
    <section class="card">
      <h2>Rooms</h2>
      <p class="stat">{rooms.length}</p>
    </section>
    <section class="card">
      <h2>Devices</h2>
      <p class="stat">{devices.length}</p>
    </section>
    <section class="card">
      <h2>Unknown templates</h2>
      <p class="stat">{diagnostics.unknownTemplateCount ?? 0}</p>
    </section>
  </div>
{/if}
