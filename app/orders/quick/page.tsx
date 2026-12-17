import { randomUUID } from "node:crypto";
import { claimStockSubmission, lockStockVariants, readStockSubmissionId, rejectStockSubmission } from "@/lib/stock-write";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { FlashMessage } from "@/app/components/flash-message";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getActiveWarehouses, getDefaultWarehouse } from "@/lib/warehouses";
import { QuickOrdersForm } from "./quick-orders-form";

export const metadata = {
  title: "Porosi te Shpejta",
};

type QuickOrdersPageProps = {
  searchParams?: Promise<{
    error?: string;
  }>;
};

async function createQuickOrders(_previous: string | null, formData: FormData): Promise<string | null> {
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
  revalidatePath("/orders/quick");

  redirect("/orders");
}

function getErrorMessage(error?: string) {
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

export default async function QuickOrdersPage({
  searchParams,
}: QuickOrdersPageProps) {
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
    <main className="min-h-screen bg-[radial-gradient(circle_at_top_left,#ecfccb_0%,transparent_20%),radial-gradient(circle_at_top_right,#dbeafe_0%,transparent_24%),linear-gradient(180deg,#f8fafc_0%,#eef2f7_100%)] px-4 py-6 sm:px-6 lg:px-8">
      <section className="mx-auto w-full max-w-7xl rounded-[32px] border border-slate-200/80 bg-white/95 px-6 py-6 shadow-[0_18px_50px_rgba(15,23,42,0.08)] sm:px-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">
              Quick Orders
            </p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">
              Porosi te shpejta
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/orders"
              className="inline-flex items-center justify-center rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-50"
            >
              Shiko porosite
            </Link>
            <Link
              href="/orders/new"
              className="inline-flex items-center justify-center rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-50"
            >
              Porosi normale
            </Link>
          </div>
        </div>

        {errorMessage ? (
          <FlashMessage
            type="error"
            text={errorMessage}
            className="mt-6 rounded-2xl px-4 py-3 text-sm shadow-sm"
          />
        ) : null}

        <QuickOrdersForm
          action={createQuickOrders}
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
      </section>
    </main>
  );
}
