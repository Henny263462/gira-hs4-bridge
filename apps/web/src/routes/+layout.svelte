<script>
  import "../app.css";
  import { onMount } from "svelte";
  import { page } from "$app/state";
  import { authStatus } from "$lib/api";
  import { attachRipples } from "$lib/ripple";
  import NavIcon from "$lib/NavIcon.svelte";

  const links = [
    { href: "/", label: "Dashboard", icon: "dashboard" },
    { href: "/connections", label: "Connections", icon: "connections" },
    { href: "/rooms", label: "Rooms", icon: "rooms" },
    { href: "/devices", label: "Devices", icon: "devices" },
    { href: "/integrations", label: "Integrations", icon: "integrations" },
    { href: "/developer", label: "Developer", icon: "developer" },
    { href: "/diagnostics", label: "Diagnostics", icon: "diagnostics" },
    { href: "/settings", label: "Settings", icon: "settings" },
    { href: "/account", label: "Account", icon: "account" },
  ];

  let { children } = $props();
  let gated = $state(false);
  let ready = $state(false);
  let path = $derived(page.url.pathname);

  onMount(() => {
    const stopRipple = attachRipples();
    void (async () => {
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
    })();
    return stopRipple;
  });
</script>

{#if !ready}
  <div class="boot" role="status" aria-live="polite">
    <div class="boot-card">
      <span class="boot-mark" aria-hidden="true"></span>
      <span class="spinner lg" aria-hidden="true"></span>
      <p class="muted">Loading Gira HomeServer…</p>
    </div>
  </div>
{:else if gated}
  <main class="auth-shell">
    {@render children()}
  </main>
{:else}
  <div class="shell">
    <nav class="nav">
      <div class="brand">
        <span class="brand-mark" aria-hidden="true"></span>
        <span class="brand-copy">
          <strong>Gira HomeServer</strong>
          <small>Bridge</small>
        </span>
      </div>
      <div class="nav-links">
        {#each links as link}
          <a
            href={link.href}
            class:active={path === link.href || (link.href !== "/" && path.startsWith(link.href))}
          >
            <NavIcon name={link.icon} />
            {link.label}
          </a>
        {/each}
      </div>
    </nav>
    <main class="main">
      {#key path}
        <div class="page-enter">
          {@render children()}
        </div>
      {/key}
    </main>
  </div>
{/if}
