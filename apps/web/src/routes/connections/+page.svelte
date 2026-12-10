<script>
  import BridgeServerPage from "$lib/BridgeServerPage.svelte";
  import HomeServerPage from "$lib/HomeServerPage.svelte";
  import { instance } from "$lib/instance.svelte";
</script>

{#if instance.mode === "client"}
  <BridgeServerPage />
{:else}
  <HomeServerPage />
{/if}
