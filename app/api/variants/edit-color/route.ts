import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ProductImageUploadError, saveProductImage } from "@/lib/product-images";
import { invalidPriceMessage, parseOptionalPrice } from "../optional-price";

class ColorEditError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user || !hasRole(user, ["SUPER_ADMIN", "WAREHOUSE"])) {
    return NextResponse.json({ error: "Nuk ke leje për ta edituar ngjyrën." }, { status: 401 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Formulari nuk është i vlefshëm." }, { status: 400 });
  }

  const productId = Number(form.get("productId"));
  const source = form.get("source");
  const name = form.get("name");
  const color = typeof name === "string" ? name.trim() : "";
  const price = parseOptionalPrice(form.get("price"));
  const file = form.get("image");
  const image = file instanceof File && file.size > 0 ? file : null;
  if (!Number.isSafeInteger(productId) || productId <= 0 || productId > 2147483647 ||
      typeof source !== "string" || !source.trim() || !color || color.length > 180) {
    return NextResponse.json({ error: "Shkruaj një emër të vlefshëm për ngjyrën." }, { status: 400 });
  }
  if (price === undefined) return NextResponse.json({ error: invalidPriceMessage }, { status: 400 });
  if (image && image.size > 4 * 1024 * 1024) {
    return NextResponse.json({ error: "Zgjidh një foto deri në 4 MB." }, { status: 400 });
  }

  const colorKey = (value: string) => value.trim().toLowerCase();
  function getGroup(variants: { id: number; color: string; active: boolean }[]) {
    const group = variants.filter((variant) => variant.color === source);
    if (!group.some((variant) => variant.active)) {
      throw new ColorEditError("Ngjyra nuk u gjet. Rifresko produktin dhe provo përsëri.", 404);
    }
    if (source !== color && variants.some((variant) =>
      variant.color !== source && colorKey(variant.color) === colorKey(color),
    )) {
      throw new ColorEditError("Ky model e ka tashmë një ngjyrë me këtë emër.", 409);
    }
    return group;
  }

  try {
    if (image) {
      getGroup(await prisma.variant.findMany({
        where: { productId },
        select: { id: true, color: true, active: true },
      }));
    }
    const imagePath = image ? await saveProductImage(productId, image) : null;
    if (image && !imagePath) throw new ProductImageUploadError("Fotoja nuk u ngarkua.");

    const variantIds = await prisma.$transaction(async (tx) => {
      if (colorKey(source) !== colorKey(color)) {
        const [store] = await tx.$queryRaw<{ ready: boolean }[]>`
          SELECT to_regclass('stock_app_store.settings') IS NOT NULL AS ready
        `;
        if (store?.ready) {
          await tx.$executeRaw`
            UPDATE stock_app_store.settings AS store
            SET presentation = jsonb_set(
              store.presentation, ARRAY['colorSelections', ${String(productId)}],
              CASE WHEN EXISTS (
                SELECT 1 FROM "Variant" v WHERE v."productId" = ${productId}
                AND v.color <> ${source} AND lower(btrim(v.color)) = ${colorKey(source)}
              ) THEN (store.presentation->'colorSelections'->${String(productId)})
                || jsonb_build_array(${colorKey(color)}::text)
              ELSE (SELECT jsonb_agg(
                CASE WHEN item = ${colorKey(source)} THEN ${colorKey(color)} ELSE item END
                ORDER BY position
              ) FROM jsonb_array_elements_text(
                store.presentation->'colorSelections'->${String(productId)}
              ) WITH ORDINALITY AS colors(item, position)) END, false)
            WHERE singleton
              AND jsonb_typeof(store.presentation->'colorSelections'->${String(productId)}) = 'array'
              AND (store.presentation->'colorSelections'->${String(productId)}) @> jsonb_build_array(${colorKey(source)}::text)
              AND NOT ((store.presentation->'colorSelections'->${String(productId)}) @> jsonb_build_array(${colorKey(color)}::text))
          `;
        }
      }

      const variants = await tx.$queryRaw<{ id: number; color: string; active: boolean }[]>`
        SELECT id, color, active FROM "Variant" WHERE "productId" = ${productId} ORDER BY id FOR UPDATE
      `;
      const ids = getGroup(variants).map((variant) => variant.id);
      if (source !== color || imagePath || price !== null) {
        await tx.variant.updateMany({
          where: { id: { in: ids } },
          data: { color, ...(imagePath ? { imagePath } : {}), ...(price !== null ? { price } : {}) },
        });
      }
      return ids;
    });

    revalidatePath("/products");
    revalidatePath(`/products/${productId}`);
    revalidatePath("/online-store");
    return NextResponse.json({ variantIds, color, imagePath, price: price === null ? null : Number(price) });
  } catch (error) {
    if (error instanceof ColorEditError || error instanceof ProductImageUploadError) {
      return NextResponse.json({ error: error.message }, { status: error instanceof ColorEditError ? error.status : 400 });
    }
    console.error("Could not edit variant color", error);
    return NextResponse.json({ error: "Ndryshimet nuk u ruajtën. Provo përsëri." }, { status: 500 });
  }
}
