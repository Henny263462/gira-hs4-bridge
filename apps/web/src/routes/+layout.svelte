<script>
  import "../app.css";
  import { onMount } from "svelte";
  import { authStatus } from "$lib/api";

  const links = [
    { href: "/", label: "Dashboard" },
    { href: "/connections", label: "Connections" },
    { href: "/rooms", label: "Rooms" },
    { href: "/devices", label: "Devices" },
    { href: "/integrations", label: "Integrations" },
    { href: "/diagnostics", label: "Diagnostics" },
    { href: "/settings", label: "Settings" },
    { href: "/account", label: "Account" },
  ];

  let { children } = $props();
  let path = $state("/");
  let gated = $state(false);
  let ready = $state(false);

  onMount(async () => {
    path = window.location.pathname;
    const publicPath = path === "/login" || path === "/setup";
    gated = publicPath;
    try {
      const status = await authStatus();
      if (status.setupRequired && path !== "/setup") {
        window.location.replace("/setup");
        return;
      }
      if (!status.setupRequired && !status.authenticated && path !== "/login") {
        window.location.replace("/login");
        return;
      }
      if (status.authenticated && publicPath) {
        window.location.replace("/");
        return;
      }
      if (!status.setupRequired && path === "/setup") {
        window.location.replace("/login");
        return;
      }
    } catch {
      if (!publicPath) {
        window.location.replace("/login");
        return;
      }
    }
    ready = true;
  });
</script>

{#if ready}
  {#if gated}
    <main class="auth-shell">
      {@render children()}
    </main>
  {:else}
    <div class="shell">
      <nav class="nav">
        <p class="brand">Gira HomeServer</p>
        {#each links as link}
          <a href={link.href} class:active={path === link.href || (link.href !== "/" && path.startsWith(link.href))}>{link.label}</a>
        {/each}
      </nav>
      <main class="main">
        {@render children()}
      </main>
    </div>
  {/if}
{/if}
