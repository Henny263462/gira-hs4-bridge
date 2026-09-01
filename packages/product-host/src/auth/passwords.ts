import { timingSafeEqual } from "node:crypto";
import { argon2id } from "@noble/hashes/argon2";
import { bytesToHex, hexToBytes, randomBytes } from "@noble/hashes/utils";

const ARGON2 = {
  t: 2,
  m: 19_456,
  p: 1,
  dkLen: 32,
} as const;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = argon2id(password, salt, ARGON2);
  return `argon2id$${bytesToHex(salt)}$${bytesToHex(hash)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, saltHex, hashHex] = stored.split("$");
  if (algo !== "argon2id" || !saltHex || !hashHex) {
    return false;
  }
  try {
    const actual = Buffer.from(argon2id(password, hexToBytes(saltHex), ARGON2));
    const expected = Buffer.from(hexToBytes(hashHex));
    if (actual.length !== expected.length) {
      return false;
    }
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function randomToken(bytes = 32): string {
  return bytesToHex(randomBytes(bytes));
}
