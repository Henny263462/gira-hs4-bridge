<script>
  import { api, authStatus } from "$lib/api";

  let username = $state("");
  let currentPassword = $state("");
  let newPassword = $state("");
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

<h1>Account</h1>
<p class="lead">Passwords are stored as Argon2id hashes. Sessions live in HttpOnly cookies.</p>

<section class="card form-card" aria-busy={Boolean(busy)}>
  <p>Signed in as <strong>{username || "…"}</strong></p>
  <div class="field"><span>Current password</span><input type="password" bind:value={currentPassword} disabled={Boolean(busy)} /></div>
  <div class="field"><span>New password</span><input type="password" bind:value={newPassword} disabled={Boolean(busy)} /></div>
  <div class="row">
    <button class="btn" class:loading={busy === "password"} disabled={Boolean(busy)} onclick={changePassword}>
      {busy === "password" ? "Updating…" : "Change password"}
    </button>
    <button class="btn ghost" class:loading={busy === "logout"} disabled={Boolean(busy)} onclick={logout}>
      {busy === "logout" ? "Signing out…" : "Log out"}
    </button>
  </div>
  {#if message}<p class={messageKind === "ok" ? "ok" : "error"}>{message}</p>{/if}
</section>
