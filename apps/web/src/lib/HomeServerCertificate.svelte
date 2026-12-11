<script>
  import Section from "./Section.svelte";
  import SectionHint from "./SectionHint.svelte";

  let { form = $bindable(), busy, message, dirty, isNew, canSave, certSubject, onread, onsave, ondiscard } = $props();
</script>

<Section
  title="Certificate"
  description="The HomeServer uses a self-signed certificate. Pinning its fingerprint protects the login."
  busy={busy === "probe" || busy === "save-security"}
>
  <label class="field">
    <span>SHA-256 fingerprint</span>
    <div class="input-action">
      <input class="mono" bind:value={form.fingerprint} placeholder="Read automatically on first connect" spellcheck="false" />
      <button class="btn ghost compact" class:loading={busy === "probe"} type="button" disabled={Boolean(busy)} onclick={onread}>Read</button>
    </div>
  </label>
  {#if certSubject}<p class="muted small">{certSubject}</p>{/if}
  <label class="check-line">
    <input type="checkbox" bind:checked={form.useSystemCa} />
    <span><strong>Trust system certificates</strong><small>Only if the HomeServer has a certificate from a trusted authority.</small></span>
  </label>
  {#snippet footer()}
    <SectionHint {message} section="security" {dirty} fallback={form.fingerprint ? "Fingerprint pinned" : "Not pinned yet"} />
    {#if dirty && !isNew}
      <button class="btn ghost compact" disabled={Boolean(busy)} onclick={ondiscard}>Discard</button>
      <button class="btn compact" class:loading={busy === "save-security"} disabled={Boolean(busy) || !canSave} onclick={() => onsave("security")}>Save</button>
    {/if}
  {/snippet}
</Section>
