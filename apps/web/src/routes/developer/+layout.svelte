<script>
  import { page } from "$app/state";

  let { children } = $props();
  const tabs = [
    { href: "/developer/api", label: "API" },
    { href: "/developer/api-keys", label: "API Keys" },
    { href: "/developer/mcp", label: "MCP" },
    { href: "/developer/sdk", label: "SDK" },
  ];
  let path = $derived(page.url.pathname);
</script>

<h1>Developer</h1>
<p class="lead">Machine access to the same normalized model: HTTP API, API keys, MCP, and the public SDK.</p>
<nav class="tabs">
  {#each tabs as tab}
    <a href={tab.href} class:active={path === tab.href}>{tab.label}</a>
  {/each}
</nav>
{@render children()}
