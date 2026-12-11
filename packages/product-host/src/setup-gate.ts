import { randomInt, timingSafeEqual } from "node:crypto";

const SETUP_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function normalizeSetupCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export class SetupGate {
  private chain = Promise.resolve();
  readonly code: string;

  constructor(code?: string) {
    const raw =
      code ??
      Array.from(
        { length: 8 },
        () => SETUP_CODE_ALPHABET[randomInt(SETUP_CODE_ALPHABET.length)],
      ).join("");
    const plain = normalizeSetupCode(raw);
    this.code = `${plain.slice(0, 4)}-${plain.slice(4)}`;
  }

  verify(input: string | undefined): boolean {
    const expected = Buffer.from(normalizeSetupCode(this.code));
    const given = Buffer.from(normalizeSetupCode(input ?? ""));
    return given.length === expected.length && timingSafeEqual(given, expected);
  }

  run<T>(fn: () => Promise<T>): Promise<T> {
    let release!: () => void;
    const previous = this.chain;
    this.chain = new Promise<void>((resolve) => {
      release = resolve;
    });
    return previous.then(fn).finally(() => release());
  }
}
