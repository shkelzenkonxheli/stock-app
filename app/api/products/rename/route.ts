import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user || !hasRole(user, ["SUPER_ADMIN"])) {
    return NextResponse.json({ error: "Nuk ke leje për ta edituar modelin." }, { status: 401 });
  }

  const data = await request.json().catch(() => null);
  const id = data?.productId;
  const name = typeof data?.name === "string" ? data.name.trim() : "";
  if (!Number.isSafeInteger(id) || id <= 0 || id > 2147483647 || !name || name.length > 180) {
    return NextResponse.json({ error: "Shkruaj një emër të vlefshëm për modelin." }, { status: 400 });
  }

  const result = await prisma.$transaction(async (tx) => {
    const product = await tx.product.findUnique({ where: { id }, select: { name: true, brand: true } });
    if (!product) return "missing";
    if (product.name === name) return "saved";
    if (product.name !== data.previousName) return "stale";

    const duplicate = await tx.product.findFirst({
      where: {
        id: { not: id },
        brand: { equals: product.brand, mode: "insensitive" },
        name: { equals: name, mode: "insensitive" },
      },
      select: { id: true },
    });
    if (duplicate) return "duplicate";

    const updated = await tx.product.updateMany({ where: { id, ...product }, data: { name } });
    return updated.count === 1 ? "saved" : "stale";
  });
  if (result === "missing") return NextResponse.json({ error: "Modeli nuk u gjet." }, { status: 404 });
  if (result === "stale") return NextResponse.json({ error: "Emri ka ndryshuar. Rifresko produktin." }, { status: 409 });
  if (result === "duplicate") return NextResponse.json({ error: "Ky emër ekziston tashmë për këtë markë." }, { status: 409 });

  revalidatePath("/");
  revalidatePath("/products");
  revalidatePath(`/products/${id}`);
  revalidatePath("/online-store");
  return NextResponse.json({ name });
}
