import { randomBytes } from "node:crypto";
import { mkdir, open, rename, rm } from "node:fs/promises";
import { dirname } from "node:path";

export async function writeAtomicFile(filePath: string, data: string, mode = 0o600): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${randomBytes(8).toString("hex")}.tmp`;
  const handle = await open(tmp, "w", mode);
  try {
    await handle.writeFile(data, "utf8");
    await handle.sync();
  } finally {
    await handle.close();
  }
  // Windows refuses to replace a file another request is reading at this
  // moment (EPERM/EBUSY). Retry briefly instead of deleting the target, which
  // would make concurrent readers see a missing file.
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      await rename(tmp, filePath);
      return;
    } catch (error) {
      if (!isTransientFsError(error)) break;
      await delay(5 * (attempt + 1));
    }
  }
  await rm(filePath, { force: true });
  await rename(tmp, filePath);
}

export function isTransientFsError(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  return code === "EPERM" || code === "EBUSY" || code === "EACCES";
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
