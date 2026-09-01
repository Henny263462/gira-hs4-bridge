import { ProjectParseError } from "@gira-hs/model";

const FORBIDDEN_XML = /<!DOCTYPE|<!ENTITY|SYSTEM\s+["']|PUBLIC\s+["']/i;

export const XML_LIMITS = {
  maxBytes: 8 * 1024 * 1024,
  maxDepth: 64,
  maxElements: 100_000,
  maxAttributes: 64,
} as const;

export interface XmlLimits {
  maxBytes?: number;
  maxDepth?: number;
  maxElements?: number;
  maxAttributes?: number;
}

export function assertSafeXml(xml: string): void {
  if (FORBIDDEN_XML.test(xml)) {
    throw new ProjectParseError("XML contains DTD or external entity declarations");
  }
}

export interface XmlElement {
  name: string;
  attributes: Record<string, string>;
  text: string;
  children: XmlElement[];
}

export function parseXml(xml: string, limits: XmlLimits = {}): XmlElement {
  const maxBytes = limits.maxBytes ?? XML_LIMITS.maxBytes;
  const maxDepth = limits.maxDepth ?? XML_LIMITS.maxDepth;
  const maxElements = limits.maxElements ?? XML_LIMITS.maxElements;
  const maxAttributes = limits.maxAttributes ?? XML_LIMITS.maxAttributes;
  if (Buffer.byteLength(xml, "utf8") > maxBytes) {
    throw new ProjectParseError("XML exceeds size limit");
  }
  assertSafeXml(xml);
  const stripped = xml.replace(/<\?xml[^?]*\?>/i, "").trim();
  const counter = { elements: 0 };
  const root = parseElement(stripped, 0, 0, { maxDepth, maxElements, maxAttributes, counter });
  if (!root.element) {
    throw new ProjectParseError("XML document has no root element");
  }
  return root.element;
}

interface ParseCtx {
  maxDepth: number;
  maxElements: number;
  maxAttributes: number;
  counter: { elements: number };
}

function parseElement(
  source: string,
  start: number,
  depth: number,
  ctx: ParseCtx,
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
    return parseElement(source, end < 0 ? source.length : end + 3, depth, ctx);
  }
  if (source.startsWith("<![CDATA[", open)) {
    throw new ProjectParseError("CDATA sections are not allowed");
  }
  if (depth > ctx.maxDepth) {
    throw new ProjectParseError("XML exceeds depth limit");
  }
  const tagEnd = source.indexOf(">", open);
  if (tagEnd < 0) {
    throw new ProjectParseError("Unterminated XML tag");
  }
  const raw = source.slice(open + 1, tagEnd).trim();
  const selfClosing = raw.endsWith("/");
  const tagBody = selfClosing ? raw.slice(0, -1).trim() : raw;
  const nameMatch = /^([A-Za-z_][\w:.-]*)/.exec(tagBody);
  if (!nameMatch) {
    throw new ProjectParseError("Invalid XML tag name");
  }
  const name = nameMatch[1] ?? "";
  ctx.counter.elements += 1;
  if (ctx.counter.elements > ctx.maxElements) {
    throw new ProjectParseError("XML exceeds element limit");
  }
  const attributes = parseAttributes(tagBody.slice(name.length), ctx.maxAttributes);
  if (selfClosing) {
    return { element: { name, attributes, text: "", children: [] }, next: tagEnd + 1 };
  }
  const children: XmlElement[] = [];
  let cursor = tagEnd + 1;
  let text = "";
  while (cursor < source.length) {
    const nextTag = source.indexOf("<", cursor);
    if (nextTag < 0) {
      throw new ProjectParseError(`Unclosed XML element <${name}>`);
    }
    text += source.slice(cursor, nextTag);
    if (source.startsWith("</", nextTag)) {
      const close = parseClosingTag(source, nextTag);
      if (close.name !== name) {
        throw new ProjectParseError(`Mismatched closing tag </${close.name}> for <${name}>`);
      }
      return {
        element: { name, attributes, text: decodeEntities(text.trim()), children },
        next: close.next,
      };
    }
    const child = parseElement(source, nextTag, depth + 1, ctx);
    if (child.element) {
      children.push(child.element);
    }
    cursor = child.next;
  }
  throw new ProjectParseError(`Unclosed XML element <${name}>`);
}

function parseClosingTag(source: string, start: number): { name: string; next: number } {
  const closeEnd = source.indexOf(">", start);
  if (closeEnd < 0) {
    throw new ProjectParseError("Unterminated XML closing tag");
  }
  const raw = source.slice(start + 2, closeEnd).trim();
  const nameMatch = /^([A-Za-z_][\w:.-]*)\s*$/.exec(raw);
  if (!nameMatch) {
    throw new ProjectParseError("Invalid XML closing tag");
  }
  return { name: nameMatch[1] ?? "", next: closeEnd + 1 };
}

function parseAttributes(raw: string, maxAttributes: number): Record<string, string> {
  const attributes: Record<string, string> = {};
  const pattern = /([A-Za-z_][\w:.-]*)\s*=\s*(["'])(.*?)\2/g;
  let match: RegExpExecArray | null;
  let count = 0;
  while ((match = pattern.exec(raw))) {
    count += 1;
    if (count > maxAttributes) {
      throw new ProjectParseError("XML exceeds attribute limit");
    }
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
