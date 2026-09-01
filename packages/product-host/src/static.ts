import { existsSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";

export function resolveStaticFile(webRoot: string, requestPath: string): string | undefined {
  if (requestPath.includes("\0")) {
    return undefined;
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent((requestPath.split("?")[0] ?? "").replaceAll("\\", "/"));
  } catch {
    return undefined;
  }
  if (!decoded.startsWith("/")) {
    decoded = `/${decoded}`;
  }
  const root = resolve(webRoot);
  const candidate = resolve(root, `.${decoded}`);
  const rel = relative(root, candidate);
  if (rel.startsWith("..") || rel.includes(`..${sep}`) || isAbsolute(rel)) {
    return undefined;
  }
  if (existsSync(candidate)) {
    return candidate;
  }
  return undefined;
}

export function resolveIndexHtml(webRoot: string): string | undefined {
  const index = resolve(webRoot, "index.html");
  const root = resolve(webRoot);
  const rel = relative(root, index);
  if (rel.startsWith("..") || isAbsolute(rel)) {
    return undefined;
  }
  return existsSync(index) ? index : undefined;
}
