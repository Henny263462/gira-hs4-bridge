<script>
  import { api } from "$lib/api";

  let name = $state("Home");
  let host = $state("");
  let port = $state(443);
  let username = $state("");
  let password = $state("");
  let fingerprint = $state("");
  let restEnabled = $state(false);
  let message = $state("");
  let connections = $state([]);

  async function load() {
    connections = await api("/api/v1/connections");
  }

  async function save() {
    message = "";
    try {
      await api("/api/v1/connections", {
        method: "PUT",
        body: JSON.stringify({
          name,
          host,
          port: Number(port),
          username,
          password,
          tls: { fingerprintSha256: fingerprint || undefined },
          rest: { enabled: restEnabled },
          primary: true,
        }),
      });
      message = "Saved and connected.";
      await load();
    } catch (error) {
      message = error instanceof Error ? error.message : "Failed";
    }
  }

  void load();
</script>

<h1>Connections</h1>
<p class="lead">TLS stays on. Self-signed HomeServers need an explicit certificate fingerprint.</p>

<section class="card" style="max-width: 560px;">
  <div class="field"><span>Name</span><input bind:value={name} /></div>
  <div class="field"><span>Host</span><input bind:value={host} placeholder="192.168.1.10" /></div>
  <div class="field"><span>Port</span><input type="number" bind:value={port} /></div>
  <div class="field"><span>Username</span><input bind:value={username} /></div>
  <div class="field"><span>Password</span><input type="password" bind:value={password} /></div>
  <div class="field"><span>TLS SHA-256 fingerprint</span><input bind:value={fingerprint} placeholder="optional pin for self-signed" /></div>
  <div class="field"><span>REST v2 enrichment</span>
    <label class="muted"><input type="checkbox" bind:checked={restEnabled} /> Enable optional IoT REST (QC stays canonical)</label>
  </div>
  <button class="btn" onclick={save}>Save connection</button>
  {#if message}<p class="muted">{message}</p>{/if}
</section>

{#if connections.length}
  <h2>Configured</h2>
  {#each connections as connection}
    <section class="card">
      <h3>{connection.name}</h3>
      <p class="muted">{connection.host}:{connection.port}</p>
    </section>
  {/each}
{/if}
