export function groupBit(userGroup: number): bigint {
  if (!Number.isInteger(userGroup) || userGroup < 1 || userGroup > 64) {
    return 0n;
  }
  return 1n << BigInt(userGroup - 1);
}

export function isVisible(visibleInQc: number, groupMask: bigint, userGroup: number): boolean {
  if (visibleInQc <= 0) {
    return false;
  }
  const bit = groupBit(userGroup);
  return bit !== 0n && (groupMask & bit) !== 0n;
}

export function parseGroupMask(raw: string | undefined): bigint {
  if (!raw || raw.trim() === "") {
    return 0n;
  }
  try {
    return BigInt(raw);
  } catch {
    return 0n;
  }
}
