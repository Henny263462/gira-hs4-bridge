/** Family id is the template id without a trailing `_n` variant suffix. ASSUMED, OBSERVED in design 4. */
export function templateFamily(templateId: string): string {
  const match = /^(.*)_\d+$/.exec(templateId);
  return match?.[1] ?? templateId;
}
