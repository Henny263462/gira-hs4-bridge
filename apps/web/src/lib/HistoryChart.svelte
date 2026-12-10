<script lang="ts">
  /** Events per time bucket over the retention window (single series, one axis). */
  let {
    histogram,
    label = "events",
    height = 120,
  }: {
    histogram: { start: string; bucketMs: number; values: number[] } | undefined;
    label?: string;
    height?: number;
  } = $props();

  let hover = $state(-1);

  const values = $derived(histogram?.values ?? []);
  const start = $derived(histogram ? Date.parse(histogram.start) : Date.now());
  const bucketMs = $derived(histogram?.bucketMs ?? 600_000);
  const peak = $derived(Math.max(0, ...values));
  const scaleMax = $derived(peak <= 4 ? 4 : niceCeil(peak));
  const total = $derived(values.reduce((sum, value) => sum + value, 0));

  // Axis ticks on full hours, roughly every 2 h for a 12 h window.
  const ticks = $derived.by(() => {
    const span = values.length * bucketMs;
    const step = span > 8 * 3_600_000 ? 2 * 3_600_000 : span > 3 * 3_600_000 ? 3_600_000 : 1_800_000;
    const out: { x: number; text: string }[] = [];
    for (let t = Math.ceil(start / step) * step; t <= start + span; t += step) {
      out.push({
        x: ((t - start) / span) * 100,
        text: new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      });
    }
    return out;
  });

  function niceCeil(value: number): number {
    const magnitude = 10 ** Math.floor(Math.log10(value));
    for (const step of [1, 2, 2.5, 5, 10]) {
      if (value <= step * magnitude) return step * magnitude;
    }
    return 10 * magnitude;
  }

  const range = (index: number) => {
    const from = new Date(start + index * bucketMs);
    const to = new Date(start + (index + 1) * bucketMs);
    const fmt = (date: Date) => date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return `${fmt(from)}–${fmt(to)}`;
  };
</script>

<div class="hchart" style:--h="{height}px">
  <div class="hchart-grid" aria-hidden="true">
    <span style:bottom="100%">{scaleMax}</span>
    <span style:bottom="50%">{scaleMax / 2}</span>
    <span style:bottom="0%">0</span>
  </div>
  <div
    class="hchart-plot"
    role="img"
    aria-label="{total} {label} in the shown period"
    onmouseleave={() => (hover = -1)}
  >
    {#each values as value, index (index)}
      <button
        type="button"
        class="hchart-col"
        class:active={hover === index}
        aria-label="{range(index)}: {value} {label}"
        onmouseenter={() => (hover = index)}
        onfocus={() => (hover = index)}
        onblur={() => (hover = -1)}
      >
        <span class="hchart-bar" style:height="{value ? Math.max(3, (value / scaleMax) * 100) : 0}%"></span>
      </button>
    {/each}
    {#if hover >= 0}
      <div class="chart-tip" style:left="{((hover + 0.5) / values.length) * 100}%">
        <strong>{values[hover]}</strong> {label}
        <small>{range(hover)}</small>
      </div>
    {/if}
  </div>
  <div class="hchart-axis" aria-hidden="true">
    {#each ticks as tick (tick.x)}
      <span style:left="{tick.x}%">{tick.text}</span>
    {/each}
  </div>
</div>
