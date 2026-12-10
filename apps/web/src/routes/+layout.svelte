<script>
  import DeviceMenu from "$lib/DeviceMenu.svelte";
  import "../app.css";
  import { onMount } from "svelte";
  import { page } from "$app/state";
  import { api, authStatus } from "$lib/api";
  import { connection, labelFor, toneFor, watchConnection } from "$lib/connection.svelte";
  import Logo from "$lib/Logo.svelte";
  import NavIcon from "$lib/NavIcon.svelte";
  import { instance, instanceSubtitle, setInstance } from "$lib/instance.svelte";
  import { onboardingSkipped } from "$lib/onboarding";
  import ThemeToggle from "$lib/ThemeToggle.svelte";

  const baseGroups = [
    {
      label: "",
      links: [
        { href: "/", label: "Home", icon: "dashboard" },
        { href: "/rooms", label: "Rooms", icon: "rooms" },
        { href: "/devices", label: "Devices", icon: "devices" },
        { href: "/activity", label: "Activity", icon: "activity" },
      ],
    },
    {
      label: "Bridge",
      links: [
        { href: "/connections", label: "HomeServer", icon: "connections" },
        { href: "/integrations", label: "Integrations", icon: "integrations" },
        { href: "/diagnostics", label: "Diagnostics", icon: "diagnostics" },
        { href: "/developer", label: "Developer", icon: "developer" },
        { href: "/settings", label: "Settings", icon: "settings" },
      ],
    },
  ];

  // Client instances have no HomeServer of their own; that page configures the server instead.
  let groups = $derived(
    baseGroups.map((group) => ({
      ...group,
      links: group.links.map((link) =>
        link.href === "/connections" && instance.mode === "client"
          ? { ...link, label: "Bridge server" }
          : link,
      ),
    })),
  );

  let { children } = $props();
  let gated = $state(false);
  let ready = $state(false);
  let username = $state("");
  let sidebarOpen = $state(false);
  let path = $derived(page.url.pathname);

  const isActive = (href) => path === href || (href !== "/" && path.startsWith(href));

  let current = $derived.by(() => {
    for (const group of groups) {
      const link = group.links.find((item) => isActive(item.href));
      if (link) return { section: group.label, title: link.label };
    }
    return { section: "", title: path.startsWith("/account") ? "Account" : "Gira Bridge" };
  });

  let hasConnection = $derived(Boolean(connection.primaryConnectionId));
  let tone = $derived(connection.loaded ? toneFor(connection.status, hasConnection) : "idle");
  let statusLabel = $derived(
    connection.loaded ? labelFor(connection.status, hasConnection) : "Loading status…",
  );

  $effect(() => {
    void path;
    sidebarOpen = false;
  });

  onMount(() => {
    let stopConnection;
    const onKey = (event) => {
      if (event.key === "Escape") sidebarOpen = false;
    };
    window.addEventListener("keydown", onKey);
    void (async () => {
      const publicPath = path === "/login" || path === "/setup";
      gated = publicPath || path === "/welcome";
      try {
        const status = await authStatus();
        setInstance(status);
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
        username = status.username ?? "";
        if (status.authenticated) {
          stopConnection = watchConnection();
          if (path === "/" && !onboardingSkipped()) {
            const live = await api("/api/v1/status").catch(() => null);
            if (live && !live.primaryConnectionId) {
              window.location.replace("/welcome");
              return;
            }
          }
        }
      } catch {
        if (!publicPath) {
          window.location.replace("/login");
          return;
        }
      }
      ready = true;
    })();
    return () => {
      stopConnection?.();
      window.removeEventListener("keydown", onKey);
    };
  });

  async function logout() {
    try {
      await api("/api/v1/auth/logout", { method: "POST" });
    } finally {
      window.location.replace("/login");
    }
  }
</script>

{#if !ready}
  <div class="boot" role="status" aria-live="polite">
    <div class="boot-card">
      <Logo size={44} />
    </div>
  </div>
{:else if gated}
  <div class="auth-top"><Logo size={22} /> Gira Bridge{#if instance.distribution !== "standalone"}<span class="muted">&nbsp;{instanceSubtitle()}</span>{/if}</div>
  <div class="auth-theme"><ThemeToggle bordered /></div>
  <main class="auth-shell">
    {@render children()}
  </main>
{:else}
  <div class="shell">
    {#if sidebarOpen}
      <div class="sidebar-overlay" aria-hidden="true" onclick={() => (sidebarOpen = false)}></div>
    {/if}

    <aside id="app-sidebar" class="sidebar" class:open={sidebarOpen} aria-label="Main navigation">
      <div class="sidebar-head">
        <a href="/" class="brand">
          <Logo size={26} />
          <span class="brand-copy">
            <strong>Gira Bridge</strong>
            <small>{instanceSubtitle()}</small>
          </span>
        </a>
        <button
          type="button"
          class="icon-btn sidebar-close"
          aria-label="Close menu"
          onclick={() => (sidebarOpen = false)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18 18 6M6 6l12 12" /></svg>
        </button>
      </div>

      <nav class="sidebar-nav">
        {#each groups as group (group.label)}
          <div class="nav-group">
            {#if group.label}<div class="nav-group-label">{group.label}</div>{/if}
            <div class="nav-links">
              {#each group.links as link (link.href)}
                <a
                  href={link.href}
                  class="nav-link"
                  class:active={isActive(link.href)}
                  aria-current={isActive(link.href) ? "page" : undefined}
                >
                  <NavIcon name={link.icon} />
                  {link.label}
                </a>
              {/each}
            </div>
          </div>
        {/each}
      </nav>

      <div class="sidebar-foot">
        <a
          href={hasConnection ? "/diagnostics" : "/welcome"}
          class="conn-status"
          data-tone={tone}
          title={connection.lastError ?? statusLabel}
        >
          <span class="dot" aria-hidden="true"></span>
          <span>{statusLabel}</span>
        </a>
        <div class="sidebar-user">
          <a href="/account" class="sidebar-user-name">
            <span class="avatar" aria-hidden="true">{(username || "?").slice(0, 1)}</span>
            <span>{username || "Account"}</span>
          </a>
          <ThemeToggle />
          <button type="button" class="icon-btn danger" title="Log out" aria-label="Log out" onclick={logout}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <path d="m16 17 5-5-5-5" />
              <path d="M21 12H9" />
            </svg>
          </button>
        </div>
      </div>
    </aside>

    <div class="page-main">
      <header class="topbar">
        <button
          type="button"
          class="icon-btn bordered"
          aria-label="Open menu"
          aria-expanded={sidebarOpen}
          aria-controls="app-sidebar"
          onclick={() => (sidebarOpen = !sidebarOpen)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        </button>
        <div class="topbar-title">{current.title}</div>
        <span class="dot topbar-dot" data-tone={tone} aria-hidden="true"></span>
      </header>

      <div class="page-scroll">
        <main class="main">
          {#key path}
            <div class="page-enter">
              {@render children()}
            </div>
          {/key}
        </main>
        <DeviceMenu />
      </div>
    </div>
  </div>
{/if}
