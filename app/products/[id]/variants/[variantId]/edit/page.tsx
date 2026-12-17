import Link from "next/link";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { FlashMessage } from "@/app/components/flash-message";
import { requireRole } from "@/lib/auth";
import {
  ProductImageUploadError,
  saveProductImage,
} from "@/lib/product-images";
import { prisma } from "@/lib/prisma";
import {
  buildBarcodeFromVariantId,
  buildVariantSku,
  ensureUniqueSku,
  normalizeVariantCode,
} from "@/lib/variant-codes";
import { VariantImageUploadForm } from "./variant-image-upload-form";

export const metadata = {
  title: "Edito Variantin",
};

type EditVariantPageProps = {
  params: Promise<{
    id: string;
    variantId: string;
  }>;
  searchParams?: Promise<{
    error?: string;
    imageError?: string;
  }>;
};

async function uploadVariantImage(formData: FormData) {
  "use server";

  await requireRole(["SUPER_ADMIN"]);

  const productId = Number(formData.get("productId"));
  const variantId = Number(formData.get("variantId"));
  const file = formData.get("image");

  if (!productId || !variantId || !(file instanceof File)) {
    return;
  }

  let imagePath: string | null;

  try {
    imagePath = await saveProductImage(productId, file);
  } catch (error) {
    const message =
      error instanceof ProductImageUploadError
        ? error.message
        : "Ngarkimi i fotos deshtoi.";
    redirect(
      `/products/${productId}/variants/${variantId}/edit?imageError=${encodeURIComponent(message)}`,
    );
  }

  if (!imagePath) {
    redirect(
      `/products/${productId}/variants/${variantId}/edit?imageError=${encodeURIComponent("Zgjedh nje foto para upload-it.")}`,
    );
  }

  const variant = await prisma.variant.findUnique({
    where: { id: variantId },
    select: {
      id: true,
      productId: true,
      color: true,
    },
  });

  if (!variant || variant.productId !== productId) {
    return;
  }

  await prisma.variant.updateMany({
    where: {
      productId,
      color: variant.color,
    },
    data: {
      imagePath,
    },
  });

  revalidatePath("/products");
  revalidatePath(`/products/${productId}`);
  revalidatePath(`/products/${productId}/variants/${variantId}/edit`);

  redirect(`/products/${productId}/variants/${variantId}/edit`);
}

