<script>
  import { api } from "$lib/api";
  let rooms = $state([]);
  void api("/api/v1/rooms").then((value) => (rooms = value));
</script>

<h1>Rooms</h1>
<p class="lead">Visible QuadClient rooms for the signed-in user group.</p>
<div class="grid">
  {#each rooms as room}
    <a class="card" href="/devices?room={room.id}">
      <h3>{room.name}</h3>
      <p class="muted">{room.floorId}</p>
    </a>
  {/each}
</div>
