<script>
  import { api, authStatus } from "$lib/api";

  let username = $state("");
  let currentPassword = $state("");
  let newPassword = $state("");
  let repeatPassword = $state("");
  const canSave = $derived(currentPassword.length > 0 && newPassword.length >= 8 && newPassword === repeatPassword);
  let message = $state("");
  let messageKind = $state("ok");
  let busy = $state("");

  async function load() {
    const status = await authStatus();
    username = status.username ?? "";
  }

  async function changePassword() {
    message = "";
    busy = "password";
    try {
      await api("/api/v1/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      currentPassword = "";
      newPassword = "";
      repeatPassword = "";
      messageKind = "ok";
      message = "Password updated.";
    } catch (error) {
      messageKind = "error";
      message = error instanceof Error ? error.message : "Failed";
    } finally {
      busy = "";
    }
  }

  async function logout() {
    busy = "logout";
    try {
      await api("/api/v1/auth/logout", { method: "POST" });
      window.location.replace("/login");
    } catch (error) {
      messageKind = "error";
      message = error instanceof Error ? error.message : "Failed";
      busy = "";
    }
  }

  void load();
</script>

<div class="page-heading"><h1>Account</h1></div>

<div class="account-layout">
  <section class="card profile-card">
    <span class="avatar lg">{username.slice(0, 1) || "?"}</span>
    <div>
      <strong>{username || "…"}</strong>
      <span class="muted">Administrator</span>
    </div>
    <button class="btn ghost" class:loading={busy === "logout"} disabled={Boolean(busy)} onclick={logout}>Log out</button>
  </section>

  <section class="card" aria-busy={Boolean(busy)}>
    <h2 class="card-title">Change password</h2>
    <form class="stack" onsubmit={(event) => { event.preventDefault(); if (canSave) void changePassword(); }}>
      <label class="field"><span>Current password</span><input type="password" autocomplete="current-password" bind:value={currentPassword} disabled={Boolean(busy)} /></label>
      <div class="field-pair">
        <label class="field"><span>New password</span><input type="password" autocomplete="new-password" bind:value={newPassword} disabled={Boolean(busy)} /></label>
        <label class="field"><span>Repeat</span><input type="password" autocomplete="new-password" bind:value={repeatPassword} disabled={Boolean(busy)} /></label>
      </div>
      <ul class="pw-hints">
        <li class:met={newPassword.length >= 8}>8+ characters</li>
        <li class:met={newPassword.length > 0 && newPassword === repeatPassword}>Passwords match</li>
      </ul>
      <div class="form-actions">
        {#if message}<p class={messageKind === "ok" ? "ok" : "error"}>{message}</p>{/if}
        <span class="spacer"></span>
        <button class="btn" class:loading={busy === "password"} disabled={Boolean(busy) || !canSave} type="submit">Update</button>
      </div>
    </form>
  </section>
</div>
