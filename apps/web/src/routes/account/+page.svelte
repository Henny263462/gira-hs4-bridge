<script>
  import { api, authStatus } from "$lib/api";

  let username = $state("");
  let currentPassword = $state("");
  let newPassword = $state("");
  let message = $state("");

  async function load() {
    const status = await authStatus();
    username = status.username ?? "";
  }

  async function changePassword() {
    message = "";
    try {
      await api("/api/v1/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      currentPassword = "";
      newPassword = "";
      message = "Password updated.";
    } catch (error) {
      message = error instanceof Error ? error.message : "Failed";
    }
  }

  async function logout() {
    await api("/api/v1/auth/logout", { method: "POST" });
    window.location.replace("/login");
  }

  void load();
</script>

<h1>Account</h1>
<p class="lead">Passwords are stored as Argon2id hashes. Sessions live in HttpOnly cookies.</p>

<section class="card" style="max-width: 520px;">
  <p>Signed in as <strong>{username}</strong></p>
  <div class="field"><span>Current password</span><input type="password" bind:value={currentPassword} /></div>
  <div class="field"><span>New password</span><input type="password" bind:value={newPassword} /></div>
  <div class="row">
    <button class="btn" onclick={changePassword}>Change password</button>
    <button class="btn ghost" onclick={logout}>Log out</button>
  </div>
  {#if message}<p class="muted">{message}</p>{/if}
</section>
