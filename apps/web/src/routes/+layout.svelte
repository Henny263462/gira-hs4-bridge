<script>
  import "../app.css";

  const links = [
    { href: "/", label: "Dashboard" },
    { href: "/connections", label: "Connections" },
    { href: "/rooms", label: "Rooms" },
    { href: "/devices", label: "Devices" },
    { href: "/integrations", label: "Integrations" },
    { href: "/diagnostics", label: "Diagnostics" },
    { href: "/settings", label: "Settings" },
  ];

  let { children } = $props();
  let path = $state("/");

  $effect(() => {
    path = window.location.pathname;
  });
</script>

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
