<script>
  import Logo from "$lib/Logo.svelte";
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
    <Logo size={44} />
    <h1>Sign in</h1>
    <p>Gira HomeServer Bridge</p>
  </div>
  <form onsubmit={(event) => { event.preventDefault(); void submit(); }}>
    <label class="field">
      <span>Username</span>
      <input bind:value={username} autocomplete="username" spellcheck="false" required disabled={busy} />
    </label>
    <label class="field">
      <span>Password</span>
      <input type="password" bind:value={password} autocomplete="current-password" required disabled={busy} />
    </label>
    {#if error}<p class="error">{error}</p>{/if}
    <button class="btn lg" class:loading={busy} type="submit" disabled={busy}>
      {busy ? "Signing in…" : "Sign in"}
    </button>
  </form>
</section>
