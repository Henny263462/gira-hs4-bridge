<h1>Settings</h1>
<p class="lead">The daemon binds to loopback by default. External exposure requires an access token.</p>
<section class="card">
  <p>Environment variables live in <code>.env</code> on the server host, never in this browser.</p>
  <ul class="muted">
    <li>GIRA_HS_BIND=127.0.0.1</li>
    <li>GIRA_HS_HTTP_PORT=8787</li>
    <li>GIRA_HS_DATA_DIR=./data</li>
    <li>GIRA_HS_ACCESS_TOKEN only when binding beyond loopback</li>
  </ul>
</section>