async function updateVariant(formData: FormData) {
  "use server";

  await requireRole(["SUPER_ADMIN"]);

  const productId = Number(formData.get("productId"));
  const variantId = Number(formData.get("variantId"));
  const size = formData.get("size")?.toString().trim();
  const color = formData.get("color")?.toString().trim();
  const skuInput = normalizeVariantCode(formData.get("sku")?.toString());
  const barcode = normalizeVariantCode(formData.get("barcode")?.toString());
  const version = formData.get("version")?.toString();
  const price = formData.get("price")?.toString().trim();

  if (
    !productId ||
    !variantId ||
    !size ||
    !color ||
    !version ||
    !price
  ) {
    return;
  }

  const variant = await prisma.variant.findUnique({
    where: { id: variantId },
    include: {
      product: true,
    },
  });

  if (!variant || variant.productId !== productId) {
    return;
  }

  const otherVariants = await prisma.variant.findMany({
    where: {
      productId,
      NOT: {
        id: variantId,
      },
    },
    select: {
      size: true,
      color: true,
      sku: true,
      barcode: true,
    },
  });

  const duplicateVariant = otherVariants.find(
    (item) =>
      item.size.trim() === size &&
      item.color.trim().toLowerCase() === color.toLowerCase(),
  );

  if (duplicateVariant) {
    redirect(
      `/products/${productId}/variants/${variantId}/edit?error=${encodeURIComponent(
        `Varianti Nr ${size} / ${color} ekziston tashme per kete produkt.`,
      )}`,
    );
  }

  const usedSkus = new Set(
    otherVariants
      .map((item) => item.sku)
      .filter((sku): sku is string => Boolean(sku)),
  );
  const baseSku =
    skuInput ??
    buildVariantSku({
      brand: variant.product.brand,
      productName: variant.product.name,
      size,
      color,
    });
  if (skuInput && usedSkus.has(skuInput)) {
    redirect("/products/" + productId + "/variants/" + variantId + "/edit?error=" + encodeURIComponent("Ky SKU ekziston te nje variant tjeter."));
  }
  const sku = ensureUniqueSku(baseSku, usedSkus);
  const usedBarcodes = new Set(
    otherVariants
      .map((item) => item.barcode)
      .filter((barcode): barcode is string => Boolean(barcode)),
  );
  const nextBarcode = barcode ?? buildBarcodeFromVariantId(variant.id);

  if (usedBarcodes.has(nextBarcode)) {
    redirect(
      `/products/${productId}/variants/${variantId}/edit?error=${encodeURIComponent(
        "Ky barcode ekziston tashme te nje variant tjeter.",
      )}`,
    );
  }

  if (variant.updatedAt.toISOString() !== version) {
    redirect( `/products/${productId}/variants/${variantId}/edit?error=${encodeURIComponent("Varianti ka ndryshuar. Kontrollo te dhenat e fundit.")}`);
  }

  const updated = await prisma.variant.updateMany({
    where: { id: variantId, updatedAt: variant.updatedAt },
    data: {
      size,
      color,
      sku,
      barcode: nextBarcode,
      price,
    },
  }).catch((error: unknown) => {
    if (typeof error !== "object" || error === null || !("code" in error) || error.code !== "P2002") throw error;
    const target = "meta" in error ? JSON.stringify(error.meta) : "";
    const field = /barcode/i.test(target) ? "Barcode" : /sku/i.test(target) ? "SKU" : "SKU ose barcode";
    redirect("/products/" + productId + "/variants/" + variantId + "/edit?error=" + encodeURIComponent(field + " ekziston te nje variant tjeter."));
  });

  if (!updated.count) {
    redirect( `/products/${productId}/variants/${variantId}/edit?error=${encodeURIComponent("Varianti ka ndryshuar. Kontrollo te dhenat e fundit.")}`);
  }

  revalidatePath("/");
  revalidatePath("/products");
  revalidatePath(`/products/${productId}`);
  revalidatePath("/orders/new");

  redirect(`/products/${productId}`);
}

