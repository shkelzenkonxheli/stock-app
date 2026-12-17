import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { addWarehouseStock, claimStockSubmission, lockStockVariants, readStockSubmissionId, rejectStockSubmission } from "@/lib/stock-write";
import { prisma } from "@/lib/prisma";
import { getDefaultWarehouse } from "@/lib/warehouses";

type StockUpdatePayload = {
  productId?: number;
  warehouseId?: number | null;
  reason?: string;
  submissionId?: string;
  updates?: Array<{
    variantId?: number;
    quantity?: number;
  }>;
};

export async function POST(request: Request) {
  const currentUser = await getCurrentUser();

  if (!currentUser || !hasRole(currentUser, ["SUPER_ADMIN", "WAREHOUSE"])) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let payload: StockUpdatePayload;

  try {
    payload = (await request.json()) as StockUpdatePayload;
  } catch {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  if (!payload || !Array.isArray(payload.updates) || payload.updates.some((row) => !row)) {
    return NextResponse.json({ error: "Missing stock updates" }, { status: 400 });
  }
  const context = new FormData();
  if (typeof payload.submissionId === "string") context.set("submissionId", payload.submissionId);
  const submissionId = readStockSubmissionId(context);
  const productId = Number(payload.productId);
  const requestedWarehouseId = Number(payload.warehouseId);
  const reason =
    payload.reason === "CUSTOMER_RETURN" ? "CUSTOMER_RETURN" : "INCOMING_STOCK";
  const updates = (payload.updates ?? [])
    .map((item) => ({
      variantId: Number(item.variantId),
      quantity: Number(item.quantity),
    }))
    .filter(
      (item) =>
        Number.isInteger(item.variantId) &&
        item.variantId > 0 &&
        Number.isInteger(item.quantity) &&
        item.quantity > 0,
    );

  if (!Number.isInteger(productId) || productId <= 0 || !submissionId || !updates.length || updates.length !== payload.updates.length || new Set(updates.map(({ variantId }) => variantId)).size !== updates.length) {
    return NextResponse.json({ error: "Missing stock updates" }, { status: 400 });
  }

  const defaultWarehouse = await getDefaultWarehouse();
  const warehouseId =
    Number.isInteger(requestedWarehouseId) && requestedWarehouseId > 0
      ? requestedWarehouseId
      : defaultWarehouse?.id;

  if (!warehouseId) {
    return NextResponse.json({ error: "Warehouse not found" }, { status: 400 });
  }

  const result = await prisma.$transaction(async (tx) => {
    if (!(await claimStockSubmission(tx, submissionId))) return true;
    const ids = updates.map(({ variantId }) => variantId);
    await lockStockVariants(tx, ids);
    const warehouse = await tx.warehouse.findUnique({ where: { id: warehouseId }, select: { active: true } });
    const variants = await tx.variant.findMany({
      where: { id: { in: ids }, productId, active: true },
      select: { id: true, stock: true, stockLevels: { select: { id: true }, take: 1 } },
    });
    if (!warehouse?.active || variants.length !== updates.length) return rejectStockSubmission(tx, submissionId, false);
    const byId = new Map(variants.map((variant) => [variant.id, variant]));
    for (const { variantId, quantity } of updates) {
      await addWarehouseStock(tx, byId.get(variantId)!, warehouseId, defaultWarehouse?.id, quantity);
    }
    await tx.stockMovement.createMany({ data: updates.map((row) => ({ ...row, warehouseId, reason })) });
    return true;
  });
  if (!result) return NextResponse.json({ error: "Depoja ose variantet nuk u gjeten." }, { status: 409 });

  revalidatePath("/products");
  revalidatePath(`/products/${productId}`);

  return NextResponse.json({ ok: true });
}
