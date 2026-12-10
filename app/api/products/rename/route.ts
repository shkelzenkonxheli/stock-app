import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { invalidPriceMessage, parseOptionalPrice } from "@/app/api/variants/optional-price";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user || !hasRole(user, ["SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Nuk ke leje për ta edituar modelin." }, { status: 401 });
  }

  const data = await request.json().catch(() => null);
  const id = data?.productId;
  const name = typeof data?.name === "string" ? data.name.trim() : "";
  const price = parseOptionalPrice(data?.price);
  if (!Number.isSafeInteger(id) || id <= 0 || id > 2147483647 || !name || name.length > 180) {
    return NextResponse.json({ error: "Shkruaj një emër të vlefshëm për modelin." }, { status: 400 });
  }
  if (price === undefined) return NextResponse.json({ error: invalidPriceMessage }, { status: 400 });

  const result = await prisma.$transaction(async (tx) => {
    const [product] = await tx.$queryRaw<{ name: string; brand: string }[]>`
      SELECT name, brand FROM "Product" WHERE id = ${id} FOR UPDATE
    `;
    if (!product) return "missing";
    if (product.name !== name) {
      if (product.name !== data.previousName) return "stale";

      const duplicate = await tx.product.findFirst({
        where: {
          id: { not: id },
          brand: { equals: product.brand, mode: "insensitive" },
          name: { equals: name, mode: "insensitive" },
        },
        select: { id: true },
      });
      if (duplicate) return "duplicate";
      await tx.product.update({ where: { id }, data: { name } });
    }

    if (price !== null) {
      await tx.$queryRaw`SELECT id FROM "Variant" WHERE "productId" = ${id} ORDER BY id FOR UPDATE`;
      await tx.variant.updateMany({ where: { productId: id }, data: { price } });
    }
    return "saved";
  });
  if (result === "missing") return NextResponse.json({ error: "Modeli nuk u gjet." }, { status: 404 });
  if (result === "stale") return NextResponse.json({ error: "Emri ka ndryshuar. Rifresko produktin." }, { status: 409 });
  if (result === "duplicate") return NextResponse.json({ error: "Ky emër ekziston tashmë për këtë markë." }, { status: 409 });

  revalidatePath("/");
  revalidatePath("/products");
  revalidatePath(`/products/${id}`);
  revalidatePath("/online-store");
  return NextResponse.json({ name, price: price === null ? null : Number(price) });
}
