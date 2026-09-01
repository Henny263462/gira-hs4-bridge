<h1>Settings</h1>
<p class="lead">The product host binds to loopback by default. Remote access needs an explicit bind plus login.</p>
<section class="card">
  <p>Environment variables live on the host, never in this browser.</p>
  <ul class="muted">
    <li>GIRA_HS_BIND=127.0.0.1</li>
    <li>GIRA_HS_HTTP_PORT=8787</li>
    <li>GIRA_HS_DATA_DIR=./data</li>
    <li>GIRA_HS_DEV_ORIGIN=http://localhost:5173 (Vite only)</li>
    <li>GIRA_HS_TRUST_PROXY=1 behind a trusted reverse proxy</li>
  </ul>
</section>
