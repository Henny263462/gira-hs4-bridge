// Tiny build-time syntax highlighter for the code blocks on the website.
// Covers what the docs use: TypeScript/JavaScript, JSON, YAML and shell.
// Existing <span class="c">…</span> annotations in the source are kept as comments.

const KEYWORDS = new Set([
  "import",
  "from",
  "export",
  "default",
  "const",
  "let",
  "var",
  "await",
  "async",
  "function",
  "return",
  "if",
  "else",
  "try",
  "catch",
  "throw",
  "new",
  "typeof",
  "instanceof",
  "of",
  "in",
  "true",
  "false",
  "null",
  "undefined",
]);

const SHELL = /^(docker|npm|npx|git|cd|vp|curl|iobroker|node|cp|claude)$/;

const TOKEN = new RegExp(
  [
    String.raw`(?<comment>(?<![:\w])\/\/[^\n]*|(?<=^|\s)#[^\n]*)`,
    String.raw`(?<string>"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|\x60(?:[^\x60\\]|\\.)*\x60)`,
    String.raw`(?<flag>(?<=\s)--?[a-zA-Z][\w-]*)`,
    String.raw`(?<env>\$[A-Z_][A-Z0-9_]*|\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b)`,
    String.raw`(?<number>\b\d+(?:\.\d+)*\b)`,
    String.raw`(?<word>[A-Za-z_$][\w$-]*)`,
  ].join("|"),
  "gm",
);

const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const unescape = (text) =>
  text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");

function highlightText(text) {
  let out = "";
  let last = 0;
  for (const match of text.matchAll(TOKEN)) {
    const value = match[0];
    const index = match.index;
    out += escape(text.slice(last, index));
    last = index + value.length;
    const groups = match.groups;
    const after = text.slice(last);
    const lineStart = text.lastIndexOf("\n", index - 1) + 1;
    const before = text.slice(lineStart, index);
    let kind;
    if (groups.comment) kind = "comment";
    else if (groups.string) kind = /^\s*:/.test(after) ? "key" : "string";
    else if (groups.flag) kind = "flag";
    else if (groups.env) kind = "env";
    else if (groups.number) kind = "number";
    else if (KEYWORDS.has(value)) kind = "keyword";
    else if (/^\s*\(/.test(after)) kind = "fn";
    else if (/^\s*:(?!:)/.test(after) && /^\s*-?\s*$|[{,]\s*$/.test(before)) kind = "key";
    else if (SHELL.test(value) && /^\s*$/.test(before)) kind = "cmd";
    out += kind ? `<span class="hl-${kind}">${escape(value)}</span>` : escape(value);
  }
  return out + escape(text.slice(last));
}

/** Highlight every <pre><code>…</code></pre> block in an HTML page. */
export function highlightCode(html) {
  return html.replace(/<pre><code>([\s\S]*?)<\/code><\/pre>/g, (_, body) => {
    const parts = body.split(/(<span class="c">[\s\S]*?<\/span>)/);
    const highlighted = parts
      .map((part) =>
        part.startsWith('<span class="c">')
          ? part.replace('class="c"', 'class="hl-comment"')
          : highlightText(unescape(part)),
      )
      .join("");
    return `<pre><code>${highlighted}</code></pre>`;
  });
}
