import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseBanners } from "./banners";
import { parseOffers, type OfferSettings } from "./offers";
import { parseHomeCollections } from "./home-collections";
import { StoreForm } from "./store-form";

type Settings = { name: string; warehouse_id: number | null; whatsapp_number: string | null; published_ids: number[]; featured_ids: number[]; banners: unknown; offers: unknown; offer_groups: unknown; home_collections: unknown; color_selections: Record<string, string[]> | null };

export default async function OnlineStorePage() {
  await requireRole(["SUPER_ADMIN"]);
  const [schema] = await prisma.$queryRaw<{ ready: boolean }[]>`
    SELECT to_regclass('stock_app_store.settings') IS NOT NULL AS ready
  `;
  if (!schema.ready) return <main className="space-y-3">
    <h1 className="text-2xl font-bold">Online Store</h1>
    <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">Paneli është gati. Migrimi i Online Store duhet të aplikohet në databazën e këtij ambienti para se të ruash produktet.</p>
  </main>;

  const [rows, warehouses, products, stock, colorKeys] = await Promise.all([
    prisma.$queryRaw<Settings[]>`SELECT name,warehouse_id,whatsapp_number,published_ids,featured_ids,presentation->'banners' AS banners,presentation->'offers' AS offers,presentation->'offerGroups' AS offer_groups,presentation->'colorSelections' AS color_selections,presentation->'homeCollections' AS home_collections FROM stock_app_store.settings WHERE singleton`,
    prisma.warehouse.findMany({ where: { active: true }, select: { id: true, name: true, isDefault: true }, orderBy: [{ isDefault: "desc" }, { name: "asc" }] }),
    prisma.product.findMany({
      select: { id: true, name: true, brand: true, variants: { select: { id: true, color: true, imagePath: true, active: true, price: true }, orderBy: { id: "asc" } } },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
    prisma.$queryRaw<{ variantId: number; warehouseId: number; total: number }[]>`
      WITH named AS (
        SELECT id FROM "Warehouse" WHERE active AND lower(btrim(name)) IN ('lipjan','prishtin','prishtinë','prishtina')
      ), eligible AS (
        SELECT id FROM named
        UNION ALL
        SELECT w.id FROM "Warehouse" w JOIN stock_app_store.settings s ON s.warehouse_id=w.id
        WHERE w.active AND NOT EXISTS(SELECT 1 FROM named)
      )
      SELECT l."variantId", l."warehouseId", GREATEST(0,l.quantity) AS total
      FROM "StockLevel" l JOIN eligible w ON w.id=l."warehouseId"
      UNION ALL
      SELECT v.id, w.id, GREATEST(0,v.stock)
      FROM "Variant" v CROSS JOIN eligible w
      WHERE w.id=(SELECT id FROM "Warehouse" WHERE active AND "isDefault" ORDER BY id LIMIT 1)
        AND NOT EXISTS(SELECT 1 FROM "StockLevel" l WHERE l."variantId"=v.id)
    `,
    prisma.$queryRaw<{ id: number; key: string }[]>`SELECT id,lower(btrim(color)) AS key FROM "Variant"`,
  ]);
  const keyByVariant = new Map(colorKeys.map(({ id, key }) => [id, key]));
  const stockByVariant = new Map<number, Record<number, number>>();
  for (const { variantId, warehouseId, total } of stock) {
    const quantities = stockByVariant.get(variantId) ?? {};
    quantities[warehouseId] = total;
    stockByVariant.set(variantId, quantities);
  }
  const models = products.map(({ variants, ...product }) => {
    const colors = new Map<string, { key: string; label: string; image: string | null; stock: Record<number, number>; onlineStock: number; inStockPriceCents: number | null; eligible: boolean; priceCents: number }>();
    let priceCents = Infinity;
    for (const variant of variants) {
      const key = keyByVariant.get(variant.id) ?? variant.color;
      const cents = Math.round(Number(variant.price) * 100);
      const eligible = variant.active && cents >= 0;
      const color = colors.get(key) ?? { key, label: variant.color.trim() || "Pa ngjyrë", image: null, stock: {}, onlineStock: 0, inStockPriceCents: null, eligible: false, priceCents: Infinity };
      if (variant.imagePath && (!color.image || (eligible && !color.eligible))) color.image = variant.imagePath;
      for (const [warehouse, quantity] of Object.entries(stockByVariant.get(variant.id) ?? {})) {
        const id = Number(warehouse);
        color.stock[id] = (color.stock[id] ?? 0) + quantity;
        if (eligible) color.onlineStock += quantity;
      }
      if (eligible) { color.eligible = true; color.priceCents = Math.min(color.priceCents, cents); priceCents = Math.min(priceCents, cents); }
      if (eligible && Object.values(stockByVariant.get(variant.id) ?? {}).some((quantity) => quantity > 0)) {
        color.inStockPriceCents = Math.min(color.inStockPriceCents ?? cents, cents);
      }
      colors.set(key, color);
    }
    return { ...product, priceCents: Number.isFinite(priceCents) ? priceCents : 0, colors: [...colors.values()].map((color) => ({
      ...color, priceCents: Number.isFinite(color.priceCents) ? color.priceCents : 0,
    })) };
  });
  const settings = rows[0];
  let offerSettings: OfferSettings = { offers: [], offerGroups: [] };
  try { offerSettings = parseOffers({ offers: settings?.offers ?? [], offerGroups: settings?.offer_groups ?? [] }); } catch {}
  const originallyPublished = new Set(settings?.published_ids ?? []);
  const colors = Object.fromEntries(models.filter(({ id }) => originallyPublished.has(id)).flatMap(({ id, colors }) => {
    const saved = settings?.color_selections?.[id];
    const chosen = colors.filter(({ key, eligible }) => eligible && (!Array.isArray(saved) || saved.includes(key))).map(({ key }) => key);
    return chosen.length ? [[id, chosen]] : [];
  }));
  const published = Object.keys(colors).map(Number);
  const collections = parseHomeCollections(settings?.home_collections) ?? { new: (settings?.featured_ids ?? []).slice(0, 4), luxury: [], bestsellers: [] };
  return <main className="mx-auto max-w-6xl space-y-5">
    <header>
      <h1 className="text-2xl font-bold tracking-tight">Online Store</h1>
      <p className="mt-1 text-sm text-slate-600">Menaxho katalogun e dyqanit dhe produktet që dalin në ballinë.</p>
    </header>
    <StoreForm
      warehouses={warehouses}
      products={models}
      initial={{ collections, colors, offerSettings, banners: parseBanners(settings?.banners) ?? [], name: settings?.name ?? "", phone: settings?.whatsapp_number ?? "",
        warehouseId: warehouses.find(({ id }) => id === settings?.warehouse_id)?.id ?? warehouses[0]?.id,
        published, featured: (settings?.featured_ids ?? []).filter((id) => published.includes(id)) }}
    />
  </main>;
}

