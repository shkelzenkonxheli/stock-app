type StockVariant = { id: number; stock: number };

export async function refreshOrderStock<Variant extends StockVariant>(
  warehouseId: number, productIds: number[], cache: Record<string, Variant[]>,
) {
  const entries = await Promise.all([...new Set(productIds.filter((id) => id > 0))].map(async (productId): Promise<[string, Variant[]]> => {
    const key = warehouseId + ":" + productId;
    const response = await fetch("/api/products/" + productId + "/variants?warehouseId=" + warehouseId, { cache: "no-store" });
    if (!response.ok) throw new Error("Nuk u rifreskua stoku. Provo perseri.");
    const fresh = await response.json() as Variant[];
    const ids = new Set(fresh.map(({ id }) => id));
    const unavailable = (cache[key] ?? []).filter(({ id }) => !ids.has(id)).map((item) => ({ ...item, stock: 0 }));
    return [key, [...fresh, ...unavailable]];
  }));
  return Object.fromEntries(entries);
}
