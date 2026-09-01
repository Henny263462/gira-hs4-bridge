const FORBIDDEN_XML = /<!DOCTYPE|<!ENTITY|SYSTEM\s+["']|PUBLIC\s+["']/i;

export function assertSafeXml(xml: string): void {
  if (FORBIDDEN_XML.test(xml)) {
    throw new Error("XML contains DTD or external entity declarations");
  }
}

export interface XmlElement {
  name: string;
  attributes: Record<string, string>;
  text: string;
  children: XmlElement[];
}

export function parseXml(xml: string): XmlElement {
  assertSafeXml(xml);
  const stripped = xml.replace(/<\?xml[^?]*\?>/i, "").trim();
  const root = parseElement(stripped, 0);
  if (!root.element) {
    throw new Error("XML document has no root element");
  }
  return root.element;
}

function parseElement(
  source: string,
  start: number,
): { element: XmlElement | undefined; next: number } {
  const open = source.indexOf("<", start);
  if (open < 0) {
    return { element: undefined, next: source.length };
  }
  if (source.startsWith("</", open)) {
    return { element: undefined, next: open };
  }
  if (source.startsWith("<!--", open)) {
    const end = source.indexOf("-->", open + 4);
    return parseElement(source, end < 0 ? source.length : end + 3);
  }
  const tagEnd = source.indexOf(">", open);
  if (tagEnd < 0) {
    throw new Error("Unterminated XML tag");
  }
  const raw = source.slice(open + 1, tagEnd).trim();
  const selfClosing = raw.endsWith("/");
  const tagBody = selfClosing ? raw.slice(0, -1).trim() : raw;
  const nameMatch = /^([A-Za-z_][\w:.-]*)/.exec(tagBody);
  if (!nameMatch) {
    throw new Error("Invalid XML tag name");
  }
  const name = nameMatch[1] ?? "";
  const attributes = parseAttributes(tagBody.slice(name.length));
  if (selfClosing) {
    return { element: { name, attributes, text: "", children: [] }, next: tagEnd + 1 };
  }
  const children: XmlElement[] = [];
  let cursor = tagEnd + 1;
  let text = "";
  while (cursor < source.length) {
    const nextTag = source.indexOf("<", cursor);
    if (nextTag < 0) {
      throw new Error(`Unclosed XML element <${name}>`);
    }
    text += source.slice(cursor, nextTag);
    if (source.startsWith(`</${name}`, nextTag)) {
      const closeEnd = source.indexOf(">", nextTag);
      return {
        element: { name, attributes, text: decodeEntities(text.trim()), children },
        next: closeEnd + 1,
      };
    }
    const child = parseElement(source, nextTag);
    if (child.element) {
      children.push(child.element);
    }
    cursor = child.next;
  }
  throw new Error(`Unclosed XML element <${name}>`);
}

function parseAttributes(raw: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  const pattern = /([A-Za-z_][\w:.-]*)\s*=\s*(["'])(.*?)\2/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(raw))) {
    const key = match[1];
    const value = match[3];
    if (key && value !== undefined) {
      attributes[key] = decodeEntities(value);
    }
  }
  return attributes;
}

function decodeEntities(value: string): string {
  return value
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'");
}

export function childrenNamed(element: XmlElement, name: string): XmlElement[] {
  return element.children.filter((child) => child.name === name);
}

export function descendant(element: XmlElement, name: string): XmlElement | undefined {
  if (element.name === name) {
    return element;
  }
  for (const child of element.children) {
    const found = descendant(child, name);
    if (found) {
      return found;
    }
  }
  return undefined;
}

export function descendants(element: XmlElement, name: string): XmlElement[] {
  const found: XmlElement[] = [];
  const walk = (node: XmlElement): void => {
    if (node.name === name) {
      found.push(node);
    }
    for (const child of node.children) {
      walk(child);
    }
  };
  walk(element);
  return found;
}
