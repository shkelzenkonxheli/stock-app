import { randomUUID } from "node:crypto";
import { addWarehouseStock, claimStockSubmission, lockStockVariants, readStockSubmissionId, rejectStockSubmission } from "@/lib/stock-write";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { FlashMessage } from "@/app/components/flash-message";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getActiveWarehouses, getDefaultWarehouse } from "@/lib/warehouses";
import { IncomingStockForm } from "./incoming-stock-form";

export const metadata = {
  title: "Hyrje Stoku",
};

type IncomingStockPageProps = {
  searchParams?: Promise<{
    error?: string;
    success?: string;
  }>;
};

async function createIncomingStock(formData: FormData) {
  "use server";

  await requireRole(["SUPER_ADMIN", "WAREHOUSE"]);

  const productId = Number(formData.get("productId"));
  const warehouseId = Number(formData.get("warehouseId"));
  const reason =
    formData.get("reason")?.toString() === "CUSTOMER_RETURN"
      ? "CUSTOMER_RETURN"
      : "INCOMING_STOCK";
  const adjustmentsRaw = formData.get("adjustments")?.toString();

  if (!productId || !warehouseId || !adjustmentsRaw) {
    redirect("/stock/incoming?error=validation");
  }

  let parsedAdjustments: unknown;

  try {
    parsedAdjustments = JSON.parse(adjustmentsRaw);
  } catch {
    redirect("/stock/incoming?error=validation");
  }

  if (!Array.isArray(parsedAdjustments) || parsedAdjustments.length === 0) {
    redirect("/stock/incoming?error=validation");
  }

  const adjustments = parsedAdjustments
    .map((item) => {
      if (!item || typeof item !== "object") {
        return null;
      }

      const candidate = item as { variantId?: unknown; quantity?: unknown };
      const variantId = Number(candidate.variantId);
      const quantity = Number(candidate.quantity);

      if (!Number.isInteger(variantId) || variantId <= 0 || !Number.isInteger(quantity) || quantity <= 0) {
        return null;
      }

      return {
        variantId,
        quantity,
      };
    })
    .filter(
      (item): item is { variantId: number; quantity: number } => item !== null,
    );

  if (adjustments.length !== parsedAdjustments.length) {
    redirect("/stock/incoming?error=validation");
  }

  const submissionId = readStockSubmissionId(formData);
  if (!submissionId) redirect("/stock/incoming?error=validation");

  const result = await prisma.$transaction(async (tx) => {
    if (!(await claimStockSubmission(tx, submissionId))) return { duplicate: true as const };
    await lockStockVariants(tx, adjustments.map(({ variantId }) => variantId));
    const warehouse = await tx.warehouse.findUnique({
      where: { id: warehouseId },
      select: { id: true, active: true },
    });

    if (!warehouse?.active) {
      return rejectStockSubmission(tx, submissionId, { ok: false as const });
    }

    const defaultWarehouse = await tx.warehouse.findFirst({ where: { isDefault: true, active: true }, select: { id: true } });
    const variants = await tx.variant.findMany({
      where: {
        productId,
        active: true,
        id: {
          in: adjustments.map((item) => item.variantId),
        },
      },
      select: { id: true, stock: true, stockLevels: { select: { id: true }, take: 1 } },
    });

    if (variants.length !== adjustments.length) {
      return rejectStockSubmission(tx, submissionId, { ok: false as const });
    }

    const variantsById = new Map(variants.map((variant) => [variant.id, variant]));
    for (const { variantId, quantity } of adjustments) {
      await addWarehouseStock(tx, variantsById.get(variantId)!, warehouseId, defaultWarehouse?.id, quantity);
    }

    await tx.stockMovement.createMany({
      data: adjustments.map((adjustment) => ({
        variantId: adjustment.variantId,
        warehouseId,
        quantity: adjustment.quantity,
        reason,
      })),
    });

    return { ok: true as const };
  });

  if ("duplicate" in result) redirect("/stock/incoming?success=1");
  if (!result.ok) {
    redirect("/stock/incoming?error=variant");
  }

  revalidatePath("/");
  revalidatePath("/products");
  revalidatePath(`/products/${productId}`);
  revalidatePath("/orders/new");
  revalidatePath("/orders/quick");
  revalidatePath("/stock/incoming");

  redirect("/stock/incoming?success=1");
}

function getMessage(error?: string, success?: string) {
  if (error === "validation") {
    return {
      type: "error" as const,
      text: "Zgjedh produktin dhe vendos sasi per te pakten nje variant.",
    };
  }

  if (error === "variant") {
    return {
      type: "error" as const,
      text: "Nje nga variantet nuk u gjet me. Rifresko faqen dhe provo perseri.",
    };
  }

  if (success === "1") {
    return {
      type: "success" as const,
      text: "Hyrja e stokut u ruajt me sukses.",
    };
  }

  return null;
}

const reasonLabels: Record<"INCOMING_STOCK" | "CUSTOMER_RETURN", string> = {
  INCOMING_STOCK: "Hyrje stoku",
  CUSTOMER_RETURN: "Kthim klienti",
};

const reasonStyles: Record<"INCOMING_STOCK" | "CUSTOMER_RETURN", string> = {
  INCOMING_STOCK: "border-emerald-200 bg-emerald-50 text-emerald-700",
  CUSTOMER_RETURN: "border-sky-200 bg-sky-50 text-sky-700",
};

