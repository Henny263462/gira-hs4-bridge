<script>
  import { api } from "$lib/api";

  let username = $state("");
  let password = $state("");
  let error = $state("");
  let busy = $state(false);

  async function submit() {
    error = "";
    busy = true;
    try {
      await api("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      window.location.replace("/");
    } catch (err) {
      error = err instanceof Error ? err.message : "Login failed";
      busy = false;
    }
  }
</script>

<section class="card auth-card" aria-busy={busy}>
  <div class="auth-brand">
    <span class="boot-mark" aria-hidden="true"></span>
    Gira HomeServer
  </div>
  <h1>Sign in</h1>
  <p class="lead">Local administrator account for this Gira bridge.</p>
  <form onsubmit={(event) => { event.preventDefault(); void submit(); }}>
    <div class="field"><span>Username</span><input bind:value={username} autocomplete="username" spellcheck="false" disabled={busy} /></div>
    <div class="field"><span>Password</span><input type="password" bind:value={password} autocomplete="current-password" disabled={busy} /></div>
    {#if error}<p class="error">{error}</p>{/if}
    <button class="btn" class:loading={busy} type="submit" disabled={busy}>
      {busy ? "Signing in…" : "Continue"}
    </button>
  </form>
</section>
