<script>
  import Section from "./Section.svelte";
  import SectionHint from "./SectionHint.svelte";

  let { form = $bindable(), busy, message, dirty, isNew, canSave, candidateDesignIds, diag, onsave, ondiscard } = $props();
</script>

<Section title="Advanced" description="Only needed for unusual projects." busy={busy === "save-advanced"}>
  <div class="form-grid">
    <label class="field"><span>Display name</span><input bind:value={form.name} /></label>
    <label class="field"><span>QuadClient design ID</span><input bind:value={form.designId} placeholder="Automatic" spellcheck="false" /></label>
  </div>
  {#if candidateDesignIds.length}
    <div class="field">
      <span>The project contains several designs — pick one</span>
      <div class="chips">
        {#each candidateDesignIds as id (id)}
          <button type="button" class="chip" aria-pressed={form.designId === id} onclick={() => (form.designId = id)}>Design {id}</button>
        {/each}
      </div>
    </div>
  {/if}
  <label class="check-line">
    <input type="checkbox" bind:checked={form.restEnabled} />
    <span><strong>REST API v2 enrichment</strong><small>Reads extra metadata if the HomeServer has the REST API enabled.</small></span>
  </label>
  {#snippet footer()}
    <SectionHint {message} section="advanced" {dirty} fallback={diag.designId ? `Using design ${diag.designId} (${diag.designSource ?? "auto"})` : "Defaults work for most projects."} />
    {#if dirty && !isNew}
      <button class="btn ghost compact" disabled={Boolean(busy)} onclick={ondiscard}>Discard</button>
      <button class="btn compact" class:loading={busy === "save-advanced"} disabled={Boolean(busy) || !canSave} onclick={() => onsave("advanced")}>Save</button>
    {/if}
  {/snippet}
</Section>
