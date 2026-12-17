import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { resolveWarehouseStock } from "@/lib/stock-levels";
import { lockStockVariants } from "@/lib/stock-write";
import { getDefaultWarehouse } from "@/lib/warehouses";

type StockUpdate = { variantId: number; expectedStock: number; stock: number };
const validQuantity = (value: number) => Number.isInteger(value) && value >= 0 && value <= 2147483647;

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user || !hasRole(user, ["SUPER_ADMIN", "WAREHOUSE"])) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const payload = await request.json().catch(() => null);
  const productId = payload?.productId;
  const warehouseId = payload?.warehouseId;
  const updates: StockUpdate[] = payload?.updates;
  if (!validQuantity(productId) || !productId || !validQuantity(warehouseId) || !warehouseId ||
      !Array.isArray(updates) || !updates.length || updates.length > 200 ||
      updates.some((row) => !row || !validQuantity(row.variantId) || !row.variantId ||
        !validQuantity(row.expectedStock) || !validQuantity(row.stock)) ||
      new Set(updates.map(({ variantId }) => variantId)).size !== updates.length) {
    return NextResponse.json({ error: "Zgjidh nje depo dhe shkruaj sasi te vlefshme." }, { status: 400 });
  }

  const defaultWarehouse = await getDefaultWarehouse();
  const ids = updates.map(({ variantId }) => variantId);
  const result = await prisma.$transaction(async (tx) => {
    await lockStockVariants(tx, ids);
    const warehouse = await tx.warehouse.findUnique({ where: { id: warehouseId }, select: { active: true } });
    if (!warehouse?.active) return "warehouse";
    const variants = await tx.variant.findMany({
      where: { id: { in: ids }, productId, active: true },
      select: { id: true, stock: true, stockLevels: { select: { warehouseId: true, quantity: true } } },
    });
    if (variants.length !== ids.length) return "conflict";
    const byId = new Map(variants.map((variant) => [variant.id, variant]));
    for (const update of updates) {
      const variant = byId.get(update.variantId)!;
      const stock = resolveWarehouseStock(variant.stockLevels, variant.stock, warehouseId, defaultWarehouse?.id);
      if (stock !== update.expectedStock) return "conflict";
    }
    for (const update of updates) {
      const variant = byId.get(update.variantId)!;
      if (!variant.stockLevels.length && variant.stock > 0 && defaultWarehouse && warehouseId !== defaultWarehouse.id) {
        await tx.stockLevel.create({
          data: { variantId: variant.id, warehouseId: defaultWarehouse.id, quantity: variant.stock },
        });
      }
      await tx.stockLevel.upsert({
        where: { variantId_warehouseId: { variantId: variant.id, warehouseId } },
        update: { quantity: update.stock },
        create: { variantId: variant.id, warehouseId, quantity: update.stock },
      });
      const totals = await tx.stockLevel.aggregate({ where: { variantId: variant.id }, _sum: { quantity: true } });
      await tx.variant.update({ where: { id: variant.id }, data: { stock: totals._sum.quantity ?? 0 } });
    }
    return "saved";
  });

  if (result === "warehouse") return NextResponse.json({ error: "Depoja nuk u gjet." }, { status: 400 });
  if (result === "conflict") {
    return NextResponse.json({ error: "Stoku ka ndryshuar. Rifresko listen dhe kontrollo sasite para ruajtjes." }, { status: 409 });
  }
  revalidatePath("/");
  revalidatePath("/products");
  revalidatePath(`/products/${productId}`);
  return NextResponse.json({ ok: true });
}
