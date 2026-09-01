import { inflateRawSync } from "node:zlib";
import { posix } from "node:path";

const MAX_ZIP_BYTES = 8 * 1024 * 1024;
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_FILES = 200;

export interface ZipEntry {
  name: string;
  data: Buffer;
}

export function unzipSafely(buffer: Buffer): ZipEntry[] {
  if (buffer.byteLength > MAX_ZIP_BYTES) {
    throw new Error("ZIP archive exceeds size limit");
  }
  const entries: ZipEntry[] = [];
  let offset = 0;
  while (offset + 30 <= buffer.length && entries.length < MAX_FILES) {
    const signature = buffer.readUInt32LE(offset);
    if (signature !== 0x04034b50) {
      break;
    }
    const compression = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const uncompressedSize = buffer.readUInt32LE(offset + 22);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const name = buffer.subarray(nameStart, nameStart + nameLength).toString("utf8");
    const dataStart = nameStart + nameLength + extraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buffer.length) {
      throw new Error("ZIP entry truncated");
    }
    if (uncompressedSize > MAX_FILE_BYTES) {
      throw new Error("ZIP entry exceeds uncompressed size limit");
    }
    const safeName = sanitizeZipPath(name);
    const compressed = buffer.subarray(dataStart, dataEnd);
    let data: Buffer;
    if (compression === 0) {
      data = Buffer.from(compressed);
    } else if (compression === 8) {
      data = inflateRawSync(compressed);
    } else {
      throw new Error(`Unsupported ZIP compression method ${compression}`);
    }
    if (data.byteLength > MAX_FILE_BYTES) {
      throw new Error("ZIP entry exceeds uncompressed size limit");
    }
    entries.push({ name: safeName, data });
    offset = dataEnd;
  }
  return entries;
}

export function sanitizeZipPath(name: string): string {
  const normalized = name.replaceAll("\\", "/");
  if (normalized.startsWith("/") || /^[A-Za-z]:/.test(normalized)) {
    throw new Error("ZIP entry has an absolute path");
  }
  const collapsed = posix.normalize(normalized);
  if (collapsed.startsWith("..") || collapsed.includes("/../") || collapsed === "..") {
    throw new Error("ZIP entry path traversal is not allowed");
  }
  return collapsed;
}