export default async function EditVariantPage({
  params,
  searchParams,
}: EditVariantPageProps) {
  await requireRole(["SUPER_ADMIN"]);

  const { id, variantId } = await params;
  const productId = Number(id);
  const parsedVariantId = Number(variantId);

  if (Number.isNaN(productId) || Number.isNaN(parsedVariantId)) {
    notFound();
  }

  const variant = await prisma.variant.findUnique({
    where: { id: parsedVariantId },
    include: {
      product: true,
    },
  });

  if (!variant || variant.productId !== productId) {
    notFound();
  }

  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const errorMessage = resolvedSearchParams?.error?.trim() || null;
  const errorField = errorMessage && !/sku ose barcode/i.test(errorMessage)
    ? /barcode/i.test(errorMessage) ? "barcode" : /sku/i.test(errorMessage) ? "sku" : null
    : null;

  return (
    <main className="min-h-screen bg-[linear-gradient(180deg,#f8fafc_0%,#eef2f7_100%)] px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-3xl rounded-[32px] border border-slate-200/80 bg-white px-6 py-6 shadow-[0_18px_50px_rgba(15,23,42,0.08)] sm:px-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-slate-500">
              Variant Edit
            </p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">
              Edito variantin
            </h1>
            <p className="mt-2 text-sm leading-6 text-slate-600 sm:text-base">
              {variant.product.name} - {variant.product.brand}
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
              href={`/products/${productId}`}
              className="inline-flex items-center justify-center rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-50"
            >
              Kthehu
            </Link>
          </div>
        </div>

        <VariantImageUploadForm
          action={uploadVariantImage}
          productId={productId}
          variantId={variant.id}
          imagePath={variant.imagePath}
          productName={variant.product.name}
          color={variant.color}
          errorMessage={resolvedSearchParams?.imageError}
        />

        <section className="mt-5 rounded-[28px] border border-slate-200 bg-slate-50/70 p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                Printo etiketa
              </p>

              <p className="mt-1 text-sm text-slate-600">
                Hap preview dhe printo etiketa per kete variant. Sasia
                fillestare vendoset sa eshte stoku aktual.
              </p>
            </div>

            <form
              action={`/products/${productId}/variants/${variant.id}/labels`}
              method="get"
              target="_blank"
              className="flex flex-col gap-3 sm:flex-row sm:items-end"
            >
              <div className="space-y-2">
                <label
                  htmlFor="qty"
                  className="block text-sm font-medium text-slate-800"
                >
                  Sa etiketa
                </label>
                <input
                  id="qty"
                  name="qty"
                  type="number"
                  min="1"
                  defaultValue={Math.max(variant.stock, 1)}
                  className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-200 sm:w-32"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center justify-center rounded-2xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 transition hover:border-slate-400 hover:bg-slate-100"
              >
                Hap
              </button>
            </form>
          </div>
        </section>

        <form action={updateVariant} className="mt-5 space-y-5">
          {errorMessage && !errorField && <FlashMessage type="error" text={errorMessage} className="rounded-2xl px-4 py-3 text-sm" />}
          <input type="hidden" name="version" value={variant.updatedAt.toISOString()} />
          <input type="hidden" name="productId" value={productId} />
          <input type="hidden" name="variantId" value={variant.id} />

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div className="space-y-2">
              <label
                htmlFor="size"
                className="block text-sm font-medium text-slate-800"
              >
                Numri
              </label>
              <input
                id="size"
                name="size"
                type="text"
                defaultValue={variant.size}
                className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-200"
              />
            </div>

            <div className="space-y-2">
              <label
                htmlFor="color"
                className="block text-sm font-medium text-slate-800"
              >
                Ngjyra
              </label>
              <input
                id="color"
                name="color"
                type="text"
                defaultValue={variant.color}
                className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-200"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <p className="text-sm text-slate-600">Per te korrigjuar stokun, zgjidh depon te Produktet dhe perdor Quick Stock.</p>

            <div className="space-y-2">
              <label
                htmlFor="price"
                className="block text-sm font-medium text-slate-800"
              >
                Cmimi
              </label>
              <input
                id="price"
                name="price"
                type="number"
                min="0"
                step="0.01"
                defaultValue={Number(variant.price).toFixed(2)}
                className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-200"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div className="space-y-2">
              <label
                htmlFor="sku"
                className="block text-sm font-medium text-slate-800"
              >
                SKU
              </label>
              <input
                id="sku" aria-invalid={errorField === "sku"} aria-describedby={errorField === "sku" ? "sku-error" : undefined}
                name="sku"
                type="text"
                defaultValue={variant.sku ?? ""}
                placeholder="Leje bosh per gjenerim automatik"
                className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-200"
              />
              {errorField === "sku" && <p id="sku-error" role="alert" className="text-sm text-rose-700">{errorMessage}</p>}
            </div>

            <div className="space-y-2">
              <label
                htmlFor="barcode"
                className="block text-sm font-medium text-slate-800"
              >
                Barcode
              </label>
              <input
                id="barcode" aria-invalid={errorField === "barcode"} aria-describedby={errorField === "barcode" ? "barcode-error" : undefined}
                name="barcode"
                type="text"
                defaultValue={variant.barcode ?? ""}
                placeholder="Opsionale"
                className="w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-200"
              />
              {errorField === "barcode" && <p id="barcode-error" role="alert" className="text-sm text-rose-700">{errorMessage}</p>}
            </div>
          </div>

          <div className="flex flex-col gap-3 pt-3 sm:flex-row">
            <button
              type="submit"
              className="inline-flex items-center justify-center rounded-2xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white shadow-[0_10px_25px_rgba(15,23,42,0.18)] transition hover:bg-slate-800"
            >
              Ruaj ndryshimet
            </button>
            <Link
              href={`/products/${productId}`}
              className="inline-flex items-center justify-center rounded-2xl border border-slate-300 bg-white px-5 py-3 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-50"
            >
              Anulo
            </Link>
          </div>
        </form>
      </div>
    </main>
  );
}
