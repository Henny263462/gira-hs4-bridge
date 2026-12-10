<script lang="ts">
  /**
   * Monochrome brand mark: a solid house with a hub cut out of its centre and
   * a link running through both walls. Drawn in currentColor, so it is black
   * in the light theme and white in the dark theme.
   */
  let { size = 28, class: className = "" }: { size?: number; class?: string } = $props();
  const id = $props.id();
</script>

<svg
  class="logo {className}"
  width={size}
  height={size}
  viewBox="0 0 32 32"
  aria-hidden="true"
  focusable="false"
>
  <defs>
    <mask id="logo-cut-{id}">
      <rect width="32" height="32" fill="#fff" />
      <rect x="0" y="18.6" width="32" height="2.4" fill="#000" />
      <circle cx="16" cy="19.8" r="4.6" fill="#000" />
    </mask>
  </defs>
  <path
    fill="currentColor"
    mask="url(#logo-cut-{id})"
    d="M14.1 3.9a3 3 0 0 1 3.8 0l9.4 7.6A3 3 0 0 1 28.4 13.8V26a3 3 0 0 1-3 3H6.6a3 3 0 0 1-3-3V13.8a3 3 0 0 1 1.1-2.3Z"
  />
  <circle cx="16" cy="19.8" r="2.4" fill="currentColor" />
</svg>
