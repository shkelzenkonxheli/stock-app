"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ProductModelPicker } from "@/app/components/product-model-picker";
import { useDialogFocus } from "@/app/components/use-dialog-focus";
import { UploadedImage } from "@/app/components/uploaded-image";
import { getStockTone } from "@/lib/inventory";

type ProductOption = {
  id: number;
  name: string;
  brand: string;
  imagePath: string | null;
  sourceWarehouseIds: number[];
};

type WarehouseOption = {
  id: number;
  name: string;
};

type InventoryVariant = {
  id: number;
  productId: number;
  productLabel: string;
  size: string;
  color: string;
  imagePath: string | null;
  stock: number;
  price: number;
};

type TransferStockFormProps = {
  submissionId: string;
  action: (formData: FormData) => void | Promise<void>;
  products: ProductOption[];
  warehouses: WarehouseOption[];
};

export function TransferStockForm({
  action,
  submissionId,
  products,
  warehouses,
}: TransferStockFormProps) {
  const [productId, setProductId] = useState("");
  const [fromWarehouseId, setFromWarehouseId] = useState(
    warehouses[0] ? String(warehouses[0].id) : "",
  );
  const [toWarehouseId, setToWarehouseId] = useState(
    warehouses[1] ? String(warehouses[1].id) : "",
  );
  const [selectedBrand, setSelectedBrand] = useState("");
  const [selectedColor, setSelectedColor] = useState("");
  const [note, setNote] = useState("");
  const [variants, setVariants] = useState<InventoryVariant[]>([]);
  const [loading, setLoading] = useState(false);
  const [quantities, setQuantities] = useState<Record<number, string>>({});
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [variantPickerOpen, setVariantPickerOpen] = useState(false);
  const photoDialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(photoDialogRef, variantPickerOpen);
  const [pendingVariantPickerOpen, setPendingVariantPickerOpen] = useState(false);

  useEffect(() => {
    const parsedProductId = Number(productId);

    if (!parsedProductId || !fromWarehouseId) {
      setSelectedColor("");
      setVariants([]);
      setQuantities({});
      setVariantPickerOpen(false);
      setPendingVariantPickerOpen(false);
      return;
    }

    let isCancelled = false;

    const loadVariants = async () => {
      setLoading(true);

      try {
        const params = new URLSearchParams({
          warehouseId: fromWarehouseId,
          transferableOnly: "1",
        });

        const response = await fetch(
          `/api/products/${parsedProductId}/inventory-variants?${params.toString()}`,
          {
            cache: "no-store",
          },
        );

        if (!response.ok) {
          if (!isCancelled) {
            setVariants([]);
          }
          return;
        }

        const data = (await response.json()) as InventoryVariant[];

        if (!isCancelled) {
          setSelectedColor("");
          setVariants(data);
          setQuantities({});
          if (data.length === 0) {
            setVariantPickerOpen(false);
            setPendingVariantPickerOpen(false);
          }
        }
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    };

    void loadVariants();

    return () => {
      isCancelled = true;
    };
  }, [productId, fromWarehouseId]);

  const serializedTransfers = JSON.stringify(
    Object.entries(quantities)
      .map(([variantId, quantity]) => ({
        variantId: Number(variantId),
        quantity: Number(quantity),
      }))
      .filter((item) => item.variantId > 0 && item.quantity > 0),
  );

  const totalTransfer = useMemo(
    () =>
      Object.values(quantities).reduce((sum, quantity) => {
        const parsed = Number(quantity);
        return sum + (parsed > 0 ? parsed : 0);
      }, 0),
    [quantities],
  );

  const sourceProducts = useMemo(
    () => products.filter((product) => product.sourceWarehouseIds.includes(Number(fromWarehouseId))),
    [products, fromWarehouseId],
  );
  const brands = useMemo(
    () =>
      [...new Set(sourceProducts.map((product) => product.brand))].sort((a, b) =>
        a.localeCompare(b, "sq", { sensitivity: "base" }),
      ),
    [sourceProducts],
  );

  const filteredProducts = useMemo(
    () =>
      selectedBrand
        ? sourceProducts.filter((product) => product.brand === selectedBrand)
        : sourceProducts,
    [sourceProducts, selectedBrand],
  );

  const selectedProduct = useMemo(
    () => filteredProducts.find((product) => String(product.id) === productId) ?? null,
    [filteredProducts, productId],
  );

  const variantOptions = useMemo(
    () =>
      variants
        .map((variant) => ({
          id: variant.id,
          size: variant.size,
          color: variant.color,
          imagePath: variant.imagePath,
          availableStock: variant.stock,
        }))
        .filter((variant) => variant.availableStock > 0),
    [variants],
  );

  const colorOptions = useMemo(() => {
    const grouped = new Map<
      string,
      {
        color: string;
        imagePath: string | null;
        totalStock: number;
      }
    >();

    for (const variant of variantOptions) {
      const key = variant.color.trim().toLowerCase();
      const current = grouped.get(key);

      if (current) {
        current.totalStock += variant.availableStock;
        if (!current.imagePath && variant.imagePath) {
          current.imagePath = variant.imagePath;
        }
      } else {
        grouped.set(key, {
          color: variant.color,
          imagePath: variant.imagePath,
          totalStock: variant.availableStock,
        });
      }
    }

    return [...grouped.values()].sort((a, b) =>
      a.color.localeCompare(b.color, "sq", { sensitivity: "base" }),
    );
  }, [variantOptions]);

  const visibleVariants = useMemo(
    () =>
      selectedColor
        ? variants.filter((variant) => variant.color === selectedColor)
        : [],
    [selectedColor, variants],
  );

  const destinationWarehouses = warehouses.filter(
    (warehouse) => String(warehouse.id) !== fromWarehouseId,
  );

  useEffect(() => {
    if (
      toWarehouseId &&
      toWarehouseId === fromWarehouseId &&
      destinationWarehouses[0]
    ) {
      setToWarehouseId(String(destinationWarehouses[0].id));
    }
  }, [toWarehouseId, fromWarehouseId, destinationWarehouses]);

  useEffect(() => {
    if (!loading && pendingVariantPickerOpen && variantOptions.length > 0) {
      setVariantPickerOpen(true);
      setPendingVariantPickerOpen(false);
    }

    if (!loading && pendingVariantPickerOpen && variantOptions.length === 0) {
      setPendingVariantPickerOpen(false);
    }
  }, [loading, pendingVariantPickerOpen, variantOptions.length]);

  return (
    <form action={action} className="mt-8 space-y-6">
      <input type="hidden" name="submissionId" value={submissionId} />
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="fromWarehouseId" value={fromWarehouseId} />
      <input type="hidden" name="toWarehouseId" value={toWarehouseId} />
      <input type="hidden" name="note" value={note} />
      <input type="hidden" name="transfers" value={serializedTransfers} />

      <section className="rounded-[30px] border border-slate-200 bg-white p-6 shadow-[0_18px_45px_rgba(15,23,42,0.06)]">
        <div className="grid gap-4 lg:grid-cols-5">
          <label className="space-y-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
              Nga depoja
            </span>
            <select
              value={fromWarehouseId}
              onChange={(event) => {
                setFromWarehouseId(event.target.value);
                setProductId("");
                setSelectedBrand("");
                setSelectedColor("");
                setVariants([]);
                setQuantities({});
                setModelPickerOpen(false);
                setVariantPickerOpen(false);
                setPendingVariantPickerOpen(false);
              }}
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-sm font-medium text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-100"
            >
              {warehouses.map((warehouse) => (
                <option key={warehouse.id} value={warehouse.id}>
                  {warehouse.name}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
              Ne depo
            </span>
            <select
              value={toWarehouseId}
              onChange={(event) => setToWarehouseId(event.target.value)}
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-sm font-medium text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-100"
            >
              {destinationWarehouses.map((warehouse) => (
                <option key={warehouse.id} value={warehouse.id}>
                  {warehouse.name}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
              Brandi
            </span>
            <select
              data-picker-trigger value={selectedBrand}
              onChange={(event) => {
                setSelectedBrand(event.target.value);
                setProductId("");
                setSelectedColor("");
                setVariants([]);
                setQuantities({});
                setModelPickerOpen(Boolean(event.target.value));
                setVariantPickerOpen(false);
                setPendingVariantPickerOpen(false);
              }}
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-sm font-medium text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-100"
            >
              <option value="">Te gjitha brandet</option>
              {brands.map((brand) => (
                <option key={brand} value={brand}>
                  {brand}
                </option>
              ))}
            </select>
          </label>

          <div className="space-y-2 lg:col-span-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
              Modeli dhe fotoja
            </span>
            <div className="flex min-h-[58px] items-center rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2">
              {!selectedProduct ? (
                <button
                  type="button"
                  onClick={() => {
                    if (filteredProducts.length) {
                      setModelPickerOpen(true);
                    }
                  }}
                  disabled={!filteredProducts.length}
                  className="inline-flex w-full items-center justify-between rounded-xl bg-white px-4 py-3 text-left text-sm font-medium text-slate-900 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
                >
                  <span>
                    {!fromWarehouseId
                      ? "Zgjidh depon"
                      : !filteredProducts.length
                        ? "Nuk ka produkte me stok në këtë depo"
                        : "Zgjidh modelin"}
                  </span>
                  <span className="text-slate-400">+</span>
                </button>
              ) : (
                <div className="flex w-full flex-wrap items-center gap-2">
                  <span className="inline-flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white">
                    {selectedProduct.imagePath ? (
                      <UploadedImage
                        src={selectedProduct.imagePath}
                        alt={selectedProduct.name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-300">
                        IMG
                      </span>
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {selectedProduct.name}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {selectedProduct.brand}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setModelPickerOpen(true)}
                    className="inline-flex items-center rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-slate-600 transition hover:bg-slate-100"
                  >
                    Ndrysho modelin
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!loading && variantOptions.length > 0) {
                        setVariantPickerOpen(true);
                      }
                    }}
                    className="inline-flex items-center rounded-full border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.08em] text-blue-700 transition hover:bg-blue-100"
                  >
                    Zgjidh foton
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProductId("");
                      setSelectedColor("");
                      setVariants([]);
                      setQuantities({});
                      setModelPickerOpen(false);
                      setVariantPickerOpen(false);
                      setPendingVariantPickerOpen(false);
                    }}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-base leading-none text-slate-500 transition hover:bg-slate-100"
                    aria-label="Hiq modelin e zgjedhur"
                  >
                    ×
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        <ProductModelPicker
          products={filteredProducts}
          selectedProductId={productId}
          onSelect={(value) => {
            setProductId(value);
            setSelectedColor("");
            setVariants([]);
            setQuantities({});
            setModelPickerOpen(false);
            setVariantPickerOpen(false);
            setPendingVariantPickerOpen(true);
          }}
          disabled={!selectedBrand || !fromWarehouseId}
          placeholder={!fromWarehouseId ? "Zgjidh depon" : "Zgjidh modelin"}
          emptyLabel="Nuk ka modele per kete brand."
          displayMode="modalCards"
          open={modelPickerOpen}
          onOpenChange={setModelPickerOpen}
          hideTrigger
        />

        {variantPickerOpen ? (
          <div className="fixed inset-0 z-[115] flex items-end justify-center bg-slate-950/55 p-4 sm:items-center">
            <button
              type="button"
              onClick={() => {
                setVariantPickerOpen(false);
                setPendingVariantPickerOpen(false);
              }}
              className="absolute inset-0" tabIndex={-1}
              aria-label="Mbyll zgjedhjen e fotos"
            />
            <div ref={photoDialogRef} role="dialog" aria-modal="true" aria-label="Zgjidh foton"
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  setVariantPickerOpen(false);
                  setPendingVariantPickerOpen(false);
                }
              }}
              className="relative z-[116] flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-[26px] border border-slate-200 bg-white shadow-[0_24px_80px_rgba(15,23,42,0.22)]">
              <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setVariantPickerOpen(false);
                      setPendingVariantPickerOpen(false);
                      setModelPickerOpen(true);
                    }}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50"
                    aria-label="Kthehu te modelet"
                  >
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 20 20"
                      fill="none"
                      className="h-4 w-4"
                    >
                      <path
                        d="M12.75 4.75 7.5 10l5.25 5.25"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                  <div>
                    <p className="text-lg font-semibold text-slate-950">
                      Zgjidh foton
                    </p>
                    <p className="mt-1 text-sm text-slate-500">
                      Kliko foton dhe poshte do shfaqen numrat per ate ngjyre
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setVariantPickerOpen(false);
                    setPendingVariantPickerOpen(false);
                  }}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50"
                  aria-label="Mbyll"
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 20 20"
                    fill="none"
                    className="h-4 w-4"
                  >
                    <path
                      d="M6 6l8 8M14 6l-8 8"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              </div>

              {colorOptions.length === 0 ? (
                <div className="px-5 py-10 text-center text-sm text-slate-500">
                  Nuk ka foto me stok.
                </div>
              ) : (
                <div className="overflow-y-auto p-4">
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
                    {colorOptions.map((option) => {
                      const selected =
                        option.color.trim().toLowerCase() ===
                        selectedColor.trim().toLowerCase();

                      return (
                        <button
                          key={option.color}
                          type="button"
                          onClick={() => {
                            setSelectedColor(option.color);
                            setVariantPickerOpen(false);
                            setPendingVariantPickerOpen(false);
                          }}
                          className={`overflow-hidden rounded-[18px] border text-left transition ${
                            selected
                              ? "border-blue-300 bg-blue-50 shadow-[0_14px_30px_rgba(59,130,246,0.12)]"
                              : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                          }`}
                        >
                          <div className="aspect-[1/1] overflow-hidden bg-slate-100">
                            {option.imagePath ? (
                              <UploadedImage
                                src={option.imagePath}
                                alt={option.color}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full items-center justify-center text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-300">
                                IMG
                              </div>
                            )}
                          </div>
                          <div className="px-2.5 py-2.5">
                            <p className="truncate text-[13px] font-semibold text-slate-950">
                              {option.color}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              {option.totalStock} ne stok
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : null}

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
              Variante aktive
            </p>
            <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">
              {selectedColor ? visibleVariants.length : variantOptions.length}
            </p>
          </div>

          <div className="rounded-2xl border border-blue-200 bg-white px-4 py-4 shadow-sm">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-blue-600">
              Pale qe transferohen
            </p>
            <p className="mt-2 text-3xl font-semibold tracking-tight text-blue-600">
              {totalTransfer}
            </p>
          </div>
        </div>

        <label className="mt-5 block space-y-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
            Shenim
          </span>
          <input
            type="text"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Opsionale"
            className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-sm font-medium text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-100"
          />
        </label>
      </section>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-slate-50/80 px-4 py-6 text-sm text-slate-600">
          Duke ngarkuar variantet...
        </div>
      ) : null}

      {!loading && productId && variants.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/80 px-5 py-10 text-center">
          <p className="text-base font-medium text-slate-900">
            Ky produkt nuk ka stok ne depon e zgjedhur
          </p>
        </div>
      ) : null}

      {variants.length > 0 ? (
        <>
          {selectedColor ? (
            <div className="rounded-2xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-sm text-blue-900">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">Foto/Ngjyra e zgjedhur:</span>
                <span>{selectedColor}</span>
                <button
                  type="button"
                  onClick={() => setVariantPickerOpen(true)}
                  className="inline-flex items-center rounded-full border border-blue-200 bg-white px-3 py-1 text-xs font-semibold uppercase tracking-[0.08em] text-blue-700 transition hover:bg-blue-100"
                >
                  Ndrysho
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/80 px-5 py-8 text-center">
              <p className="text-base font-medium text-slate-900">
                Zgjidh nje foto per t'i pare numrat e disponueshem
              </p>
            </div>
          )}

          {selectedColor ? (
          <>
          <div className="grid gap-4 lg:hidden">
            {visibleVariants.map((variant) => {
              const stockTone = getStockTone(variant.stock);

              return (
                <article
                  key={variant.id}
                  className="rounded-[24px] border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="h-12 w-12 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                        {variant.imagePath ? (
                          <UploadedImage
                            src={variant.imagePath}
                            alt={`${variant.productLabel} ${variant.color}`}
                            className="h-full w-full object-cover"
                          />
                        ) : null}
                      </div>
                      <div>
                        <p className="font-medium text-slate-900">
                          Nr {variant.size} / {variant.color}
                        </p>
                        <p className="mt-1 text-sm text-slate-500">
                          stok {variant.stock}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`inline-flex min-w-20 items-center justify-center rounded-xl px-3 py-2 text-sm font-semibold ${stockTone.badgeClassName}`}
                    >
                      {stockTone.label}
                    </span>
                  </div>

                  <div className="mt-4 space-y-2">
                    <label
                      htmlFor={`transfer-${variant.id}`}
                      className="block text-sm font-medium text-slate-800"
                    >
                      Transfero
                    </label>
                    <input
                      id={`transfer-${variant.id}`}
                      type="number"
                      min="0"
                      max={variant.stock}
                      value={quantities[variant.id] ?? ""}
                      onChange={(event) =>
                        setQuantities((current) => ({
                          ...current,
                          [variant.id]: event.target.value,
                        }))
                      }
                      placeholder="0"
                      className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
                    />
                  </div>
                </article>
              );
            })}
          </div>

          <div className="hidden overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-[0_18px_45px_rgba(15,23,42,0.06)] lg:block">
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="border-b border-slate-100 bg-slate-50 text-left">
                  <tr className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
                    <th className="px-4 py-3.5">Foto</th>
                    <th className="px-4 py-3.5">Numri</th>
                    <th className="px-4 py-3.5">Ngjyra</th>
                    <th className="px-4 py-3.5 text-right">Stoku ne burim</th>
                    <th className="px-4 py-3.5 text-right">Transfero</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {visibleVariants.map((variant) => (
                    <tr key={variant.id}>
                      <td className="px-4 py-4">
                        <div className="h-12 w-12 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                          {variant.imagePath ? (
                            <UploadedImage
                              src={variant.imagePath}
                              alt={`${variant.productLabel} ${variant.color}`}
                              className="h-full w-full object-cover"
                            />
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-4 font-medium text-slate-900">
                        {variant.size}
                      </td>
                      <td className="px-4 py-4 text-slate-700">{variant.color}</td>
                      <td className="px-4 py-4 text-right">
                        <span className="font-semibold tabular-nums text-slate-900">
                          {variant.stock}
                        </span>
                      </td>
                      <td className="px-4 py-4 text-right">
                        <input
                          type="number"
                          min="0"
                          max={variant.stock}
                          value={quantities[variant.id] ?? ""}
                          onChange={(event) =>
                            setQuantities((current) => ({
                              ...current,
                              [variant.id]: event.target.value,
                            }))
                          }
                          placeholder="0"
                          className="w-28 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-right text-slate-900 outline-none transition focus:border-blue-400 focus:ring-4 focus:ring-blue-100"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          </>
          ) : null}

          {selectedColor && visibleVariants.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/80 px-5 py-10 text-center">
              <p className="text-base font-medium text-slate-900">
                Nuk u gjet asnje variant me kete ngjyre
              </p>
            </div>
          ) : null}
        </>
      ) : null}

      <div className="pt-1">
        <button
          type="submit"
          className="inline-flex w-full items-center justify-center rounded-2xl bg-slate-950 px-5 py-4 text-sm font-semibold text-white shadow-[0_16px_30px_rgba(15,23,42,0.18)] transition hover:bg-slate-800"
        >
          Ruaj transferin
        </button>
      </div>
    </form>
  );
}
