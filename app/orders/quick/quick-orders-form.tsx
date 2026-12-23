"use client";

import Link from "next/link";
import { useActionState, useEffect, useId, useMemo, useRef, useState } from "react";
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

const sourceOptions: Array<{ value: OrderSource; label: string; tone: string }> = [
  { value: "INSTAGRAM", label: "Instagram", tone: "border-fuchsia-700 bg-fuchsia-700 text-white" },
  { value: "STORE", label: "Shitore", tone: "border-emerald-700 bg-emerald-700 text-white" },
  { value: "WHOLESALE", label: "Shumicë", tone: "border-sky-700 bg-sky-700 text-white" },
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
  const productDialogRef = useRef<HTMLDialogElement>(null);
  const productDialogTitle = useId();
  function closeProductDialog() {
    productDialogRef.current?.close();
    setBrandQuery("");
    setSelectedBrand("");
    setSelectedProductId("");
    setSelectedVariantId("");
    setModelPickerOpen(false);
    setColorPickerOpen(false);
    setPendingColorPickerOpen(false);
  }
  const [brandQuery, setBrandQuery] = useState("");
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

  const matchingBrands = brands.filter((brand) => brand.toLocaleLowerCase().includes(brandQuery.trim().toLocaleLowerCase()));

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
    <form action={submitOrders} onSubmit={() => setRefreshMessage("")} className={onCancel ? "space-y-5 bg-white p-4 sm:p-6" : "mt-6 space-y-4"}>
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

      <div className="border-b border-slate-200 pb-5">
        <div className="grid gap-3">
        <fieldset className="min-w-0">
        <legend className="mb-2 text-sm font-semibold text-slate-800">Burimi i porosisë</legend>
        <div className="grid grid-cols-3 gap-1.5">
          {sourceOptions.map((option) => {
            const active = source === option.value;

            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                onClick={() => setSource(option.value)}
                className={`min-h-14 rounded-lg border px-1 text-xs font-semibold transition sm:text-sm ${
                  active
                    ? option.tone
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
        </fieldset>
        <label className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 text-sm font-semibold text-slate-800">
          Depoja
          <select
            value={warehouseId}
            onChange={(event) => handleWarehouseChange(event.target.value)}
            className="min-h-12 min-w-0 max-w-[65%] bg-transparent px-2 text-base font-medium text-slate-900"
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

      </div>

      <section aria-label="Produktet e porosisë" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-950">Produktet</h3>
          <span className="text-xs text-slate-600">{selectedRows.length} {selectedRows.length === 1 ? "produkt" : "produkte"}</span>
        </div>

        {selectedRows.map(({ row, product, variant }) => (
          <article key={row.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 rounded-xl border border-slate-200 bg-white p-2.5 sm:p-3">
            {variant.imagePath ? (
              <button type="button" aria-label={"Hap foton e " + product.name}
                onClick={() => setLightboxImage({ src: variant.imagePath!, alt: product.name })}
                className="size-12 overflow-hidden rounded-lg bg-slate-50 sm:size-14">
                <UploadedImage src={variant.imagePath} alt="" className="h-full w-full object-cover" />
              </button>
            ) : (
              <span aria-hidden="true" className="grid size-12 place-items-center rounded-lg bg-slate-50 text-slate-700 sm:size-14">
                <svg viewBox="0 0 24 24" className="size-6 fill-none stroke-current stroke-2" strokeLinejoin="round">
                  <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Zm-8 4.5 8 4.5 8-4.5M12 12v9" />
                </svg>
              </span>
            )}
            <div className="min-w-0">
              <p className="break-words text-sm font-semibold text-slate-950">{product.name}</p>
              <p className="mt-0.5 break-words text-xs text-slate-600">{variant.color} · Nr. {variant.size}</p>
              {variant.stock >= Number(row.quantity) && <p className="mt-0.5 text-xs font-medium text-emerald-700">Në stok</p>}
            </div>
            <button type="button" onClick={() => removeRow(row.id)}
              aria-label={"Hiq " + product.name + ", " + variant.color + ", Nr " + variant.size}
              className="grid size-11 place-items-center rounded-lg text-slate-600 hover:bg-rose-50 hover:text-rose-700">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 fill-none stroke-current stroke-2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5" />
              </svg>
            </button>
            <div className="col-span-full flex items-center justify-between gap-2 border-t border-slate-100 pt-1.5">
              <span className="text-sm font-semibold text-slate-950">€{variant.price.toFixed(2)}</span>
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => changeQuantity(row.id, -1)}
                  aria-label={"Zvogëlo sasinë për " + product.name}
                  className="grid size-11 place-items-center rounded-lg bg-slate-100 font-semibold text-slate-700 hover:bg-slate-200">−</button>
                <span className="min-w-6 text-center text-sm font-semibold tabular-nums">{row.quantity}</span>
                <button type="button" onClick={() => changeQuantity(row.id, 1)}
                  aria-label={"Rrit sasinë për " + product.name}
                  className="grid size-11 place-items-center rounded-lg bg-emerald-100 font-semibold text-emerald-800 hover:bg-emerald-200">+</button>
              </div>
            </div>
            {rowErrors[row.id] && <p role="alert" className="col-span-full text-xs font-medium text-rose-700">{rowErrors[row.id]}</p>}
          </article>
        ))}
      </section>

      <button
        type="button"
        disabled={!warehouseId || pending}
        onClick={() => productDialogRef.current?.showModal()}
        aria-haspopup="dialog"
        className="min-h-12 w-full rounded-xl border border-dashed border-sky-400 bg-sky-50 px-3 text-sm font-semibold text-sky-900 hover:bg-sky-100 disabled:opacity-50"
      >
        + Shto produkt
      </button>
      <dialog
        ref={productDialogRef}
        aria-labelledby={productDialogTitle}
        onCancel={(event) => {
          if (event.target !== event.currentTarget) return;
          event.preventDefault();
          if (colorPickerOpen) {
            setColorPickerOpen(false);
            setPendingColorPickerOpen(false);
          } else {
            closeProductDialog();
          }
        }}
        className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-1rem)] max-w-lg overflow-auto rounded-2xl border border-slate-200 bg-white p-4 text-slate-950 shadow-2xl backdrop:bg-slate-950/50 sm:p-5"
      >
        <header className="flex items-center justify-between gap-3">
          <h3 id={productDialogTitle} className="text-lg font-semibold">Shto produkt</h3>
          <button type="button" onClick={closeProductDialog} aria-label="Mbyll zgjedhjen e produktit"
            className="grid size-10 shrink-0 place-items-center rounded-full text-xl text-slate-600 hover:bg-slate-100">×</button>
        </header>
        <div className="mt-3 space-y-3">
          <label className="block text-sm font-medium text-slate-700">
            Marka
            <span className="relative mt-1.5 block">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 fill-none stroke-slate-500 stroke-2" strokeLinecap="round">
                <circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" />
              </svg>
              <input
                type="search"
                value={brandQuery}
                onChange={(event) => setBrandQuery(event.target.value)}
                onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }}
                placeholder="Kërko markën"
                className="min-h-12 w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-3 text-base text-slate-950 placeholder:text-slate-500 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-100"
              />
            </span>
          </label>
          <div className="grid max-h-[45dvh] grid-cols-2 content-start gap-2 overflow-y-auto overscroll-contain p-0.5">
            {matchingBrands.map((brand) => (
              <button
                key={brand}
                type="button"
                aria-pressed={selectedBrand === brand}
                onClick={() => {
                  setSelectedBrand(brand);
                  setSelectedProductId("");
                  setSelectedVariantId("");
                  setColorPickerOpen(false);
                  setPendingColorPickerOpen(false);
                  setModelPickerOpen(true);
                }}
                className={`min-h-11 break-words rounded-lg border px-3 py-2 text-left text-sm font-medium focus-visible:outline-2 focus-visible:outline-sky-700 ${selectedBrand === brand
                  ? "border-sky-300 bg-sky-50 text-sky-950"
                  : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50"}`}
              >
                {brand}
              </button>
            ))}
            {matchingBrands.length === 0 && (
              <p role="status" className="col-span-full rounded-lg bg-slate-50 px-3 py-4 text-sm text-slate-600">
                {brands.length ? "S’u gjet asnjë markë." : "Nuk ka produkte në stok në këtë depo."}
              </p>
            )}
          </div>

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
            closeProductDialog();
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
      </dialog>

      <div className={`flex flex-wrap items-center justify-between gap-3 ${onCancel ? "sticky bottom-0 z-10 -mx-4 -mb-4 border-t border-slate-200 bg-white p-4 sm:-mx-6 sm:-mb-6 sm:px-6" : ""}`}>
        <span className="text-sm font-medium tabular-nums text-slate-600">Gjithsej · {totalQuantity} copë</span>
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
          className="min-h-11 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white enabled:hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-45"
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
