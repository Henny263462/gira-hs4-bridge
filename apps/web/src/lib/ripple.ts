export function attachRipples(root: Document | HTMLElement = document): () => void {
  function onPointerDown(event: PointerEvent) {
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }
    const host = target.closest(".btn, a.card");
    if (!(host instanceof HTMLElement)) {
      return;
    }
    if (host instanceof HTMLButtonElement && host.disabled) {
      return;
    }
    if (host.classList.contains("loading") || host.getAttribute("aria-disabled") === "true") {
      return;
    }

    const rect = host.getBoundingClientRect();
    const ripple = document.createElement("span");
    ripple.className = "ink-ripple";
    ripple.style.left = `${event.clientX - rect.left}px`;
    ripple.style.top = `${event.clientY - rect.top}px`;
    host.appendChild(ripple);
    ripple.addEventListener("animationend", () => ripple.remove());
  }

  const pointerListener = onPointerDown as EventListener;
  root.addEventListener("pointerdown", pointerListener);
  return () => root.removeEventListener("pointerdown", pointerListener);
}
