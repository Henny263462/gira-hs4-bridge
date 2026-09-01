<script>
  import { api } from "$lib/api";

  let username = $state("");
  let password = $state("");
  let passwordConfirm = $state("");
  let error = $state("");

  async function submit() {
    error = "";
    if (password !== passwordConfirm) {
      error = "Passwords do not match.";
      return;
    }
    try {
      await api("/api/v1/auth/setup", {
        method: "POST",
        body: JSON.stringify({ username, password, passwordConfirm }),
      });
      window.location.replace("/");
    } catch (err) {
      error = err instanceof Error ? err.message : "Setup failed";
    }
  }
</script>

<section class="card auth-card">
  <h1>Create administrator</h1>
  <p class="lead">This is the first account on this bridge. Setup is available only once.</p>
  <form onsubmit={(event) => { event.preventDefault(); void submit(); }}>
    <div class="field"><span>Username</span><input bind:value={username} autocomplete="username" /></div>
    <div class="field"><span>Password</span><input type="password" bind:value={password} autocomplete="new-password" /></div>
    <div class="field"><span>Confirm password</span><input type="password" bind:value={passwordConfirm} autocomplete="new-password" /></div>
    {#if error}<p class="muted">{error}</p>{/if}
    <button class="btn" type="submit">Create account</button>
  </form>
</section>
