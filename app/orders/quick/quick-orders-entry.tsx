import { randomUUID } from "node:crypto";
import { claimStockSubmission, lockStockVariants, readStockSubmissionId, rejectStockSubmission } from "@/lib/stock-write";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getActiveWarehouses, getDefaultWarehouse } from "@/lib/warehouses";
import { QuickOrdersForm } from "./quick-orders-form";

import { QuickOrderDialog } from "./quick-order-dialog";

async function createQuickOrders(inDialog: boolean, _previous: string | null, formData: FormData): Promise<string | null> {
  "use server";

  await requireRole(["SUPER_ADMIN", "SELLER"]);

  const source = formData.get("source")?.toString() as
    | "INSTAGRAM"
    | "STORE"
    | "WHOLESALE"
    | undefined;
  const rowsRaw = formData.get("rows")?.toString();
  const requestedWarehouseId = Number(formData.get("warehouseId"));

  if (!source || !rowsRaw || !requestedWarehouseId) {
    return getErrorMessage("validation");
  }

  let parsedRows: unknown;

  try {
    parsedRows = JSON.parse(rowsRaw);
  } catch {
    return getErrorMessage("validation");
  }

  if (!Array.isArray(parsedRows) || parsedRows.length === 0) {
    return getErrorMessage("validation");
  }

  const rows = parsedRows
    .map((row) => {
      if (!row || typeof row !== "object") {
        return null;
      }

      const candidate = row as {
        variantId?: unknown;
        quantity?: unknown;
        color?: unknown;
        size?: unknown;
        price?: unknown;
      };

      const variantId = Number(candidate.variantId);
      const quantity = Number(candidate.quantity);

      if (!variantId || !Number.isSafeInteger(quantity) || quantity <= 0) {
        return null;
      }

      return {
        variantId, quantity, color: candidate.color, size: candidate.size, price: candidate.price,
      };
    })
    .filter((row) => row !== null);

  if (rows.length !== parsedRows.length) {
    return getErrorMessage("validation");
  }

  const requestedByVariant = new Map<number, number>();

  for (const row of rows) {
    requestedByVariant.set(
      row.variantId,
      (requestedByVariant.get(row.variantId) ?? 0) + row.quantity,
    );
  }

  const submissionId = readStockSubmissionId(formData);
  if (!submissionId) return getErrorMessage("validation");

  const result = await prisma.$transaction(async (tx) => {
    if (!(await claimStockSubmission(tx, submissionId))) return { duplicate: true as const };
    await lockStockVariants(tx, rows.map(({ variantId }) => variantId));
    const warehouse = await tx.warehouse.findUnique({
      where: { id: requestedWarehouseId },
      select: { id: true, active: true },
    });

    if (!warehouse?.active) {
      return rejectStockSubmission(tx, submissionId, { ok: false as const, reason: "warehouse" });
    }

    const variants = await tx.variant.findMany({
      where: {
        active: true,
        id: {
          in: [...requestedByVariant.keys()],
        },
      },
      select: {
        id: true,
        stock: true,
        color: true,
        size: true,
        price: true,
        productId: true,
        stockLevels: {
          where: { warehouseId: requestedWarehouseId },
          select: {
            quantity: true,
          },
        },
      },
    });

    if (variants.length !== requestedByVariant.size) {
      return rejectStockSubmission(tx, submissionId, { ok: false as const, reason: "variant" });
    }

    const variantsById = new Map(variants.map((variant) => [variant.id, variant]));

    for (const [variantId, quantity] of requestedByVariant.entries()) {
      const variant = variantsById.get(variantId);
      const warehouseStock = variant?.stockLevels[0]?.quantity ?? 0;

      if (!variant) return rejectStockSubmission(tx, submissionId, { ok: false as const, reason: "variant" });
      if (warehouseStock < quantity) {
        return rejectStockSubmission(tx, submissionId, {
          ok: false as const,
          reason: "stock",
          message: "Nr " + variant.size + ", " + variant.color + ": ne depo ka " + warehouseStock + " cope, ndersa ke kerkuar " + quantity + ".",
        });
      }
    }

    for (const row of rows) {
      const variant = variantsById.get(row.variantId);
      if (!variant || row.color !== variant.color || row.size !== variant.size || row.price !== Number(variant.price)) {
        return rejectStockSubmission(tx, submissionId, { ok: false as const, reason: "changed" });
      }
    }

    for (const row of rows) {
      await tx.order.create({
        data: {
          customerName: "Quick Order",
          phone: "-",
          instagram: null,
          source,
          warehouseId: requestedWarehouseId,
          status: "DONE",
          quantity: row.quantity,
          variantId: row.variantId,
          items: {
            create: {
              variantId: row.variantId,
              quantity: row.quantity,
            },
          },
        },
      });
    }

    for (const [variantId, quantity] of requestedByVariant.entries()) {
      await tx.stockLevel.update({
        where: {
          variantId_warehouseId: {
            variantId,
            warehouseId: requestedWarehouseId,
          },
        },
        data: {
          quantity: {
            decrement: quantity,
          },
        },
      });

      await tx.variant.update({
        where: { id: variantId },
        data: {
          stock: {
            decrement: quantity,
          },
        },
      });
    }

    return {
      ok: true as const,
      productIds: [...new Set(variants.map((variant) => variant.productId))],
    };
  });

  if ("duplicate" in result) {
    if (inDialog) return "saved";
    redirect("/orders");
  }
  if (!result.ok) {
    return "message" in result && typeof result.message === "string" ? result.message : getErrorMessage(result.reason);
  }

  revalidatePath("/");
  revalidatePath("/products");
  for (const productId of result.productIds) {
    revalidatePath(`/products/${productId}`);
  }
  revalidatePath("/orders");
  revalidatePath("/orders/new");
  revalidatePath("/orders/create");
  revalidatePath("/orders/quick");

  if (inDialog) return "saved";
  redirect("/orders");
}

