<script>
  import { toneLabel } from "./diagnostics.ts";
  import ToneIcon from "./ToneIcon.svelte";

  let { checks, onshowproblems } = $props();
</script>

<section class="sec">
  <div class="sec-head"><div><h2>Components</h2><p>Each check runs on every refresh.</p></div></div>
  <ul class="comp-list">
    {#each checks as check (check.key)}
      <li>
        <span class="comp-icon" data-tone={check.tone} aria-hidden="true"><ToneIcon tone={check.tone} /></span>
        <div class="comp-text">
          <strong>{check.label}</strong>
          <span>{check.detail}</span>
        </div>
        <span class="comp-state" data-tone={check.tone}>
          {toneLabel(check.tone)}
        </span>
        {#if check.jump}
          <button class="btn ghost compact" onclick={onshowproblems}>Show</button>
        {:else if check.href}
          <a class="btn ghost compact" href={check.href}>Fix</a>
        {/if}
      </li>
    {/each}
  </ul>
</section>
