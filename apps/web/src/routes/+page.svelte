<script>
  import { onMount } from "svelte";
  import { api } from "$lib/api";
  import { connectEvents } from "$lib/ws";

  let status = $state("disconnected");
  let devices = $state([]);
  let rooms = $state([]);
  let diagnostics = $state({});

  onMount(() => {
    const load = async () => {
      status = (await api("/api/v1/status")).status;
      devices = await api("/api/v1/devices");
      rooms = await api("/api/v1/rooms");
      diagnostics = await api("/api/v1/diagnostics");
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

<div class="grid">
  <section class="card">
    <h2>Connection</h2>
    <span class="pill">{status}</span>
    <p class="muted">Project {diagnostics.projectId ?? "—"}</p>
  </section>
  <section class="card">
    <h2>Rooms</h2>
    <p>{rooms.length}</p>
  </section>
  <section class="card">
    <h2>Devices</h2>
    <p>{devices.length}</p>
  </section>
  <section class="card">
    <h2>Unknown templates</h2>
    <p>{diagnostics.unknownTemplateCount ?? 0}</p>
  </section>
</div>
