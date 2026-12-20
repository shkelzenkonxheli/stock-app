"use client";

import Link from "next/link";
import { useActionState, useEffect, useMemo, useState } from "react";
import { ProductModelPicker } from "@/app/components/product-model-picker";
import { VariantColorPicker } from "@/app/components/variant-color-picker";
import { refreshOrderStock } from "../refresh-stock";
import { UploadedImage } from "@/app/components/uploaded-image";

type ProductOption = {
  id: number;
  name: string;
  brand: string;
  imagePath: string | null;
  warehouseIds: number[];
};

type WarehouseOption = {
  id: number;
  name: string;
};

type OrderVariant = {
  id: number;
  productId: number;
  productLabel: string;
  size: string;
  color: string;
  imagePath: string | null;
  stock: number;
  price: number;
};

export type QuickOrdersFormProps = {
  submissionId: string;
  action: (previous: string | null, formData: FormData) => Promise<string | null>;
  products: ProductOption[];
  warehouses: WarehouseOption[];
  defaultWarehouseId: number | null;
  onCancel?: () => void;
  onSaved?: () => void;
  onPendingChange?: (pending: boolean) => void;
};

type OrderSource = "INSTAGRAM" | "STORE" | "WHOLESALE";

type QuickOrderRow = {
  id: string;
  productId: string;
  variantId: string;
  quantity: string;
};

const sourceOptions: Array<{ value: OrderSource; label: string }> = [
  { value: "INSTAGRAM", label: "Instagram" },
  { value: "STORE", label: "Shitore" },
  { value: "WHOLESALE", label: "Shumice" },
];

function createRow(productId: number, variantId: number): QuickOrderRow {
  return {
    id: crypto.randomUUID(),
    productId: String(productId),
    variantId: String(variantId),
    quantity: "1",
  };
}

