<script>
  import BrandLogo from "$lib/BrandLogo.svelte";
  import CodeTabs from "$lib/CodeTabs.svelte";
  import CopyField from "$lib/CopyField.svelte";
  import PageHeader from "$lib/PageHeader.svelte";
  import BackLink from "./BackLink.svelte";
  import { catalog } from "./integrations.ts";

  let { selected, guide, loopbackOnly, reachableUrl } = $props();
</script>

<BackLink />
<div class="integ-detail-head">
  <BrandLogo id={selected.id} size="lg" />
  <PageHeader title={selected.name} description={catalog[selected.id]?.blurb}>
    {#snippet meta()}<span class="badge" data-tone="idle">Available</span>{/snippet}
  </PageHeader>
</div>

{#if loopbackOnly}
  <div class="banner" data-tone="warn">
    <p class="banner-text">The bridge only listens on this computer. If {selected.name} runs on another device, switch Network to “Home network” first.</p>
    <a class="btn ghost compact" href="/settings#network">Network settings</a>
  </div>
{/if}

<div class="detail-split aside-right">
  <section class="sec">
    <div class="sec-head"><div><h2>Use this bridge as server</h2><p>{guide.intro}</p></div></div>
    <ol class="setup-steps">
      <li>
        <div class="setup-step-text">
          <strong>Create an API key</strong>
          <p>{guide.keyHint}</p>
        </div>
        <a class="btn compact" href={`/developer?new=${guide.preset}&name=${encodeURIComponent(selected.name)}`}>Create key</a>
      </li>
      <li>
        <div class="setup-step-text">
          <strong>{guide.installTitle}</strong>
          <p>{@html guide.install}</p>
          {#if guide.installCommand}<CopyField value={guide.installCommand} />{/if}
        </div>
      </li>
      <li>
        <div class="setup-step-text">
          <strong>{guide.configTitle}</strong>
          <p>{@html guide.configHint}</p>
          <CodeTabs tabs={guide.config(reachableUrl)} />
        </div>
      </li>
      <li>
        <div class="setup-step-text">
          <strong>{guide.finishTitle}</strong>
          <p>{guide.finish}</p>
        </div>
      </li>
    </ol>
  </section>
  <aside class="sec-stack">
    <section class="sec">
      <div class="sec-head"><div><h2>Connection details</h2></div></div>
      <div class="sec-body">
        <div class="field"><span>Server address</span><CopyField value={reachableUrl} /></div>
        <dl class="props two">
          <div><dt>Mode on {selected.name}</dt><dd>Client</dd></div>
          <div><dt>Key access</dt><dd>{guide.preset === "full-access" ? "Admin" : "Automation"}</dd></div>
        </dl>
      </div>
    </section>
    <section class="sec">
      <div class="sec-head">
        <div>
          <h2>Server or client?</h2>
          <p>{guide.serverNote}</p>
        </div>
      </div>
    </section>
  </aside>
</div>
