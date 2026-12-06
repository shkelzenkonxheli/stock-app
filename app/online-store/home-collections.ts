export const homeCollectionList = [
  { key: "new", title: "Koleksioni i ri" },
  { key: "luxury", title: "Luxury" },
  { key: "bestsellers", title: "Më të shiturat" },
] as const;

export type HomeCollections = Record<(typeof homeCollectionList)[number]["key"], number[]>;

export function parseHomeCollections(value: unknown): HomeCollections | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const rows = value as Record<string, unknown>;
  const result: HomeCollections = { new: [], luxury: [], bestsellers: [] };
  for (const { key } of homeCollectionList) {
    const ids = rows[key];
    if (!Array.isArray(ids) || ids.length > 4 || new Set(ids).size !== ids.length ||
      !ids.every((id) => Number.isInteger(id) && id > 0 && id <= 2147483647)) return null;
    result[key] = ids;
  }
  return result;
}

