export function templateFamily(templateId: string): string {
  const match = /^(.*)_\d+$/.exec(templateId);
  return match?.[1] ?? templateId;
}