export function QuickOrdersForm({
  action,
  submissionId,
  products,
  warehouses,
  defaultWarehouseId,
  onCancel,
  onSaved,
  onPendingChange,
}: QuickOrdersFormProps) {
  const [refreshMessage, setRefreshMessage] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [result, submitOrders, pending] = useActionState(action, null);
  const saveError = result === "saved" ? null : result;
  useEffect(() => { onPendingChange?.(pending); }, [onPendingChange, pending]);
  useEffect(() => { if (result === "saved") onSaved?.(); }, [onSaved, result]);
  const [source, setSource] = useState<OrderSource>("INSTAGRAM");
  const [warehouseId, setWarehouseId] = useState(
    defaultWarehouseId ? String(defaultWarehouseId) : "",
  );
  const [rows, setRows] = useState<QuickOrderRow[]>([]);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [variantsByProduct, setVariantsByProduct] = useState<
    Record<string, OrderVariant[]>
  >({});
  const [loadingProducts, setLoadingProducts] = useState<Record<number, boolean>>(
    {},
  );
  const [selectedBrand, setSelectedBrand] = useState("");
  const [selectedProductId, setSelectedProductId] = useState("");
  const [selectedVariantId, setSelectedVariantId] = useState("");
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [colorPickerOpen, setColorPickerOpen] = useState(false);
  const [pendingColorPickerOpen, setPendingColorPickerOpen] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{
    src: string;
    alt: string;
  } | null>(null);
  const selectedWarehouseId = Number(warehouseId) || 0;

  async function refreshStock() {
    if (!selectedWarehouseId || refreshing) return;
    setRefreshing(true);
    try {
      const next = await refreshOrderStock(selectedWarehouseId, rows.map(({ productId }) => Number(productId)), variantsByProduct);
      setVariantsByProduct((current) => ({ ...current, ...next }));
      setRefreshMessage("Stoku dhe cmimet u rifreskuan. Kontrollo sasite dhe totalin para ruajtjes.");
    } catch {
      setRefreshMessage("Nuk u rifreskua stoku. Provo perseri.");
    } finally {
      setRefreshing(false);
    }
  }

  const handleWarehouseChange = (nextWarehouseId: string) => {
    setWarehouseId(nextWarehouseId);
    setRows([]);
    setRowErrors({});
    setSelectedBrand("");
    setSelectedProductId("");
    setSelectedVariantId("");
    setModelPickerOpen(false);
    setColorPickerOpen(false);
    setPendingColorPickerOpen(false);
  };

  useEffect(() => {
    const productId = Number(selectedProductId);
    const currentWarehouseId = Number(warehouseId);

    if (!productId || !currentWarehouseId) {
      return;
    }

    let isCancelled = false;

    const loadVariants = async () => {
        setLoadingProducts((current) => ({ ...current, [productId]: true }));

      try {
        const response = await fetch(
          `/api/products/${productId}/variants?warehouseId=${currentWarehouseId}`,
          {
            cache: "no-store",
          },
        );

        if (!response.ok) {
          return;
        }

        const data = (await response.json()) as OrderVariant[];

        if (!isCancelled) {
          setVariantsByProduct((current) => ({
            ...current,
            [`${currentWarehouseId}:${productId}`]: data,
          }));
        }
      } finally {
        if (!isCancelled) {
          setLoadingProducts((current) => ({ ...current, [productId]: false }));
        }
      }
    };

    void loadVariants();

    return () => {
      isCancelled = true;
    };
  }, [selectedProductId, colorPickerOpen, warehouseId]);

  useEffect(() => {
    if (Object.keys(rowErrors).length === 0) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setRowErrors({});
    }, 3500);

    return () => window.clearTimeout(timeoutId);
  }, [rowErrors]);

  const brands = useMemo(
    () =>
      [
        ...new Set(
          products
            .filter((product) => product.warehouseIds.includes(selectedWarehouseId))
            .map((product) => product.brand),
        ),
      ].sort((a, b) =>
        a.localeCompare(b),
      ),
    [products, selectedWarehouseId],
  );

  const filteredProducts = useMemo(
    () =>
      selectedBrand
        ? products.filter(
            (product) =>
              product.warehouseIds.includes(selectedWarehouseId) &&
              product.brand === selectedBrand,
          )
        : [],
    [products, selectedBrand, selectedWarehouseId],
  );

  const currentProductId = Number(selectedProductId);
  const currentVariants = currentProductId
    ? variantsByProduct[`${Number(warehouseId)}:${currentProductId}`] ?? []
    : [];
  const hasLoadedCurrentVariants =
    currentProductId > 0 &&
    Object.prototype.hasOwnProperty.call(
      variantsByProduct,
      `${Number(warehouseId)}:${currentProductId}`,
    );
  const currentProductLoading = currentProductId
    ? Boolean(loadingProducts[currentProductId])
    : false;
  const selectedProduct =
    products.find((product) => String(product.id) === selectedProductId) ?? null;

  useEffect(() => {
    if (
      !pendingColorPickerOpen ||
      !selectedProductId ||
      currentProductLoading ||
      !hasLoadedCurrentVariants
    ) {
      return;
    }

    setColorPickerOpen(true);
    setPendingColorPickerOpen(false);
  }, [
    pendingColorPickerOpen,
    selectedProductId,
    currentProductLoading,
    hasLoadedCurrentVariants,
  ]);

  const variantUsage = useMemo(() => {
    const totals = new Map<number, number>();

    for (const row of rows) {
      const variantId = Number(row.variantId);
      const quantity = Number(row.quantity);

      if (!variantId) {
        continue;
      }

      totals.set(
        variantId,
        (totals.get(variantId) ?? 0) + (quantity > 0 ? quantity : 0),
      );
    }

    return totals;
  }, [rows]);

  const variantOptions = currentVariants
    .map((variant) => ({
      ...variant,
      availableStock: variant.stock - (variantUsage.get(variant.id) ?? 0),
    }))
    .filter((variant) => variant.availableStock > 0)
    .sort((a, b) => {
      const colorComparison = a.color.localeCompare(b.color, "sq", {
        sensitivity: "base",
      });

      if (colorComparison !== 0) {
        return colorComparison;
      }

      return a.size.localeCompare(b.size, "sq", {
        numeric: true,
        sensitivity: "base",
      });
    });

  const selectedRows = rows
    .map((row) => {
      const productId = Number(row.productId);
      const variantId = Number(row.variantId);
      const product = products.find((item) => item.id === productId) ?? null;
      const variant =
        variantsByProduct[`${selectedWarehouseId}:${productId}`]
          ?.find((item) => item.id === variantId) ?? null;

      if (!product || !variant) {
        return null;
      }

      return { row, product, variant };
    })
    .filter(
      (
        item,
      ): item is {
        row: QuickOrderRow;
        product: ProductOption;
        variant: OrderVariant;
      } => item !== null,
    );

  const serializedRows = JSON.stringify(
    selectedRows.map(({ row, variant }) => ({
      variantId: variant.id, quantity: Number(row.quantity), color: variant.color, size: variant.size, price: variant.price,
    })),
  );

  const totalQuantity = rows.reduce(
    (sum, row) => sum + (Number(row.quantity) > 0 ? Number(row.quantity) : 0),
    0,
  );

  const addSelectedVariant = (variantIdValue: string) => {
    const productId = Number(selectedProductId);
    const variantId = Number(variantIdValue);

    if (!productId || !variantId) {
      setSelectedVariantId(variantIdValue);
      return;
    }

    setRows((currentRows) => {
      const existingRow = currentRows.find(
        (row) => Number(row.variantId) === variantId,
      );

      if (existingRow) {
        const variant = currentVariants.find((item) => item.id === variantId);
        const currentQuantity = Number(existingRow.quantity) || 0;

        if (!variant || currentQuantity >= variant.stock) {
          setRowErrors((current) => ({
            ...current,
            [existingRow.id]: "Nuk ka stok te mjaftueshem per kete sasi.",
          }));
          return currentRows;
        }

        setRowErrors((current) => {
          if (!current[existingRow.id]) {
            return current;
          }

          const next = { ...current };
          delete next[existingRow.id];
          return next;
        });

        return currentRows.map((row) =>
          row.id === existingRow.id
            ? {
                ...row,
                quantity: String((Number(row.quantity) || 1) + 1),
              }
            : row,
        );
      }

      return [...currentRows, createRow(productId, variantId)];
    });

    setSelectedVariantId("");
  };

  const changeQuantity = (rowId: string, delta: number) => {
    const selectedRow = rows.find((row) => row.id === rowId);

    if (!selectedRow) {
      return;
    }

    const variant = variantsByProduct[`${selectedWarehouseId}:${selectedRow.productId}`]
      ?.find((item) => item.id === Number(selectedRow.variantId));
    const currentQuantity = Number(selectedRow.quantity) || 1;
    const nextQuantity = Math.max(1, currentQuantity + delta);

    if (delta > 0 && variant && nextQuantity > variant.stock) {
      setRowErrors((current) => ({
        ...current,
        [rowId]: "Nuk ka stok te mjaftueshem per kete sasi.",
      }));
      return;
    }

    setRowErrors((current) => {
      if (!current[rowId]) {
        return current;
      }

      const next = { ...current };
      delete next[rowId];
      return next;
    });

    setRows((currentRows) =>
      currentRows.map((row) => {
        if (row.id !== rowId) {
          return row;
        }

        return {
          ...row,
          quantity: String(nextQuantity),
        };
      }),
    );
  };

  const removeRow = (rowId: string) => {
    setRowErrors((current) => {
      if (!current[rowId]) {
        return current;
      }

      const next = { ...current };
      delete next[rowId];
      return next;
    });

    setRows((currentRows) => currentRows.filter((row) => row.id !== rowId));
  };

  return (
    <form action={submitOrders} onSubmit={() => setRefreshMessage("")} className={onCancel ? "space-y-4 bg-slate-50 p-4 sm:p-6" : "mt-6 space-y-4"}>
      {saveError && <div className="space-y-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-800">
          <p role="alert">{saveError}</p>
          {rows.some(({ productId }) => Boolean(productId)) && (
            <button type="button" disabled={refreshing || pending} onClick={() => void refreshStock()} className="font-semibold underline">
              {refreshing ? "Duke rifreskuar..." : "Rifresko variantet ne draft"}
            </button>
          )}
          {refreshMessage && <p role="status">{refreshMessage}</p>}
        </div>}
      <input type="hidden" name="submissionId" value={submissionId} />
      <input type="hidden" name="source" value={source} />
      <input type="hidden" name="warehouseId" value={warehouseId} />
      <input type="hidden" name="rows" value={serializedRows} />

      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="grid gap-4 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <fieldset className="min-w-0">
        <legend className="mb-2 text-sm font-semibold text-slate-800">Burimi i porosisë</legend>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
          {sourceOptions.map((option) => {
            const active = source === option.value;

            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => setSource(option.value)}
                className={`min-h-10 rounded-lg px-1 text-xs font-semibold transition sm:px-3 sm:text-sm ${
                  active
                    ? "bg-white text-slate-950 shadow-sm"
                    : "text-slate-600 hover:text-slate-950"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
        </fieldset>
        <label className="grid content-start gap-2 text-sm font-semibold text-slate-800">
          Depoja
          <select
            value={warehouseId}
            onChange={(event) => handleWarehouseChange(event.target.value)}
            className="min-h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-base font-medium text-slate-900 focus:border-slate-500 focus:outline-none"
          >
            <option value="">Zgjidh depon</option>
            {warehouses.map((warehouse) => (
              <option key={warehouse.id} value={warehouse.id}>
                {warehouse.name}
              </option>
            ))}
          </select>
        </label>
        </div>

        <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2">
          <label className="grid gap-2 text-sm font-semibold text-slate-800">
          Brandi
          <select
            value={selectedBrand}
            onChange={(event) => {
              const nextBrand = event.target.value;

              setSelectedBrand(nextBrand);
              setSelectedProductId("");
              setSelectedVariantId("");
              setColorPickerOpen(false);
              setPendingColorPickerOpen(false);
              setModelPickerOpen(Boolean(nextBrand));
            }}
            disabled={!warehouseId}
            className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-emerald-400 focus:ring-4 focus:ring-emerald-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
          >
            <option value="">{!warehouseId ? "Zgjidh depon" : "Zgjidh Brandin"}</option>
            {brands.map((brand) => (
              <option key={brand} value={brand}>
                {brand}
              </option>
            ))}
          </select>
          </label>

          <ProductModelPicker
            products={filteredProducts}
            selectedProductId={selectedProductId}
            onSelect={(value) => {
              setSelectedProductId(value);
              setSelectedVariantId("");
              setModelPickerOpen(false);
              setColorPickerOpen(false);
              setPendingColorPickerOpen(true);
            }}
            disabled={!selectedBrand || !warehouseId}
            placeholder={!warehouseId ? "Zgjidh depon" : "Zgjidh Modelin"}
            emptyLabel="Nuk ka modele per kete brand."
            displayMode="modalCards"
            open={modelPickerOpen}
            onOpenChange={setModelPickerOpen}
            hideTrigger
          />
        </div>

        {selectedProduct ? (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
            <span className="text-sm font-semibold text-slate-900">
              {selectedProduct.name}
            </span>
            <button
              type="button"
              onClick={() => {
                setColorPickerOpen(false);
                setPendingColorPickerOpen(false);
                setModelPickerOpen(true);
              }}
              className="inline-flex items-center rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-slate-600 transition hover:bg-slate-100"
            >
              Ndrysho modelin
            </button>
            <button
              type="button"
              onClick={() => {
                if (!currentProductLoading && variantOptions.length > 0) {
                  setColorPickerOpen(true);
                }
              }}
              className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-emerald-700 transition hover:bg-emerald-100"
            >
              Zgjidh ngjyren
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedProductId("");
                setSelectedVariantId("");
                setModelPickerOpen(false);
                setColorPickerOpen(false);
                setPendingColorPickerOpen(false);
              }}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-base leading-none text-slate-500 transition hover:bg-slate-100"
              aria-label="Hiq modelin e zgjedhur"
            >
              ×
            </button>
          </div>
        ) : null}

        <VariantColorPicker
          variants={variantOptions}
          selectedVariantId={selectedVariantId}
          onSelectVariant={(value) => {
            addSelectedVariant(value);
            setColorPickerOpen(false);
            setPendingColorPickerOpen(false);
          }}
          disabled={!selectedProductId || !warehouseId || currentProductLoading}
          placeholder={
            !warehouseId
              ? "Zgjidh depon"
              : !selectedProductId
              ? "Zgjidh Modelin"
              : currentProductLoading
                ? "Duke ngarkuar variantet..."
                : "Zgjidh ngjyren"
          }
          emptyLabel="Nuk ka variante me stok."
          displayMode="modalCards"
          open={colorPickerOpen}
          onOpenChange={setColorPickerOpen}
          hideTrigger
          onBack={() => {
            setColorPickerOpen(false);
            setPendingColorPickerOpen(false);
            setModelPickerOpen(true);
          }}
        />
      </div>

      <div className="rounded-[28px] border border-slate-200 bg-white shadow-[0_10px_25px_rgba(15,23,42,0.05)]">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
            Produktet e zgjedhura
          </p>
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-emerald-700">
            {totalQuantity} produkte ne total
          </span>
        </div>

        <div className="px-5 py-3">
          <div className="hidden grid-cols-[minmax(0,1.5fr)_minmax(160px,1fr)_120px_120px_80px] gap-5 border-b border-slate-100 pb-3 text-xs font-semibold uppercase tracking-[0.14em] text-slate-500 md:grid">
            <span>Produkti</span>
            <span>Varianti</span>
            <span>Cmimi</span>
            <span>Sasia</span>
            <span className="text-right">Aksionet</span>
          </div>

          <div className="divide-y divide-slate-100">
            {selectedRows.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                Zgjidh brandin, modelin dhe variantin per ta shtuar ne liste.
              </div>
            ) : (
              selectedRows.map(({ row, product, variant }) => (
                <div
                  key={row.id}
                  className="grid grid-cols-1 gap-4 py-4 md:grid-cols-[minmax(0,1.5fr)_minmax(160px,1fr)_120px_120px_80px] md:items-center"
                >
                  <div className="relative flex min-w-0 items-center gap-3 pr-8 md:pr-0">
                    <div className="flex min-w-0 items-center gap-3">
                      {variant.imagePath ? (
                        <button type="button" aria-label={"Hap foton e " + product.name + ", Nr " + variant.size}
                          onClick={() => setLightboxImage({ src: variant.imagePath!, alt: product.name })}
                          className="h-12 w-12 shrink-0 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
                          <UploadedImage src={variant.imagePath} alt="" className="h-full w-full object-cover" />
                        </button>
                      ) : <span aria-hidden="true" className="h-12 w-12 shrink-0 rounded-2xl border border-slate-200 bg-slate-50" />}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-950">
                          {product.name}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {product.brand}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeRow(row.id)}
                      className="absolute right-0 top-0 rounded-xl px-2 py-1 text-lg leading-none text-rose-500 transition hover:bg-rose-50 md:hidden"
                      aria-label={"Hiq " + product.name + ", " + variant.color + ", Nr " + variant.size}
                    >
                      ×
                    </button>
                  </div>

                  <div className="min-w-0">
                    <span className="inline-flex rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-700">
                      {variant.color} • Nr {variant.size}
                    </span>
                  </div>

                  <div className="text-sm font-semibold text-slate-950">
                    €{variant.price.toFixed(2)}
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => changeQuantity(row.id, -1)}
                      aria-label={"Zvogelo sasine per " + product.name + ", " + variant.color + ", Nr " + variant.size}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-slate-200 text-base font-semibold text-slate-700 transition hover:bg-slate-300"
                    >
                      -
                    </button>
                    <span className="min-w-6 text-center text-sm font-semibold text-slate-950">
                      {row.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => changeQuantity(row.id, 1)}
                      aria-label={"Rrit sasine per " + product.name + ", " + variant.color + ", Nr " + variant.size}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-emerald-300 text-base font-semibold text-slate-950 transition hover:bg-emerald-400"
                    >
                      +
                    </button>
                  </div>

                  <div className="hidden justify-end md:flex">
                    <button
                      type="button"
                      onClick={() => removeRow(row.id)}
                      className="rounded-xl px-2.5 py-2 text-lg leading-none text-rose-500 transition hover:bg-rose-50"
                      aria-label={"Hiq " + product.name + ", " + variant.color + ", Nr " + variant.size}
                    >
                      ×
                    </button>
                  </div>

                  {rowErrors[row.id] ? (
                    <div className="md:col-span-5">
                      <p className="text-sm font-medium text-rose-600">
                        {rowErrors[row.id]}
                      </p>
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <div className={`flex flex-wrap items-center justify-between gap-3 ${onCancel ? "sticky bottom-0 z-10 -mx-4 -mb-4 border-t border-slate-200 bg-white p-4 sm:-mx-6 sm:-mb-6 sm:px-6" : ""}`}>
        <span className="text-sm font-medium tabular-nums text-slate-600">{rows.length} {rows.length === 1 ? "rresht" : "rreshta"}</span>
        <div className="flex flex-wrap gap-2">
        {onCancel ? (
          <button type="button" onClick={onCancel} disabled={pending}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Anulo</button>
        ) : <Link
          href="/orders"
          className="inline-flex items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 px-6 py-3 text-sm font-semibold uppercase tracking-[0.08em] text-slate-600 transition hover:bg-slate-200"
        >
          Anulo
        </Link>}
        <button
          type="submit" disabled={pending || refreshing || !rows.length}
          className="rounded-xl bg-slate-950 px-4 py-2.5 text-sm font-semibold text-white enabled:hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45"
        >
          {pending ? "Po ruhet…" : "Ruaj porosinë"}
        </button>
        </div>
      </div>

      {lightboxImage ? (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 p-4">
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            className="absolute inset-0 cursor-default"
            aria-label="Mbyll preview"
          />
          <div className="relative z-[101] w-full max-w-3xl">
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              className="absolute right-3 top-3 inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-lg font-semibold text-slate-900 shadow-sm transition hover:bg-white"
              aria-label="Mbyll"
            >
              ×
            </button>
            <div className="overflow-hidden rounded-[28px] border border-white/10 bg-white shadow-2xl">
              <UploadedImage
                src={lightboxImage.src}
                alt={lightboxImage.alt}
                className="max-h-[80vh] w-full object-contain bg-slate-100"
              />
            </div>
          </div>
        </div>
      ) : null}
    </form>
  );
}
