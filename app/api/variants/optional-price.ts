export function parseOptionalPrice(value: unknown): string | null | undefined {
  if (value == null) return null;
  if (typeof value !== "string") return undefined;
  const price = value.trim().replace(",", ".");
  if (!price) return null;
  return /^\d{1,8}(?:\.\d{1,2})?$/.test(price) ? price : undefined;
}

export const invalidPriceMessage = "Shkruaj një çmim nga 0 deri në 99999999,99, me deri në dy shifra dhjetore.";
