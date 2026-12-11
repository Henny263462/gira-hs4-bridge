<script>
  import Logo from "$lib/Logo.svelte";
  import Steps from "$lib/Steps.svelte";
  import { onMount } from "svelte";
  import { api } from "$lib/api";

  let username = $state("admin");
  let password = $state("");
  let passwordConfirm = $state("");
  let error = $state("");
  let busy = $state(false);
  let setupCode = $state("");
  let codeRequired = $state(false);

  onMount(async () => {
    try {
      const status = await api("/api/v1/auth/status");
      codeRequired = Boolean(status.setupCodeRequired);
    } catch {
      codeRequired = false;
    }
  });

  const strong = $derived(password.length >= 8);
  const matches = $derived(passwordConfirm.length > 0 && password === passwordConfirm);

  async function submit() {
    error = "";
    if (!username.trim()) return (error = "Username required");
    if (!strong) return (error = "At least 8 characters");
    if (!matches) return (error = "Passwords don’t match");
    if (codeRequired && !setupCode.trim()) return (error = "Enter the setup code from the bridge log");
    busy = true;
    try {
      await api("/api/v1/auth/setup", {
        method: "POST",
        body: JSON.stringify({
          username,
          password,
          passwordConfirm,
          ...(codeRequired ? { setupCode } : {}),
        }),
      });
      window.location.replace("/welcome");
    } catch (err) {
      error = err instanceof Error ? err.message : "Setup failed";
      busy = false;
    }
  }
</script>

<div class="onboarding">
  <Steps steps={["Account", "HomeServer", "Done"]} current={0} />

  <section class="card auth-card" aria-busy={busy}>
    <div class="auth-brand">
      <Logo size={44} />
      <h1>Welcome</h1>
      <p>Create your admin login.</p>
    </div>
    <form onsubmit={(event) => { event.preventDefault(); void submit(); }}>
      {#if codeRequired}
        <label class="field">
          <span>Setup code</span>
          <input bind:value={setupCode} placeholder="XXXX-XXXX" autocomplete="one-time-code" spellcheck="false" autocapitalize="characters" required disabled={busy} />
          <small class="field-hint">You are setting up from another device. The code is printed in the bridge log (Homebridge log, add-on log, ioBroker log or terminal).</small>
        </label>
      {/if}
      <label class="field">
        <span>Username</span>
        <input bind:value={username} autocomplete="username" spellcheck="false" required disabled={busy} />
      </label>
      <label class="field">
        <span>Password</span>
        <input type="password" bind:value={password} autocomplete="new-password" placeholder="Min. 8 characters" required disabled={busy} />
      </label>
      <label class="field">
        <span>Repeat password</span>
        <input type="password" bind:value={passwordConfirm} autocomplete="new-password" required disabled={busy} />
      </label>
      <ul class="pw-hints" aria-live="polite">
        <li class:met={strong}>8+ characters</li>
        <li class:met={matches}>Passwords match</li>
      </ul>
      {#if error}<p class="error">{error}</p>{/if}
      <button class="btn lg" class:loading={busy} type="submit" disabled={busy}>
        {busy ? "Creating…" : "Continue"}
      </button>
    </form>
  </section>
</div>
