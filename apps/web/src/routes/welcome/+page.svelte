<script>
  import Logo from "$lib/Logo.svelte";
  import Steps from "$lib/Steps.svelte";
  import { api, ApiError } from "$lib/api";
  import { refreshConnection } from "$lib/connection.svelte";
  import { DISTRIBUTION_NAMES, instance } from "$lib/instance.svelte";
  import { skipOnboarding } from "$lib/onboarding";
  import RemoteServerForm from "$lib/RemoteServerForm.svelte";

  const platformName = $derived(DISTRIBUTION_NAMES[instance.distribution] ?? "this platform");

  function remoteSaved(saved) {
    result = { devices: saved.remote?.deviceCount ?? 0, rooms: undefined };
    void refreshConnection().catch(() => undefined);
    phase = "done";
  }

  let host = $state("");
  let username = $state("");
  let password = $state("");
  let port = $state(443);
  let designId = $state("");
  let showAdvanced = $state(false);

  let phase = $state("form"); // form | connecting | done
  let error = $state("");
  let candidates = $state([]);
  let result = $state(null);
  let tasks = $state([
    { key: "cert", label: "Check certificate", state: "idle" },
    { key: "login", label: "Sign in & read project", state: "idle" },
    { key: "save", label: "Save connection", state: "idle" },
  ]);

  function mark(key, state) {
    tasks = tasks.map((task) => (task.key === key ? { ...task, state } : task));
  }

  function body(fingerprint) {
    return {
      name: "Home",
      host: host.trim(),
      port: Number(port) || 443,
      username: username.trim(),
      password,
      tls: { fingerprintSha256: fingerprint },
      rest: { enabled: false },
      primary: true,
      designId: designId.trim() || undefined,
    };
  }

  async function connect() {
    error = "";
    candidates = [];
    if (!host.trim() || !username.trim() || !password) {
      error = "Fill in address, user and password.";
      return;
    }
    phase = "connecting";
    tasks = tasks.map((task) => ({ ...task, state: "idle" }));
    let step = "cert";
    try {
      mark("cert", "run");
      const probe = await api("/api/v1/connections/tls-probe", {
        method: "POST",
        body: JSON.stringify({ host: host.trim(), port: Number(port) || 443 }),
      });
      const fingerprint = probe.authorized ? undefined : probe.fingerprintSha256;
      mark("cert", "ok");

      step = "login";
      mark("login", "run");
      const test = await api("/api/v1/connections/test", {
        method: "POST",
        body: JSON.stringify(body(fingerprint)),
      });
      if (test.designId) designId = test.designId;
      mark("login", "ok");

      step = "save";
      mark("save", "run");
      await api("/api/v1/connections", { method: "PUT", body: JSON.stringify(body(fingerprint)) });
      mark("save", "ok");

      result = { rooms: test.roomCount ?? 0, devices: test.deviceCount ?? 0 };
      await refreshConnection();
      setTimeout(() => (phase = "done"), 450);
    } catch (err) {
      mark(step, "fail");
      if (err instanceof ApiError && err.candidateDesignIds?.length) {
        candidates = err.candidateDesignIds;
        error = "Several designs found — pick yours.";
      } else {
        error = err instanceof Error ? err.message : "Connection failed";
      }
      setTimeout(() => (phase = "form"), 900);
    }
  }

  function pick(id) {
    designId = id;
    candidates = [];
    void connect();
  }

  function skip() {
    skipOnboarding();
    window.location.replace("/");
  }
</script>

<div class="onboarding">
  <Steps steps={["Account", instance.mode === "client" ? "Bridge server" : "HomeServer", "Done"]} current={phase === "done" ? 2 : 1} />

  {#if phase === "done"}
    <section class="card auth-card onboarding-done">
      <div class="done-badge" aria-hidden="true">
        <svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
      </div>
      <h1>You’re connected</h1>
      <div class="done-stats">
        {#if result?.rooms !== undefined}<div><strong>{result.rooms}</strong><span>Rooms</span></div>{/if}
        <div><strong>{result?.devices ?? 0}</strong><span>Devices</span></div>
      </div>
      <button class="btn lg block" onclick={() => window.location.replace("/")}>Open dashboard</button>
    </section>
  {:else if instance.mode === "client"}
    <section class="card auth-card">
      <div class="auth-brand">
        <Logo size={44} />
        <h1>Connect to bridge server</h1>
        <p>This {platformName} instance runs as a client. It uses another Gira Bridge that is connected to the HomeServer.</p>
      </div>
      <RemoteServerForm onsaved={remoteSaved} />
    </section>
    <button class="link-btn" onclick={skip}>Skip for now</button>
  {:else}
    <section class="card auth-card" aria-busy={phase === "connecting"}>
      <div class="auth-brand">
        <Logo size={44} />
        <h1>Connect HomeServer</h1>
        <p>Use a HomeServer user with QuadClient access.</p>
      </div>

      {#if phase === "connecting"}
        <ul class="task-list" aria-live="polite">
          {#each tasks as task (task.key)}
            <li data-state={task.state}>
              <span class="task-icon" aria-hidden="true">
                {#if task.state === "run"}
                  <span class="spinner"></span>
                {:else if task.state === "ok"}
                  <svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
                {:else if task.state === "fail"}
                  <svg viewBox="0 0 24 24"><path d="M17 7 7 17M7 7l10 10" /></svg>
                {/if}
              </span>
              {task.label}
            </li>
          {/each}
        </ul>
      {:else}
        <form onsubmit={(event) => { event.preventDefault(); void connect(); }}>
          <label class="field">
            <span>Address</span>
            <input bind:value={host} placeholder="192.168.1.10" inputmode="url" spellcheck="false" autocomplete="off" required />
          </label>
          <div class="field-pair">
            <label class="field">
              <span>User</span>
              <input bind:value={username} autocomplete="off" spellcheck="false" required />
            </label>
            <label class="field">
              <span>Password</span>
              <input type="password" bind:value={password} autocomplete="off" required />
            </label>
          </div>

          <button type="button" class="disclosure" aria-expanded={showAdvanced} onclick={() => (showAdvanced = !showAdvanced)}>
            Advanced
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </button>
          {#if showAdvanced}
            <div class="field-pair advanced">
              <label class="field">
                <span>Port</span>
                <input type="number" min="1" max="65535" bind:value={port} />
              </label>
              <label class="field">
                <span>Design ID</span>
                <input bind:value={designId} placeholder="auto" spellcheck="false" />
              </label>
            </div>
          {/if}

          {#if candidates.length}
            <div class="chip-row">
              {#each candidates as id}
                <button type="button" class="btn ghost compact" onclick={() => pick(id)}>Design {id}</button>
              {/each}
            </div>
          {/if}
          {#if error}<p class="error">{error}</p>{/if}

          <button class="btn lg" type="submit">Connect</button>
        </form>
      {/if}
    </section>
    {#if phase === "form"}
      <button class="link-btn" onclick={skip}>Skip for now</button>
    {/if}
  {/if}
</div>
