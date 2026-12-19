"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { saveStoreBanner } from "@/lib/product-images";
import { parseOffers, type OfferSettings } from "./offers";
import { parseHomeCollections } from "./home-collections";
import { parseBanners } from "./banners";

export async function uploadBanner(form: FormData) {
  await requireRole(["SUPER_ADMIN"]);
  const file = form.get("file");
  if (!(file instanceof File)) return { error: "Zgjidh një foto." };
  try {
    const url = await saveStoreBanner(file);
    if (!url || !parseBanners([{ url, published: false }])) return { error: "Cloudinary nuk ktheu një adresë të vlefshme." };
    return { url };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Ngarkimi dështoi." };
  }
}

export type SaveState = { error: boolean; message: string };

export async function saveOnlineStore(_: SaveState, form: FormData): Promise<SaveState> {
  await requireRole(["SUPER_ADMIN"]);
  const text = (key: string) => String(form.get(key) ?? "").trim();
  const ids = (key: string): number[] => {
    const value: unknown = JSON.parse(text(key));
    if (!Array.isArray(value) || value.length > 20000 ||
      !value.every((id) => Number.isInteger(id) && id > 0 && id <= 2147483647)) throw Error("Përzgjedhja nuk është e vlefshme.");
    return [...new Set<number>(value)];
  };
  const name = text("name");
  const phone = text("phone").replace(/[+()\s-]/g, "");
  const warehouseId = Number(text("warehouseId"));
  if (!name || name.length > 100 || !Number.isInteger(warehouseId) || warehouseId <= 0 ||
    warehouseId > 2147483647 || (phone && !/^[1-9]\d{6,14}$/.test(phone))) {
    return { error: true, message: "Kontrollo emrin, depon dhe numrin ndërkombëtar të WhatsApp-it." };
  }

  let published: number[];
  let featured: number[];
  try { published = ids("published"); featured = ids("featured"); }
  catch { return { error: true, message: "Përzgjedhja e produkteve nuk është e vlefshme." }; }
  let banners;
  try { banners = parseBanners(JSON.parse(text("banners"))); } catch { banners = null; }
  if (!banners) return { error: true, message: "Kontrollo listën e bannerëve." };
  let offers: Partial<OfferSettings> = {};
  try { if (text("offerChanges") === "1") offers = parseOffers(JSON.parse(text("offerSettings"))); }
  catch (error) { return { error: true, message: error instanceof Error ? error.message : "Kontrollo ofertat." }; }
  let colorSelections: Record<string, string[]> | undefined;
  if (text("colorChanges") === "1") {
    try {
      const parsed: unknown = JSON.parse(text("colorSelections"));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw Error();
      const items = Object.entries(parsed);
      if (items.length !== published.length || items.some(([key, colors]) =>
        !published.includes(Number(key)) || String(Number(key)) !== key || !Array.isArray(colors) || !colors.length ||
        colors.length > 1000 || colors.some((color) => typeof color !== "string" || color.length > 180) ||
        new Set(colors).size !== colors.length)) throw Error();
      colorSelections = Object.fromEntries(items);
    } catch { return { error: true, message: "Përzgjedhja e ngjyrave nuk është e vlefshme." }; }
  }
  let homeCollections;
  if (text("collectionsChanged") === "1") {
    try { homeCollections = parseHomeCollections(JSON.parse(text("homeCollections"))); } catch { homeCollections = null; }
    if (!homeCollections || Object.values(homeCollections).flat().some((id) => !published.includes(id))) {
      return { error: true, message: "Për koleksionet zgjidh deri në 4 modele të publikuara." };
    }
  }
  const storedBanners = banners.map(({ href, ...banner }) => href?.startsWith("/produktet?brand=")
    ? { ...banner, brand: new URLSearchParams(href.slice(href.indexOf("?") + 1)).get("brand") }
    : { ...banner, ...(href ? { href } : {}) });
  const presentation = { ...(homeCollections ? { homeCollections } : {}), ...(text("bannerChanges") === "1" ? { banners: storedBanners } : {}), ...offers, ...(colorSelections ? { colorSelections } : {}) };
  const publishedSet = new Set(published);
  if (featured.length > 8 || featured.some((id) => !publishedSet.has(id))) {
    return { error: true, message: "Ballina pranon deri në 8 produkte të publikuara." };
  }

  try {
    const saved = await prisma.$transaction(async (tx) => {
      const [warehouse, eligible] = await Promise.all([
        tx.warehouse.findFirst({ where: { id: warehouseId, active: true }, select: { id: true } }),
        tx.product.count({ where: { id: { in: published }, variants: { some: { active: true, price: { gte: 0 } } } } }),
      ]);
      if (!warehouse || eligible !== published.length) return false;
      if (colorSelections) {
        const [result] = await tx.$queryRaw<{ ready: boolean; valid: boolean }[]>`
          SELECT to_regprocedure('stock_app_store.color_published(jsonb,integer,text)') IS NOT NULL AS ready,
          NOT EXISTS (
            SELECT 1 FROM jsonb_each(${JSON.stringify(colorSelections)}::jsonb) AS product(id, colors)
            CROSS JOIN LATERAL jsonb_array_elements_text(product.colors) AS selected(color)
            WHERE NOT EXISTS (SELECT 1 FROM "Variant" v WHERE v."productId"=product.id::integer
              AND v.active AND v.price>=0 AND lower(btrim(v.color))=selected.color)
          ) AS valid
        `;
        if (!result.ready) return "migration";
        if (!result.valid) return false;
      }
      await tx.$executeRaw`
        INSERT INTO stock_app_store.settings (singleton,name,warehouse_id,whatsapp_number,published_ids,featured_ids,presentation)
        VALUES (true,${name},${warehouseId},${phone || null},
          ARRAY(SELECT value::integer FROM jsonb_array_elements_text(${JSON.stringify(published)}::jsonb) AS item(value)),
          ARRAY(SELECT value::integer FROM jsonb_array_elements_text(${JSON.stringify(featured)}::jsonb) AS item(value)),
          ${JSON.stringify(presentation)}::jsonb)
        ON CONFLICT (singleton) DO UPDATE SET
          name=EXCLUDED.name, warehouse_id=EXCLUDED.warehouse_id, whatsapp_number=EXCLUDED.whatsapp_number,
          published_ids=EXCLUDED.published_ids, featured_ids=EXCLUDED.featured_ids,
          presentation=stock_app_store.settings.presentation || EXCLUDED.presentation
      `;
      return true;
    });
    if (saved === "migration") return { error: true, message: "Apliko migrimin e publikimit sipas ngjyrës para ruajtjes." };
    if (!saved) return { error: true, message: "Depoja ose një nga produktet nuk është më aktiv. Rifresko faqen." };
  } catch (error) {
    console.error("Could not save Online Store settings", error);
    return { error: true, message: "Cilësimet nuk u ruajtën. Kontrollo lidhjen me databazën." };
  }
  revalidatePath("/online-store");
  return { error: false, message: "Cilësimet u ruajtën." };
}

