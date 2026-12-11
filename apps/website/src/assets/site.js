// Theme toggle, copy buttons and the landing page animations.
// Every page works without this script; it only adds motion and convenience.
(() => {
  const root = document.documentElement;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Theme -------------------------------------------------------------------
  const dark = () =>
    root.dataset.theme
      ? root.dataset.theme === "dark"
      : matchMedia("(prefers-color-scheme: dark)").matches;
  document.querySelector(".theme-toggle")?.addEventListener("click", () => {
    const next = dark() ? "light" : "dark";
    root.dataset.theme = next;
    try {
      localStorage.setItem("theme", next);
    } catch {}
  });

  // Copy buttons ------------------------------------------------------------
  for (const pre of document.querySelectorAll("pre")) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "copy";
    button.textContent = "Copy";
    button.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(pre.querySelector("code")?.innerText ?? pre.innerText);
        button.textContent = "Copied";
      } catch {
        button.textContent = "Select & copy";
      }
      setTimeout(() => (button.textContent = "Copy"), 1500);
    });
    pre.append(button);
  }

  // Helpers -----------------------------------------------------------------
  const every = (ms, fn) => {
    if (calm) return;
    let timer = setInterval(() => fn(), ms);
    document.addEventListener("visibilitychange", () => {
      clearInterval(timer);
      if (!document.hidden) timer = setInterval(() => fn(), ms);
    });
  };
  const bars = (el, count, base) => {
    if (!el) return [];
    const items = [];
    for (let i = 0; i < count; i++) {
      const bar = document.createElement("i");
      const wave = Math.sin(i / 3.1) * 0.25 + Math.sin(i / 1.7) * 0.15;
      bar.style.height = `${Math.max(8, Math.round((base + wave + Math.random() * 0.35) * 100))}%`;
      el.append(bar);
      items.push(bar);
    }
    return items;
  };

  // Histogram in the feature grid
  bars(document.querySelector("[data-histo]"), 48, 0.3);

  // Mode diagram ------------------------------------------------------------
  const diagram = document.querySelector("[data-diagram]");
  if (diagram) {
    const tabs = diagram.querySelectorAll("[data-mode]");
    for (const tab of tabs) {
      tab.addEventListener("click", () => {
        for (const other of tabs) other.setAttribute("aria-selected", String(other === tab));
        for (const panel of diagram.querySelectorAll("[data-panel]")) {
          panel.hidden = panel.dataset.panel !== tab.dataset.mode;
        }
      });
    }

    const cycle = [...(document.querySelector("#cycle-data")?.content.children ?? [])];
    const logo = diagram.querySelector("[data-cycle-logo]");
    const out = diagram.querySelector("[data-cycle-out]");
    let index = 0;
    every(2400, () => {
      if (!cycle.length || !logo || !out) return;
      index = (index + 1) % cycle.length;
      const item = cycle[index];
      const [main, target] = item.innerHTML.split("|");
      logo.classList.add("swap");
      out.classList.add("swap");
      setTimeout(() => {
        logo.innerHTML = main;
        out.innerHTML = target;
        diagram.querySelector("[data-cycle-name]").textContent = item.dataset.name;
        diagram.querySelector("[data-cycle-wire]").textContent = item.dataset.wire;
        diagram.querySelector("[data-cycle-out-name]").textContent = item.dataset.out;
        logo.classList.remove("swap");
        out.classList.remove("swap");
      }, 300);
    });
  }

  // Event terminal ----------------------------------------------------------
  const term = document.querySelector("[data-term]");
  const events = [
    ["state", '{ ko: "2242", value: 1, source: "live" }'],
    [
      "activity",
      '{ deviceId: "hs:device:101", capability: "on", value: true, origin: "homeserver" }',
    ],
    ["state", '{ ko: "3107", value: 21.5, source: "live" }'],
    [
      "activity",
      '{ deviceId: "hs:device:214", capability: "position", value: 40, origin: "home-assistant" }',
    ],
    ["state", '{ ko: "2250", value: 0, source: "live" }'],
    [
      "activity",
      '{ deviceId: "hs:device:102", capability: "brightness", value: 85, origin: "homekit" }',
    ],
  ];
  let next = 0;
  every(1900, () => {
    if (!term) return;
    const [type, payload] = events[next++ % events.length];
    const line = document.createElement("li");
    line.innerHTML = `<span class="t-type${type === "state" ? " state" : ""}"></span>`;
    line.firstChild.textContent = type;
    line.append(` ${payload}`);
    term.append(line);
    while (term.children.length > 9) term.firstElementChild.remove();
  });
})();
