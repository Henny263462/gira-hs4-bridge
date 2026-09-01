<script>
  import { api } from "$lib/api";

  let username = $state("");
  let password = $state("");
  let passwordConfirm = $state("");
  let error = $state("");
  let busy = $state(false);

  async function submit() {
    error = "";
    if (!username.trim()) {
      error = "Username is required.";
      return;
    }
    if (password.length < 8) {
      error = "Password must be at least 8 characters.";
      return;
    }
    if (password !== passwordConfirm) {
      error = "Passwords do not match.";
      return;
    }
    busy = true;
    try {
      await api("/api/v1/auth/setup", {
        method: "POST",
        body: JSON.stringify({ username, password, passwordConfirm }),
      });
      window.location.replace("/");
    } catch (err) {
      error = err instanceof Error ? err.message : "Setup failed";
      busy = false;
    }
  }
</script>

<section class="card auth-card" aria-busy={busy}>
  <div class="auth-brand">
    <span class="boot-mark" aria-hidden="true"></span>
    Gira HomeServer
  </div>
  <h1>Create administrator</h1>
  <p class="lead">This is the first account on this bridge. Setup is available only once.</p>
  <form onsubmit={(event) => { event.preventDefault(); void submit(); }}>
    <div class="field"><span>Username</span><input bind:value={username} autocomplete="username" spellcheck="false" required disabled={busy} /></div>
    <div class="field"><span>Password (min. 8 characters)</span><input type="password" bind:value={password} autocomplete="new-password" minlength="8" required disabled={busy} /></div>
    <div class="field"><span>Confirm password</span><input type="password" bind:value={passwordConfirm} autocomplete="new-password" minlength="8" required disabled={busy} /></div>
    {#if error}<p class="error">{error}</p>{/if}
    <button class="btn" class:loading={busy} type="submit" disabled={busy}>
      {busy ? "Creating…" : "Create account"}
    </button>
  </form>
</section>
