<script>
  import { api } from "$lib/api";
  import SkeletonGrid from "$lib/SkeletonGrid.svelte";

  let rooms = $state([]);
  let loaded = $state(false);
  void api("/api/v1/rooms")
    .then((value) => (rooms = value))
    .finally(() => (loaded = true));
</script>

<h1>Rooms</h1>
<p class="lead">Visible QuadClient rooms for the signed-in user group.</p>
{#if !loaded}
  <SkeletonGrid />
{:else if !rooms.length}
  <p class="muted">No rooms yet.</p>
{:else}
  <div class="grid">
    {#each rooms as room}
      <a class="card" href="/devices?room={room.id}">
        <h3>{room.name}</h3>
        <p class="muted">{room.floorId}</p>
      </a>
    {/each}
  </div>
{/if}
