import { randomUUID } from "node:crypto";
import { claimStockSubmission, lockStockVariants, readStockSubmissionId, rejectStockSubmission } from "@/lib/stock-write";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { FlashMessage } from "@/app/components/flash-message";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getActiveWarehouses, getDefaultWarehouse } from "@/lib/warehouses";
import { OrderForm } from "./order-form";

export const metadata = {
  title: "Porosi Normale",
};

type NewOrderPageProps = {
  searchParams?: Promise<{
    error?: string;
  }>;
};

async function createOrder(_previous: string | null, formData: FormData): Promise<string | null> {
  "use server";

  await requireRole(["SUPER_ADMIN", "SELLER"]);

  const source = formData.get("source")?.toString() as
    | "INSTAGRAM"
    | "STORE"
    | "WHOLESALE"
    | undefined;
  const itemsRaw = formData.get("items")?.toString();
  const customerName = formData.get("customerName")?.toString().trim();
  const phone = formData.get("phone")?.toString().trim().replace(/[ ()-]/g, "") ?? "";
  const instagram = formData.get("instagram")?.toString().trim();
  const notes = formData.get("notes")?.toString().trim();
  const requestedWarehouseId = Number(formData.get("warehouseId"));

  if (!source || !itemsRaw || !customerName || !requestedWarehouseId) {
    return getErrorMessage("validation");
  }

  if (!/^\+?[0-9]{7,15}$/.test(phone)) return "Shkruaj nje numer telefoni te vlefshem me 7 deri ne 15 shifra.";

  let parsedItems: unknown;

  try {
    parsedItems = JSON.parse(itemsRaw);
  } catch {
    return getErrorMessage("validation");
  }

  if (!Array.isArray(parsedItems) || parsedItems.length === 0) {
    return getErrorMessage("validation");
  }

  const items = parsedItems
    .map((item) => {
      if (!item || typeof item !== "object") {
        return null;
      }

      const candidate = item as { variantId?: unknown; quantity?: unknown; color?: unknown; size?: unknown; price?: unknown };
      const variantId = Number(candidate.variantId);
      const quantity = Number(candidate.quantity);

      if (!variantId || !Number.isSafeInteger(quantity) || quantity <= 0) {
        return null;
      }

      return { variantId, quantity, color: candidate.color, size: candidate.size, price: candidate.price };
    })
    .filter((item) => item !== null);

  if (items.length !== parsedItems.length) {
    return getErrorMessage("validation");
  }

  const submissionId = readStockSubmissionId(formData);
  if (!submissionId) return getErrorMessage("validation");

  const result = await prisma.$transaction(async (tx) => {
    if (!(await claimStockSubmission(tx, submissionId))) return { duplicate: true as const };
    await lockStockVariants(tx, items.map(({ variantId }) => variantId));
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
          in: items.map((item) => item.variantId),
        },
      },
      select: {
        id: true,
        productId: true,
        active: true,
        color: true,
        size: true,
        price: true,
        stock: true,
        stockLevels: {
          where: { warehouseId: requestedWarehouseId },
          select: {
            quantity: true,
          },
        },
      },
    });

    if (variants.length !== items.length) {
      return rejectStockSubmission(tx, submissionId, { ok: false as const, reason: "variant" });
    }

    const variantsById = new Map(
      variants.map((variant) => [variant.id, variant]),
    );

    for (const item of items) {
      const variant = variantsById.get(item.variantId);

      if (!variant?.active) {
        return rejectStockSubmission(tx, submissionId, { ok: false as const, reason: "variant" });
      }

      if (item.color !== variant.color || item.size !== variant.size || item.price !== Number(variant.price)) {
        return rejectStockSubmission(tx, submissionId, { ok: false as const, reason: "changed" });
      }
      const warehouseStock = variant.stockLevels[0]?.quantity ?? 0;

      if (warehouseStock < item.quantity) {
        return rejectStockSubmission(tx, submissionId, {
          ok: false as const,
          reason: "stock",
          message: "Nr " + variant.size + ", " + variant.color + ": ne depo ka " + warehouseStock + " cope, ndersa ke kerkuar " + item.quantity + ".",
        });
      }
    }

    const totalQuantity = items.reduce((sum, item) => sum + item.quantity, 0);
    const primaryVariantId = items[0]?.variantId;

    const order = await tx.order.create({
      data: {
        customerName,
        phone,
        instagram: instagram || null,
        source,
        warehouseId: requestedWarehouseId,
        notes: notes || null,
        status: "DONE",
        quantity: totalQuantity,
        variantId: primaryVariantId,
      },
    });

    await tx.orderItem.createMany({
      data: items.map((item) => ({
        orderId: order.id,
        variantId: item.variantId,
        quantity: item.quantity,
      })),
    });

    for (const item of items) {
      await tx.stockLevel.update({
        where: {
          variantId_warehouseId: {
            variantId: item.variantId,
            warehouseId: requestedWarehouseId,
          },
        },
        data: {
          quantity: {
            decrement: item.quantity,
          },
        },
      });

      await tx.variant.update({
        where: { id: item.variantId },
        data: {
          stock: {
            decrement: item.quantity,
          },
        },
      });
    }

    return {
      ok: true as const,
      orderId: order.id,
      productIds: [...new Set(variants.map((variant) => variant.productId))],
    };
  });

  if ("duplicate" in result) redirect("/orders");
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

  redirect("/orders");
}

function getErrorMessage(error?: string) {
  switch (error) {
    case "changed":
      return "Cmimi, ngjyra ose numri ka ndryshuar. Ringarko variantin para se ta ruash porosine.";
    case "stock":
      return "Nuk ka stok te mjaftueshem per kete variant.";
    case "variant":
      return "Varianti i zgjedhur nuk ekziston me.";
    case "validation":
      return "Ploteso fushat kryesore para se te ruash porosine.";
    case "warehouse":
      return "Zgjidh nje depo aktive para se te ruash porosine.";
    default:
      return null;
  }
}

export default async function NewOrderPage({
  searchParams,
}: NewOrderPageProps) {
  await requireRole(["SUPER_ADMIN", "SELLER"]);

  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const errorMessage = getErrorMessage(resolvedSearchParams?.error);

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

  return (
    <main className="px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <section className="rounded-[30px] border border-slate-200 bg-white px-5 py-6 shadow-[0_18px_45px_rgba(15,23,42,0.06)] sm:px-6 lg:px-8">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
              Krijo Porosi te Re
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              Zgjidh produktet dhe ploteso te dhenat e klientit.
            </p>
          </div>
        </section>

        {errorMessage ? (
          <FlashMessage
            type="error"
            text={errorMessage}
            className="rounded-2xl px-4 py-3 text-sm shadow-sm"
          />
        ) : null}

        <OrderForm
          action={createOrder}
          submissionId={randomUUID()}
          warehouses={warehouses.map((warehouse) => ({
            id: warehouse.id,
            name: warehouse.name,
          }))}
          defaultWarehouseId={defaultWarehouse?.id ?? warehouses[0]?.id ?? null}
          products={products.map((product) => ({
            id: product.id,
            name: product.name,
            brand: product.brand,
            imagePath:
              product.variants.find((variant) => variant.imagePath)?.imagePath ??
              null,
            warehouseIds: [
              ...new Set(
                product.variants.flatMap((variant) =>
                  variant.stockLevels.map((level) => level.warehouseId),
                ),
              ),
            ],
          }))}
        />
      </div>
    </main>
  );
}
