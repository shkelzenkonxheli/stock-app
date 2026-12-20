import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { getCurrentUser, hasRole } from "@/lib/auth";
import {
  ProductImageUploadError,
  saveProductImage,
} from "@/lib/product-images";
import { prisma } from "@/lib/prisma";
import {
  buildBarcodeFromVariantId,
  buildVariantSku,
  ensureUniqueSku,
} from "@/lib/variant-codes";
import { getDefaultWarehouse } from "@/lib/warehouses";
import { resolveWarehouseStock } from "@/lib/stock-levels";

type QuickCreatePayload = {
  productId?: number;
  warehouseId?: number | null;
  color?: string;
  size?: string;
  stock?: number;
  price?: number;
  reuseExisting?: boolean;
};

export async function POST(request: Request) {
  const currentUser = await getCurrentUser();

  if (!currentUser || !hasRole(currentUser, ["SUPER_ADMIN", "WAREHOUSE"])) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let payload: QuickCreatePayload;
  let imageFile: File | null = null;

  try {
    const contentType = request.headers.get("content-type") ?? "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      payload = {
        productId: Number(formData.get("productId")),
        warehouseId: Number(formData.get("warehouseId")),
        color: formData.get("color")?.toString(),
        size: formData.get("size")?.toString(),
        stock: Number(formData.get("stock")),
        price:
          formData.get("price") !== null && formData.get("price") !== ""
            ? Number(formData.get("price"))
            : undefined,
      };
      const candidate = formData.get("image");
      imageFile = candidate instanceof File && candidate.size > 0 ? candidate : null;
    } else {
      payload = (await request.json()) as QuickCreatePayload;
    }
  } catch {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const productId = Number(payload.productId);
  const requestedWarehouseId = Number(payload.warehouseId);
  const color = String(payload.color ?? "").trim();
  const size = String(payload.size ?? "").trim();
  const stock = Number(payload.stock);
  const price = Number(payload.price);

  if (
    !Number.isInteger(productId) ||
    productId <= 0 ||
    !color ||
    !size ||
    !Number.isInteger(stock) ||
    stock < 0
  ) {
    return NextResponse.json({ error: "Te dhenat nuk jane valide." }, { status: 400 });
  }

  const product = await prisma.product.findUnique({
    where: { id: productId },
    include: {
      variants: {
        select: {
          id: true,
          size: true,
          color: true,
          imagePath: true,
          price: true,
          sku: true,
          barcode: true,
        },
      },
    },
  });

  if (!product) {
    return NextResponse.json({ error: "Produkti nuk u gjet." }, { status: 404 });
  }

  const duplicateVariant = product.variants.find(
    (variant) =>
      variant.size.trim().toLowerCase() === size.toLowerCase() &&
      variant.color.trim().toLowerCase() === color.toLowerCase(),
  );

  const defaultWarehouse = await getDefaultWarehouse();
  const warehouseId =
    Number.isInteger(requestedWarehouseId) && requestedWarehouseId > 0
      ? requestedWarehouseId
      : defaultWarehouse?.id;
  const warehouse = warehouseId
    ? await prisma.warehouse.findFirst({ where: { id: warehouseId, active: true } })
    : null;

  if (!warehouse || !warehouseId) {
    return NextResponse.json({ error: "Depoja nuk u gjet." }, { status: 400 });
  }

  if (duplicateVariant && payload.reuseExisting === true) {
    if (stock <= 0) {
      return NextResponse.json({ error: "Jep nje sasi me te madhe se zero." }, { status: 400 });
    }

    try {
      const restored = await prisma.$transaction(async (tx) => {
        const variant = await tx.variant.findUniqueOrThrow({
          where: { id: duplicateVariant.id },
          include: { stockLevels: true },
        });
        const currentStock = resolveWarehouseStock(
          variant.stockLevels, variant.stock, warehouseId, defaultWarehouse?.id,
        );
        if (currentStock > 0) return null;

        // Preserve legacy stock in its default location before introducing another location.
        if (variant.stockLevels.length === 0 && variant.stock > 0) {
          if (!defaultWarehouse) throw new Error("Default warehouse missing");
          await tx.stockLevel.create({
            data: { variantId: variant.id, warehouseId: defaultWarehouse.id, quantity: variant.stock },
          });
        }
        await tx.stockLevel.upsert({
          where: { variantId_warehouseId: { variantId: variant.id, warehouseId } },
          create: { variantId: variant.id, warehouseId, quantity: stock },
          update: { quantity: stock },
        });
        const totals = await tx.stockLevel.aggregate({
          where: { variantId: variant.id }, _sum: { quantity: true },
        });
        const updated = await tx.variant.update({
          where: { id: variant.id },
          data: { active: true, stock: totals._sum.quantity ?? 0 },
        });
        await tx.stockMovement.create({
          data: { variantId: variant.id, warehouseId, quantity: stock, reason: "INCOMING_STOCK" },
        });
        return updated;
      }, { isolationLevel: "Serializable" });

      if (!restored) {
        return NextResponse.json({ error: `Numri ${size} ka stok ne kete depo. Perdor Shto sasi.` }, { status: 409 });
      }
      revalidatePath("/");
      revalidatePath("/products");
      revalidatePath(`/products/${productId}`);
      return NextResponse.json({
        ok: true,
        variant: {
          id: restored.id, size: restored.size, color: restored.color,
          stock: requestedWarehouseId > 0 ? stock : restored.stock,
          price: Number(restored.price), imagePath: restored.imagePath,
        },
      });
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "P2034") {
        return NextResponse.json({ error: "Stoku ndryshoi nderkohe. Provo perseri." }, { status: 409 });
      }
      throw error;
    }
  }

  if (duplicateVariant) {
    return NextResponse.json(
      { error: `Varianti Nr ${size} / ${color} ekziston tashme.` },
      { status: 409 },
    );
  }

  const usedBarcodes = new Set(
    product.variants
      .map((variant) => variant.barcode)
      .filter((barcode): barcode is string => Boolean(barcode)),
  );

  const inheritedImage =
    product.variants.find(
      (variant) => variant.color.trim().toLowerCase() === color.toLowerCase() && variant.imagePath,
    )?.imagePath ?? null;
  const inheritedPrice =
    product.variants.find(
      (variant) => variant.color.trim().toLowerCase() === color.toLowerCase(),
    )?.price ?? null;
  const effectivePrice =
    inheritedPrice ?? (!Number.isNaN(price) && price >= 0 ? price : null);

  if (effectivePrice === null) {
    return NextResponse.json(
      { error: "Jep cmimin per ngjyre te re ose perdor nje ngjyre ekzistuese." },
      { status: 400 },
    );
  }

  let uploadedImagePath = inheritedImage;

  if (imageFile) {
    try {
      uploadedImagePath = await saveProductImage(productId, imageFile);
    } catch (error) {
      const message =
        error instanceof ProductImageUploadError
          ? error.message
          : "Ngarkimi i fotos deshtoi.";
      return NextResponse.json({ error: message }, { status: 400 });
    }
  }

  const baseSku = buildVariantSku({
    brand: product.brand,
    productName: product.name,
    size,
    color,
  });
  const matchingSkus = await prisma.variant.findMany({
    where: { OR: [{ sku: baseSku }, { sku: { startsWith: `${baseSku}-` } }] },
    select: { sku: true },
  });
  const usedSkus = new Set(matchingSkus.flatMap(({ sku }) => sku ? [sku] : []));

  const createdVariant = await prisma.variant.create({
    data: {
      productId,
      size,
      color,
      stock,
      price: effectivePrice,
      imagePath: uploadedImagePath,
      sku: ensureUniqueSku(baseSku, usedSkus),
    },
  });

  let barcode = buildBarcodeFromVariantId(createdVariant.id);
  if (usedBarcodes.has(barcode)) {
    barcode = `${barcode}${createdVariant.id}`;
  }

  await prisma.variant.update({
    where: { id: createdVariant.id },
    data: {
      barcode,
    },
  });

  if (stock > 0) {
    await prisma.$transaction([
      prisma.stockLevel.create({
        data: {
          variantId: createdVariant.id,
          warehouseId,
          quantity: stock,
        },
      }),
      prisma.stockMovement.create({
        data: {
          variantId: createdVariant.id,
          warehouseId,
          quantity: stock,
          reason: "INCOMING_STOCK",
        },
      }),
    ]);
  }

  revalidatePath("/products");
  revalidatePath(`/products/${productId}`);

  return NextResponse.json({
    ok: true,
    variant: {
      id: createdVariant.id,
      size,
      color,
      stock,
      price: effectivePrice,
      imagePath: uploadedImagePath,
    },
  });
}
