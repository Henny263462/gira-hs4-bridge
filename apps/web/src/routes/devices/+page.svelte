<script>
  import { onMount } from "svelte";
  import { api } from "$lib/api";

  let devices = $state([]);
  let room = $state(null);
  let visible = $derived(room ? devices.filter((device) => device.roomIds?.includes(room)) : devices);

  onMount(() => {
    room = new URLSearchParams(window.location.search).get("room");
    void api("/api/v1/devices").then((value) => (devices = value));
  });
</script>

<h1>Devices</h1>
<p class="lead">Canonical device definitions. A device can appear in more than one placement.</p>
<div class="grid">
  {#each visible as device}
    <a class="card" href="/devices/{encodeURIComponent(device.id)}">
      <h3>{device.name}</h3>
      <p class="muted">{device.semanticType} · {device.templateId}</p>
    </a>
  {/each}
</div>