export function getErrorMessage(error?: string) {
  switch (error) {
    case "changed":
      return "Cmimi, ngjyra ose numri ka ndryshuar. Kontrollo variantin para ruajtjes.";
    case "stock":
      return "Nuk ka stok te mjaftueshem per nje ose me shume rreshta.";
    case "variant":
      return "Nje nga variantet nuk ekziston me.";
    case "validation":
      return "Ploteso variantin dhe nje sasi valide per cdo rresht qe don te ruash.";
    case "warehouse":
      return "Zgjidh nje depo aktive para se te ruash porosine.";
    default:
      return null;
  }
}

export async function QuickOrdersEntry({ modal = false, triggerClassName }: { modal?: boolean; triggerClassName?: string }) {
  await requireRole(["SUPER_ADMIN", "SELLER"]);
  const [products, warehouses, defaultWarehouse] = await Promise.all([
    prisma.product.findMany({
      where: {
        variants: {
          some: {
            active: true,
            stock: {
              gt: 0,
            },
          },
        },
      },
      select: {
        id: true,
        name: true,
        brand: true,
        variants: {
          where: {
            active: true,
          },
          select: {
            imagePath: true,
            stockLevels: {
              where: {
                quantity: {
                  gt: 0,
                },
              },
              select: {
                warehouseId: true,
              },
            },
          },
        },
      },
      orderBy: [{ name: "asc" }, { brand: "asc" }],
    }),
    getActiveWarehouses(),
    getDefaultWarehouse(),
  ]);

  const props = {
    action: createQuickOrders.bind(null, modal),
    submissionId: randomUUID(),
    warehouses: warehouses.map(({ id, name }) => ({ id, name })),
    defaultWarehouseId: defaultWarehouse?.id ?? warehouses[0]?.id ?? null,
    products: products.map(({ id, name, brand, variants }) => ({
      id, name, brand,
      imagePath: variants.find((variant) => variant.imagePath)?.imagePath ?? null,
      warehouseIds: [...new Set(variants.flatMap(({ stockLevels }) => stockLevels.map(({ warehouseId }) => warehouseId)))],
    })),
  };
  return modal ? <QuickOrderDialog {...props} triggerClassName={triggerClassName} /> : <QuickOrdersForm {...props} />;
}
