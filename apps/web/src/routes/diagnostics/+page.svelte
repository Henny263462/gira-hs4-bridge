<script>
  import { api } from "$lib/api";
  let diagnostics = $state({});
  void api("/api/v1/diagnostics").then((value) => (diagnostics = value));
</script>

<h1>Diagnostics</h1>
<p class="lead">Operational facts only. Session keys, passwords, and tokens are never shown.</p>
<section class="card">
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
</section>
