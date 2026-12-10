<script lang="ts">
  /** Single-series trend line with a hover crosshair and tooltip. */
  type Point = { t: number; v: number };
  let {
    points,
    format = (v: number) => String(v),
    label,
    min = 0,
    height = 44,
  }: {
    points: Point[];
    format?: (v: number) => string;
    label: string;
    min?: number;
    height?: number;
  } = $props();

  const W = 200;
  let hover = $state<number | null>(null);

  const max = $derived(Math.max(min + 1e-9, ...points.map((p) => p.v)) * 1.12);
  const coords = $derived(
    points.map((p, i) => ({
      x: points.length < 2 ? W : (i / (points.length - 1)) * W,
      y: height - 2 - ((p.v - min) / (max - min)) * (height - 6),
      p,
    })),
  );
  const line = $derived(coords.map((c, i) => `${i ? "L" : "M"}${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(" "));
  const area = $derived(coords.length > 1 ? `${line} L${W} ${height} L0 ${height} Z` : "");
  const active = $derived(hover === null ? undefined : coords[hover]);

  function move(event: PointerEvent) {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    if (coords.length === 0 || box.width === 0) return;
    const ratio = Math.min(Math.max((event.clientX - box.left) / box.width, 0), 1);
    hover = Math.round(ratio * (coords.length - 1));
  }

  function time(t: number) {
    return new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }
</script>

<div
  class="spark"
  role="img"
  aria-label="{label}: {points.length ? format(points[points.length - 1]!.v) : 'no data'}"
  onpointermove={move}
  onpointerleave={() => (hover = null)}
>
  {#if coords.length > 1}
    <svg viewBox="0 0 {W} {height}" preserveAspectRatio="none" style:height="{height}px">
      <path class="spark-area" d={area} />
      <path class="spark-line" d={line} vector-effect="non-scaling-stroke" />
      {#if active}
        <line class="spark-cross" x1={active.x} x2={active.x} y1="0" y2={height} vector-effect="non-scaling-stroke" />
      {/if}
    </svg>
    {#if active}
      <span class="spark-dot" style:left="{(active.x / W) * 100}%" style:top="{active.y}px"></span>
      <div class="chart-tip spark-tip" style:left="{Math.min(Math.max((active.x / W) * 100, 18), 82)}%">
        <strong>{format(active.p.v)}</strong>
        <small>{time(active.p.t)}</small>
      </div>
    {/if}
  {:else}
    <div class="spark-wait" style:height="{height}px">Collecting samples…</div>
  {/if}
</div>
