<script>
  import { api } from "$lib/api";
  let diagnostics = $state({});
  let loaded = $state(false);
  void api("/api/v1/diagnostics")
    .then((value) => (diagnostics = value))
    .finally(() => (loaded = true));
</script>

<h1>Diagnostics</h1>
<p class="lead">Operational facts only. Session keys, passwords, and tokens are never shown.</p>
<section class="card" aria-busy={!loaded}>
  {#if !loaded}
    <div class="loading-block" role="status">
      <span class="spinner lg" aria-hidden="true"></span>
      <span>Loading diagnostics…</span>
    </div>
  {:else}
    <table>
      <tbody>
        {#each Object.entries(diagnostics) as [key, value]}
          <tr>
            <th>{key}</th>
            <td>{String(value ?? "—")}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
</section>
