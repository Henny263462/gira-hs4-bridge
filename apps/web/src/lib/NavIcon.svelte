<script>
  let { name } = $props();
</script>

<svg class="nav-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
  {#if name === "dashboard"}
    <rect x="3.5" y="3.5" width="7.5" height="7.5" rx="2" />
    <rect x="13" y="3.5" width="7.5" height="7.5" rx="2" />
    <rect x="3.5" y="13" width="7.5" height="7.5" rx="2" />
    <rect x="13" y="13" width="7.5" height="7.5" rx="2" />
  {:else if name === "connections"}
    <path d="M8.5 12h7" />
    <path d="M7 8.5H6A2.5 2.5 0 0 0 3.5 11v2A2.5 2.5 0 0 0 6 15.5h1" />
    <path d="M17 8.5h1A2.5 2.5 0 0 1 20.5 11v2A2.5 2.5 0 0 1 18 15.5h-1" />
  {:else if name === "rooms"}
    <path d="M4.5 10.5 12 4.5l7.5 6v8a1.5 1.5 0 0 1-1.5 1.5h-12A1.5 1.5 0 0 1 4.5 18.5v-8Z" />
    <path d="M10 20v-6h4v6" />
  {:else if name === "devices"}
    <path d="M9 21h6" />
    <rect x="6.5" y="3.5" width="11" height="15" rx="2.5" />
  {:else if name === "integrations"}
    <path d="M10 4.5h4v3.2a2.3 2.3 0 0 1 2.3 2.3V14h-3.2a2.3 2.3 0 0 1-2.3 2.3H7.5v-4.2A2.3 2.3 0 0 1 5.2 10H8.5V7.5A3 3 0 0 1 10 4.5Z" />
    <circle cx="17.5" cy="17.5" r="2.2" />
  {:else if name === "developer"}
    <path d="M8 8.5 4.5 12 8 15.5" />
    <path d="M16 8.5 19.5 12 16 15.5" />
    <path d="M13.2 6.5 10.8 17.5" />
  {:else if name === "diagnostics"}
    <path d="M4.5 16.5 9 11l3.2 3.2L19.5 7.5" />
    <path d="M14.5 7.5h5v5" />
  {:else if name === "settings"}
    <circle cx="12" cy="12" r="3" />
    <path d="M12 4.5v2.2M12 17.3V19.5M19.5 12h-2.2M6.7 12H4.5M17.3 6.7l-1.6 1.6M8.3 15.7l-1.6 1.6M17.3 17.3l-1.6-1.6M8.3 8.3 6.7 6.7" />
  {:else}
    <circle cx="12" cy="9" r="3.2" />
    <path d="M6.2 18.5c.8-2.6 3-4 5.8-4s5 1.4 5.8 4" />
  {/if}
</svg>
