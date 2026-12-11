// Builds the static website into dist/. No dependencies: pages are HTML
// fragments with a JSON header comment, wrapped in src/layout.html.
//
//   node apps/website/build.mjs
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { highlightCode } from "./highlight.mjs";

const root = dirname(fileURLToPath(import.meta.url));
const src = join(root, "src");
const out = join(root, "dist");

const REPO = "https://github.com/Henny263462/gira-hs4-bridge";

/** Docs sidebar: [group, [[slug, label], ...]] */
const NAV = [
  ["Start", [["index", "Getting started"]]],
  [
    "Install",
    [
      ["standalone", "Standalone & Docker"],
      ["homebridge", "Homebridge"],
      ["home-assistant", "Home Assistant"],
      ["iobroker", "ioBroker"],
    ],
  ],
  [
    "Guides",
    [
      ["client-mode", "Server & client mode"],
      ["security", "Security"],
      ["sdk", "API, SDK & MCP"],
    ],
  ],
];

const layout = readFileSync(join(src, "layout.html"), "utf8");
const brands = JSON.parse(readFileSync(join(src, "brands.json"), "utf8"));
const HOUSE =
  "M12 2.6 1.9 10.4a.9.9 0 0 0 1.1 1.4L4 11v9.1c0 .8.6 1.4 1.4 1.4h4.4v-6.3h4.4v6.3h4.4c.8 0 1.4-.6 1.4-1.4V11l1 .8a.9.9 0 0 0 1.1-1.4Z";
// Brands that are (near) black get currentColor so they work in dark mode.
const INK = new Set(["mcp", "apple", "github", "homebridge"]);

function brandSvg(name) {
  if (name === "homekit") {
    return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="#fff"><path d="${HOUSE}"/></svg>`;
  }
  const brand = brands[name];
  if (!brand) throw new Error(`Unknown brand ${name}`);
  const fill = INK.has(name) ? "currentColor" : `#${brand.hex}`;
  return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="${fill}"><path d="${brand.path}"/></svg>`;
}

/** {{brand:x}} inline mark, {{tile:x}} mark on a rounded tile. */
function expandBrands(html) {
  return html
    .replace(/\{\{brand:([a-z-]+)\}\}/g, (_, name) => brandSvg(name))
    .replace(
      /\{\{tile:([a-z-]+)\}\}/g,
      (_, name) => `<span class="tile-logo tile-${name}">${brandSvg(name)}</span>`,
    );
}
const logo = readFileSync(join(src, "assets/logo.svg"), "utf8")
  .replace(/<\?xml[^>]*>\s*/, "")
  .replace("<svg", '<svg class="logo" aria-hidden="true" focusable="false"');

function page(file) {
  const text = readFileSync(file, "utf8");
  const match = /^<!--\s*(\{[\s\S]*?\})\s*-->\s*/.exec(text);
  if (!match) throw new Error(`${file}: missing header comment`);
  return { meta: JSON.parse(match[1]), body: text.slice(match[0].length) };
}

function docsNav(active, base) {
  return NAV.map(
    ([group, items]) =>
      `<p class="nav-group">${String(group)}</p>\n<ul>${items
        .map(
          ([slug, label]) =>
            `<li><a href="${base}docs/${slug}.html"${
              slug === active ? ' aria-current="page"' : ""
            }>${label}</a></li>`,
        )
        .join("")}</ul>`,
  ).join("\n");
}

function pager(active, base) {
  const flat = NAV.flatMap(([, items]) => items);
  const index = flat.findIndex(([slug]) => slug === active);
  const prev = flat[index - 1];
  const next = flat[index + 1];
  const link = (item, dir) =>
    item
      ? `<a class="pager-${dir}" href="${base}docs/${item[0]}.html"><span>${
          dir === "prev" ? "Previous" : "Next"
        }</span>${item[1]}</a>`
      : "<span></span>";
  return `<nav class="pager" aria-label="Pages">${link(prev, "prev")}${link(next, "next")}</nav>`;
}

function render(file, target) {
  const { meta, body } = page(file);
  const depth = relative(out, dirname(target)).split(/[\\/]/).filter(Boolean).length;
  const base = "../".repeat(depth);
  const isDoc = Boolean(meta.doc);
  const content = isDoc
    ? `<div class="docs">
  <aside class="docs-nav" aria-label="Documentation">${docsNav(meta.doc, base)}</aside>
  <article class="prose">
${body}
${pager(meta.doc, base)}
  </article>
</div>`
    : body;
  const html = layout
    .replaceAll("{{title}}", meta.title ? `${meta.title} · Gira Bridge` : "Gira Bridge")
    .replaceAll("{{description}}", meta.description ?? "")
    .replaceAll("{{content}}", content)
    .replaceAll("{{logo}}", logo)
    .replaceAll("{{repo}}", REPO)
    .replaceAll("{{base}}", base)
    .replaceAll("{{docsActive}}", isDoc ? ' aria-current="page"' : "");
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(
    target,
    highlightCode(expandBrands(html.replaceAll("{{base}}", base).replaceAll("{{repo}}", REPO))),
  );
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(src, "assets"), join(out, "assets"), { recursive: true });
render(join(src, "index.html"), join(out, "index.html"));
for (const name of readdirSync(join(src, "docs"))) {
  render(join(src, "docs", name), join(out, "docs", name));
}
writeFileSync(join(out, ".nojekyll"), "");
process.stdout.write(`Website built: ${relative(process.cwd(), out)}\n`);
