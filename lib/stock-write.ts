import type { Prisma } from "@/app/generated/prisma/client";

export function readStockSubmissionId(formData: FormData) {
  const value = formData.get("submissionId");
  return typeof value === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value) ? value : null;
}

export async function claimStockSubmission(tx: Prisma.TransactionClient, id: string) {
  return (await tx.$executeRaw`INSERT INTO "StockSubmission" (id) VALUES (${id}::uuid) ON CONFLICT DO NOTHING`) === 1;
}

export async function lockStockVariants(tx: Prisma.TransactionClient, ids: number[]) {
  // Match the checkout lock order so warehouse stock and variant totals can be updated together.
  await tx.$queryRaw`SELECT id FROM "StockLevel" WHERE "variantId" = ANY(${ids}::int[]) ORDER BY "variantId", "warehouseId" FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM "Variant" WHERE id = ANY(${ids}::int[]) ORDER BY id FOR UPDATE`;
}

export async function rejectStockSubmission<T>(tx: Prisma.TransactionClient, id: string, result: T) {
  await tx.$executeRaw`DELETE FROM "StockSubmission" WHERE id = ${id}::uuid`;
  return result;
}

export async function addWarehouseStock(
  tx: Prisma.TransactionClient, variant: { id: number; stock: number; stockLevels: { id: number }[] },
  warehouseId: number, defaultWarehouseId: number | undefined, quantity: number,
) {
  if (!variant.stockLevels.length && variant.stock > 0) {
    if (!defaultWarehouseId) throw new Error("Depoja kryesore nuk u gjet.");
    await tx.stockLevel.create({ data: { variantId: variant.id, warehouseId: defaultWarehouseId, quantity: variant.stock } });
  }
  await tx.stockLevel.upsert({
    where: { variantId_warehouseId: { variantId: variant.id, warehouseId } },
    create: { variantId: variant.id, warehouseId, quantity },
    update: { quantity: { increment: quantity } },
  });
  const levels = await tx.stockLevel.aggregate({ where: { variantId: variant.id }, _sum: { quantity: true } });
  await tx.variant.update({ where: { id: variant.id }, data: { stock: levels._sum.quantity ?? 0 } });
}
