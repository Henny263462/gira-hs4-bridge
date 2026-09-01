<script>
  import { api } from "$lib/api";

  let username = $state("");
  let password = $state("");
  let error = $state("");

  async function submit() {
    error = "";
    try {
      await api("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      window.location.replace("/");
    } catch (err) {
      error = err instanceof Error ? err.message : "Login failed";
    }
  }
</script>

<section class="card auth-card">
  <h1>Sign in</h1>
  <p class="lead">Local administrator account for this Gira bridge.</p>
  <form onsubmit={(event) => { event.preventDefault(); void submit(); }}>
    <div class="field"><span>Username</span><input bind:value={username} autocomplete="username" /></div>
    <div class="field"><span>Password</span><input type="password" bind:value={password} autocomplete="current-password" /></div>
    {#if error}<p class="muted">{error}</p>{/if}
    <button class="btn" type="submit">Continue</button>
  </form>
</section>
