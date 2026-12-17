import { lockStockVariants } from "@/lib/stock-write";
import type { Prisma } from "@/app/generated/prisma/client";

// Run inside a transaction: claiming the status locks the order against duplicate returns.
export async function cancelOrderAndRestoreStock(tx: Prisma.TransactionClient, orderId: number) {
  const claimed = await tx.order.updateMany({
    where: { id: orderId, status: { not: "CANCELED" } },
    data: { status: "CANCELED" },
  });
  if (claimed.count === 0) return;

  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { warehouseId: true, variantId: true, quantity: true, items: { select: { variantId: true, quantity: true } } },
  });
  const defaultWarehouse = order.warehouseId ? null : await tx.warehouse.findFirst({
    where: { isDefault: true }, orderBy: { id: "asc" },
  });
  const warehouseId = order.warehouseId ?? defaultWarehouse?.id;
  if (!warehouseId) throw new Error("Depoja e porosise nuk u gjet. Anulimi nuk u krye.");

  const items = order.items.length > 0 ? order.items
    : order.variantId && order.quantity ? [{ variantId: order.variantId, quantity: order.quantity }] : [];
  await lockStockVariants(tx, items.map(({ variantId }) => variantId));
  for (const item of [...items].sort((a, b) => a.variantId - b.variantId)) {
    const variant = await tx.variant.findUniqueOrThrow({
      where: { id: item.variantId }, select: { stock: true, stockLevels: true },
    });
    // Preserve remaining legacy stock before creating its first warehouse record.
    if (variant.stockLevels.length === 0 && variant.stock > 0) {
      const legacyWarehouse = defaultWarehouse ?? await tx.warehouse.findFirst({
        where: { isDefault: true }, orderBy: { id: "asc" },
      });
      if (!legacyWarehouse) throw new Error("Depoja kryesore nuk u gjet. Anulimi nuk u krye.");
      await tx.stockLevel.create({ data: { variantId: item.variantId, warehouseId: legacyWarehouse.id, quantity: variant.stock } });
    }
    await tx.stockLevel.upsert({
      where: { variantId_warehouseId: { variantId: item.variantId, warehouseId } },
      create: { variantId: item.variantId, warehouseId, quantity: item.quantity },
      update: { quantity: { increment: item.quantity } },
    });
    const levels = await tx.stockLevel.aggregate({ where: { variantId: item.variantId }, _sum: { quantity: true } });
    await tx.variant.update({
      where: { id: item.variantId }, data: { stock: levels._sum.quantity ?? 0 },
    });
    await tx.stockMovement.create({
      data: { variantId: item.variantId, warehouseId, quantity: item.quantity, reason: "CUSTOMER_RETURN" },
    });
  }
}
