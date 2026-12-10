<script lang="ts">
  import { encode } from "uqr";

  let { value, label = "QR code" }: { value: string; label?: string } = $props();

  // Render modules as one SVG path so it stays crisp at any size and follows
  // the text colour (currentColor) in light and dark mode.
  const qr = $derived(encode(value, { ecc: "M", border: 1 }));
  const path = $derived.by(() => {
    let d = "";
    qr.data.forEach((row, y) => {
      row.forEach((on, x) => {
        if (on) d += `M${x} ${y}h1v1h-1z`;
      });
    });
    return d;
  });
</script>

<svg class="qr" viewBox="0 0 {qr.size} {qr.size}" role="img" aria-label={label} shape-rendering="crispEdges">
  <rect width={qr.size} height={qr.size} class="qr-bg" />
  <path d={path} class="qr-fg" />
</svg>