export default async function IncomingStockPage({
  searchParams,
}: IncomingStockPageProps) {
  await requireRole(["SUPER_ADMIN", "WAREHOUSE"]);

  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const message = getMessage(
    resolvedSearchParams?.error,
    resolvedSearchParams?.success,
  );

  const defaultWarehouse = await getDefaultWarehouse();
  const [products, recentMovements, warehouses] = await Promise.all([
    prisma.product.findMany({
      where: {
        variants: {
          some: { active: true },
        },
      },
      select: {
        id: true,
        brand: true,
        name: true,
        variants: {
          where: {
            active: true,
          },
          select: {
            imagePath: true,
          },
          take: 1,
        },
      },
      orderBy: [{ name: "asc" }, { brand: "asc" }],
    }),
    prisma.stockMovement.findMany({
      orderBy: {
        createdAt: "desc",
      },
      take: 20,
      select: {
        id: true,
        warehouseId: true,
        quantity: true,
        reason: true,
        createdAt: true,
        warehouse: {
          select: {
            name: true,
          },
        },
        variant: {
          select: {
            size: true,
            color: true,
            product: {
              select: {
                name: true,
                brand: true,
              },
            },
          },
        },
      },
    }),
    getActiveWarehouses(),
  ]);

  const dateTimeFormatter = new Intl.DateTimeFormat("sq-AL", {
    timeZone: "Europe/Belgrade",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  return (
    <main className="px-4 py-6 sm:px-6 lg:px-8">
      <section className="mx-auto w-full max-w-7xl">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">
              Incoming Stock
            </p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">
              Hyrje stoku
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Zgjedh produktin dhe shto stok per disa variante njeheresh.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center justify-center rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-50"
            >
              Home
            </Link>
            <Link
              href="/products"
              className="inline-flex items-center justify-center rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-50"
            >
              Shiko produktet
            </Link>
          </div>
        </div>

        {message ? (
          <FlashMessage
            type={message.type}
            text={message.text}
            className="mt-6 rounded-2xl px-4 py-3 text-sm shadow-sm"
          />
        ) : null}

        <IncomingStockForm
          action={createIncomingStock}
          submissionId={randomUUID()}
          products={products.map((product) => ({
            id: product.id,
            name: product.name,
            brand: product.brand,
            imagePath: product.variants[0]?.imagePath ?? null,
          }))}
          warehouses={warehouses.map((warehouse) => ({
            id: warehouse.id,
            name: warehouse.name,
          }))}
        />

        <section className="mt-10">
          <details className="group">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
              <div>
                <h2 className="text-3xl font-semibold tracking-tight text-slate-950">
                  Historia e hyrjeve
                </h2>
              </div>
              <div className="flex items-center gap-3">
                <span className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-slate-700 shadow-sm">
                  {recentMovements.length} levizje
                </span>
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-sm transition group-open:rotate-180">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    className="h-4 w-4"
                    aria-hidden="true"
                  >
                    <path
                      d="m6 9 6 6 6-6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
              </div>
            </summary>

            {recentMovements.length === 0 ? (
              <div className="mt-5 rounded-[28px] border border-dashed border-slate-300 bg-white px-5 py-10 text-center shadow-[0_18px_45px_rgba(15,23,42,0.06)]">
                <p className="text-base font-medium text-slate-900">
                  Nuk ka ende histori te hyrjeve
                </p>
              </div>
            ) : (
              <div className="mt-5 overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-[0_18px_45px_rgba(15,23,42,0.06)]">
                <div className="overflow-x-auto">
                  <table className="min-w-full text-sm">
                    <thead className="border-b border-slate-100 bg-slate-50 text-left">
                      <tr className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
                        <th className="px-4 py-3.5">Produkti</th>
                        <th className="px-4 py-3.5">Varianti</th>
                       <th className="px-4 py-3.5">Arsyeja</th>
                        <th className="px-4 py-3.5">Depoja</th>
                        <th className="px-4 py-3.5 text-right">Sasia</th>
                        <th className="px-4 py-3.5 text-right">Koha</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {recentMovements.map((movement) => (
                        <tr key={movement.id}>
                          <td className="px-4 py-4">
                            <div>
                              <p className="font-medium text-slate-900">
                                {movement.variant.product.name}
                              </p>
                              <p className="text-xs text-slate-500">
                                {movement.variant.product.brand}
                              </p>
                            </div>
                          </td>
                          <td className="px-4 py-4 text-slate-700">
                            Nr {movement.variant.size} /{" "}
                            {movement.variant.color}
                          </td>
                          <td className="px-4 py-4">
                            <span
                              className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${reasonStyles[movement.reason]}`}
                            >
                              {reasonLabels[movement.reason]}
                            </span>
                          </td>
                          <td className="px-4 py-4 text-slate-700">
                            {movement.warehouse?.name || defaultWarehouse?.name || "-"}
                          </td>
                          <td className="px-4 py-4 text-right">
                            <span className="font-semibold text-emerald-600">
                              {" "}
                              +{movement.quantity}
                            </span>
                          </td>
                          <td className="px-4 py-4 text-right text-slate-600">
                            {dateTimeFormatter.format(movement.createdAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </details>
        </section>
      </section>
    </main>
  );
}
