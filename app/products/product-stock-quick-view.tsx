"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { StockActionsPopover } from "@/app/components/stock-actions-popover";
import { UploadedImage } from "@/app/components/uploaded-image";
import { invalidPriceMessage, parseOptionalPrice } from "@/app/api/variants/optional-price";
import { LOW_STOCK_THRESHOLD, getStockTone } from "@/lib/inventory";

type ProductQuickVariant = {
  id: number;
  size: string;
  color: string;
  imagePath: string | null;
  stock: number;
  price?: number;
};

export type ProductStockQuickViewProps = {
  productId: number;
  productName: string;
  productBrand: string;
  modelPrices: number[];
  imagePath: string | null;
  variants: ProductQuickVariant[];
  selectedWarehouseId?: number | null;
  className?: string;
  stockButtonClassName?: string;
  showImageButton?: boolean;
  canAdjustStock?: boolean;
  canDeleteColor?: boolean;
};

function EditPriceField({ variants, disabled }: {
  variants: ProductQuickVariant[];
  disabled: boolean;
}) {
  const prices = [...new Set(variants.flatMap(({ price }) => typeof price === "number" ? [price] : []))];
  return (
    <label className="grid gap-1 text-sm font-medium text-slate-700">
      Çmimi
      <div className="flex items-center gap-2">
        <input name="price" inputMode="decimal" maxLength={14} disabled={disabled}
          defaultValue={prices.length === 1 ? prices[0].toFixed(2) : ""}
          placeholder={prices.length > 1 ? "Çmime të ndryshme" : undefined}
          className="w-36 max-w-full rounded-lg border border-slate-200 px-2.5 py-1 text-base sm:text-sm" />
        <span aria-hidden="true">€</span>
      </div>
      <span className="text-xs font-normal text-slate-600">
        Zbatohet për të gjithë numrat e kësaj ngjyre.
      </span>
    </label>
  );
}

function getEditFormData(form: HTMLFormElement) {
  const values = new FormData(form);
  const price = form.elements.namedItem("price");
  if (price instanceof HTMLInputElement && price.value === price.defaultValue) values.delete("price");
  return values;
}

type StockReason = "INCOMING_STOCK" | "CUSTOMER_RETURN";
type VariantDraftRow = {
  id: number;
  size: string;
  stock: string;
};

function getColorSwatchClass(color: string) {
  const normalized = color.trim().toLowerCase();

  if (normalized.includes("zez") || normalized.includes("black")) {
    return "bg-black";
  }
  if (normalized.includes("bardh") || normalized.includes("white")) {
    return "border border-slate-300 bg-white";
  }
  if (normalized.includes("kuq") || normalized.includes("red")) {
    return "bg-red-500";
  }
  if (normalized.includes("gjelb") || normalized.includes("green")) {
    return "bg-emerald-600";
  }
  if (normalized.includes("blu") || normalized.includes("blue")) {
    return "bg-blue-600";
  }
  if (normalized.includes("verdh") || normalized.includes("yellow")) {
    return "bg-yellow-400";
  }

  return "bg-slate-300";
}

function modalCardClass() {
  return "w-full rounded-[28px] bg-white p-4 shadow-2xl sm:p-5";
}

const stockNumberInputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-right text-sm font-semibold text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-100 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

function IconPlus() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className="h-4 w-4">
      <path
        d="M10 4.167v11.666M4.167 10h11.666"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconLayers() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className="h-4 w-4">
      <path
        d="M10 3.75 3.75 7.5 10 11.25 16.25 7.5 10 3.75Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M5.833 10 10 12.5 14.167 10M5.833 13 10 15.5 14.167 13"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconBox() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className="h-4 w-4">
      <path
        d="M4.375 6.25 10 3.75l5.625 2.5v7.5L10 16.25l-5.625-2.5v-7.5Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M4.375 6.25 10 8.75m0 0 5.625-2.5M10 8.75v7.5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconPencil() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className="h-4 w-4">
      <path
        d="m13.958 4.375 1.667 1.667M5.417 14.583l2.166-.416 7.5-7.5a1.179 1.179 0 0 0 0-1.667l-.833-.833a1.179 1.179 0 0 0-1.667 0l-7.5 7.5-.416 2.166Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconCheck() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className="h-4 w-4">
      <path
        d="m5 10.417 3.125 3.125L15 6.667"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconMore() {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" className="h-4 w-4">
      <circle cx="4.5" cy="10" r="1.4" />
      <circle cx="10" cy="10" r="1.4" />
      <circle cx="15.5" cy="10" r="1.4" />
    </svg>
  );
}

export function ProductStockQuickView({
  productId,
  productName: initialProductName,
  productBrand,
  modelPrices,
  imagePath,
  variants,
  selectedWarehouseId = null,
  className = "",
  stockButtonClassName = "",
  showImageButton = true,
  canAdjustStock = false,
  canDeleteColor = false,
}: ProductStockQuickViewProps) {
  const router = useRouter();
  const stockPanelRef = useRef<HTMLDivElement>(null);
  const stockTriggerRef = useRef<HTMLButtonElement>(null);
  const [showStock, setShowStock] = useState(false);
  const [optimisticName, setOptimisticName] = useState<{ previous: string; next: string } | null>(null);
  const productName = optimisticName?.previous === initialProductName ? optimisticName.next : initialProductName;
  const [showModelEditor, setShowModelEditor] = useState(false);
  const [modelNameDraft, setModelNameDraft] = useState("");
  const [modelPriceDraft, setModelPriceDraft] = useState("");
  const [modelEditInitial, setModelEditInitial] = useState<{ name: string; prices: number[] }>({ name: "", prices: [] });
  const [optimisticModelPrice, setOptimisticModelPrice] = useState<{ source: number[]; price: number } | null>(null);
  const [modelEditError, setModelEditError] = useState<string | null>(null);
  const [savingModelEdit, setSavingModelEdit] = useState(false);
  const [variantsState, setVariantsState] = useState(variants);
  const modelPrice = parseOptionalPrice(modelPriceDraft);
  const initialModelPrice = modelEditInitial.prices.length === 1 ? modelEditInitial.prices[0] : null;
  const modelPriceChanged = typeof modelPrice === "string" && Number(modelPrice) !== initialModelPrice;
  const modelNameChanged = modelNameDraft.trim() !== modelEditInitial.name.trim();
  const canSaveModel = !!modelNameDraft.trim() && modelPrice !== undefined && (modelNameChanged || modelPriceChanged);
  const [previewImage, setPreviewImage] = useState<{
    src: string;
    alt: string;
  } | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  const quickReceiptId = useRef("");
  const [stockEditorColor, setStockEditorColor] = useState<string | null>(null);
  const [stockInputs, setStockInputs] = useState<Record<number, string>>({});
  const [stockReason, setStockReason] = useState<StockReason>("INCOMING_STOCK");
  const [stockError, setStockError] = useState<string | null>(null);
  const [savingStock, setSavingStock] = useState(false);

  const [editStockColor, setEditStockColor] = useState<string | null>(null);
  const [editStockSnapshot, setEditStockSnapshot] = useState<Record<number, number>>({});
  const [editStockInputs, setEditStockInputs] = useState<Record<number, string>>({});
  const [editStockError, setEditStockError] = useState<string | null>(null);
  const [savingEditStock, setSavingEditStock] = useState(false);

  const [numberEditorColor, setNumberEditorColor] = useState<string | null>(null);
  const [newSize, setNewSize] = useState("");
  const [newStock, setNewStock] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [creatingNumber, setCreatingNumber] = useState(false);

  const [showVariantCreator, setShowVariantCreator] = useState(false);
  const [variantColor, setVariantColor] = useState("");
  const [variantPrice, setVariantPrice] = useState("");
  const [variantError, setVariantError] = useState<string | null>(null);
  const [creatingVariant, setCreatingVariant] = useState(false);
  const [variantImageFile, setVariantImageFile] = useState<File | null>(null);
  const [variantImagePreview, setVariantImagePreview] = useState<string | null>(null);
  const [variantRows, setVariantRows] = useState<VariantDraftRow[]>([]);
  const [variantDraftSize, setVariantDraftSize] = useState("");
  const [variantDraftStock, setVariantDraftStock] = useState("");
  const [openColorActions, setOpenColorActions] = useState<string | null>(null);
  const [actionsAnchor, setActionsAnchor] = useState<HTMLButtonElement | null>(null);
  const [deleteColorTarget, setDeleteColorTarget] = useState<string | null>(null);
  const [deleteColorError, setDeleteColorError] = useState<string | null>(null);
  const [deletingColor, setDeletingColor] = useState(false);
  const [colorEditTarget, setColorEditTarget] = useState<string | null>(null);
  const [colorEditError, setColorEditError] = useState<string | null>(null);
  const [savingColorEdit, setSavingColorEdit] = useState(false);

  useEffect(() => {
    setVariantsState(variants);
  }, [variants]);

  const hasNestedOverlay = Boolean(showModelEditor || colorEditTarget || previewImage || deleteColorTarget ||
    stockEditorColor || editStockColor || numberEditorColor || showVariantCreator);

  useEffect(() => {
    const panel = stockPanelRef.current;
    if (!showStock || hasNestedOverlay || !panel) return;
    if (!panel.contains(document.activeElement)) panel.focus();

    function handleKey(event: KeyboardEvent) {
      if (event.defaultPrevented || !panel) return;
      if (event.key === "Escape") {
        event.preventDefault();
        setShowStock(false);
        stockTriggerRef.current?.focus();
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(panel.querySelectorAll<HTMLElement>("button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled)"))
        .filter((element) => element.tabIndex >= 0 && element.getClientRects().length > 0);
      const first = focusable[0];
      const last = focusable.at(-1);
      const current = document.activeElement;
      if (!panel.contains(current) || (event.shiftKey ? current === first || current === panel : current === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [showStock, hasNestedOverlay]);

  const groupedVariants = useMemo(() => {
    const sorted = variantsState
      .filter((variant) => variant.stock > 0)
      .sort(
      (a, b) =>
        a.color.localeCompare(b.color, "sq", { sensitivity: "base" }) ||
        a.size.localeCompare(b.size, "sq", {
          numeric: true,
          sensitivity: "base",
        }),
    );

    return sorted.reduce(
      (groups, variant) => {
        const current = groups.get(variant.color) ?? [];
        current.push(variant);
        groups.set(variant.color, current);
        return groups;
      },
      new Map<string, ProductQuickVariant[]>(),
    );
  }, [variantsState]);

  const totalStock = variantsState.reduce((sum, variant) => sum + variant.stock, 0);
  const stockTone = getStockTone(totalStock);

  const colorEditorVariants = stockEditorColor
    ? groupedVariants.get(stockEditorColor) ?? []
    : [];
  const colorVariantsForEdit = editStockColor
    ? variantsState.filter((variant) => variant.color === editStockColor &&
        (variant.stock > 0 || Object.hasOwn(editStockInputs, variant.id)))
    : [];
  const colorVariantsForNewNumber = numberEditorColor
    ? groupedVariants.get(numberEditorColor) ?? []
    : [];
  const variantsForColorEdit = useMemo(() => variantsState.filter((variant) => variant.color === colorEditTarget)
    .sort((a, b) => a.size.localeCompare(b.size, "sq", { numeric: true })), [variantsState, colorEditTarget]);
  const imageForColorEdit = variantsForColorEdit.find((variant) => variant.imagePath)?.imagePath;

  function openStockEditor(color: string, variantsToEdit: ProductQuickVariant[]) {
    setOpenColorActions(null);
    setEditStockColor(color);
    setEditStockSnapshot(Object.fromEntries(variantsToEdit.map(({ id, stock }) => [id, stock])));
    setEditStockInputs(Object.fromEntries(variantsToEdit.map(({ id, stock }) => [id, String(stock)])));
    setEditStockError(null);
  }

  const totalAddedForColor = colorEditorVariants.reduce((sum, variant) => {
    const parsed = Number(stockInputs[variant.id] ?? 0);
    return sum + (parsed > 0 ? parsed : 0);
  }, 0);

  const availableColors = useMemo(
    () => Array.from(groupedVariants.keys()).sort((a, b) => a.localeCompare(b, "sq")),
    [groupedVariants],
  );
  const normalizedVariantColor = variantColor.trim().toLowerCase();
  const existingVariantColor =
    availableColors.find(
      (color) => color.trim().toLowerCase() === normalizedVariantColor,
    ) ?? null;

  useEffect(() => {
    if (!successToast) {
      return;
    }

    const timer = window.setTimeout(() => {
      setSuccessToast(null);
    }, 3500);

    return () => window.clearTimeout(timer);
  }, [successToast]);

  useEffect(() => {
    return () => {
      if (variantImagePreview) {
        URL.revokeObjectURL(variantImagePreview);
      }
    };
  }, [variantImagePreview]);

  function resetVariantCreator() {
    setShowVariantCreator(false);
    setVariantColor("");
    setVariantPrice("");
    setVariantRows([]);
    setVariantDraftSize("");
    setVariantDraftStock("");
    setVariantError(null);
    setVariantImageFile(null);
    if (variantImagePreview) {
      URL.revokeObjectURL(variantImagePreview);
    }
    setVariantImagePreview(null);
  }

  function addVariantRow() {
    const size = variantDraftSize.trim();
    const stock = Number(variantDraftStock);

    if (!size || !Number.isInteger(stock) || stock < 0) {
      setVariantError("Ploteso numrin dhe sasine para se ta shtosh.");
      return;
    }

    const normalizedSize = size.toLowerCase();
    const alreadyAdded = variantRows.some(
      (row) => row.size.trim().toLowerCase() === normalizedSize,
    );
    const alreadyExists = variantsState.some(
      (variant) =>
        variant.color.trim().toLowerCase() === normalizedVariantColor &&
        variant.size.trim().toLowerCase() === normalizedSize,
    );

    if (alreadyAdded || alreadyExists) {
      setVariantError(`Numri ${size} ekziston tashme per kete ngjyre.`);
      return;
    }

    setVariantRows((current) => [
      ...current,
      {
        id: Date.now() + current.length,
        size,
        stock: String(stock),
      },
    ]);
    const parsedSize = Number(size);
    setVariantDraftSize(
      Number.isFinite(parsedSize) && size !== ""
        ? String(parsedSize + 1)
        : "",
    );
    setVariantDraftStock("");
    setVariantError(null);
  }

  async function saveQuickStock() {
    const updates = Object.entries(stockInputs)
      .map(([variantId, quantity]) => ({
        variantId: Number(variantId),
        quantity: Number(quantity),
      }))
      .filter(
        (item) =>
          Number.isInteger(item.variantId) &&
          item.variantId > 0 &&
          Number.isInteger(item.quantity) &&
          item.quantity > 0,
      );

    if (updates.length === 0) {
      setStockError("Shkruaj te pakten nje sasi per ta ruajtur.");
      return;
    }

    setSavingStock(true);
    setStockError(null);

    try {
      const response = await fetch("/api/variants/quick-stock", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          productId,
          warehouseId: selectedWarehouseId,
          reason: stockReason,
          submissionId: quickReceiptId.current,
          updates,
        }),
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as
          | { error?: string }
          | null;
        setStockError(data?.error ?? "Ruajtja e stokut deshtoi.");
        return;
      }

      const updateMap = new Map(
        updates.map((item) => [item.variantId, item.quantity]),
      );

      setVariantsState((current) =>
        current.map((variant) => ({
          ...variant,
          stock: variant.stock + (updateMap.get(variant.id) ?? 0),
        })),
      );
      setStockInputs({});
      setStockEditorColor(null);
      setSuccessToast("Stoku u perditesua.");
      router.refresh();
    } catch {
      setStockError("Ruajtja e stokut deshtoi.");
    } finally {
      setSavingStock(false);
    }
  }

  async function saveEditedStock() {
    if (!selectedWarehouseId) {
      setEditStockError("Zgjidh depon para ndryshimit te stokut.");
      return;
    }
    if (colorVariantsForEdit.some(({ id }) => !editStockInputs[id]?.trim())) {
      setEditStockError("Ploteso sasine per secilin numer. Shkruaj 0 per stok bosh.");
      return;
    }
    const updates = colorVariantsForEdit
      .map((variant) => ({
        variantId: variant.id,
        currentStock: editStockSnapshot[variant.id],
        nextStock: Number(editStockInputs[variant.id]),
      }));
    if (updates.some(({ nextStock }) => !Number.isSafeInteger(nextStock) || nextStock < 0)) {
      setEditStockError("Sasia duhet te jete numer i plote nga zero e lart.");
      return;
    }
    const changes = updates.filter(({ currentStock, nextStock }) => currentStock !== nextStock);

    if (changes.length === 0) {
      setEditStockError("Ndrysho te pakten nje stok per ta ruajtur.");
      return;
    }

    setSavingEditStock(true);
    setEditStockError(null);

    try {
      const response = await fetch("/api/variants/quick-set-stock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId,
          warehouseId: selectedWarehouseId,
          updates: changes.map(({ variantId, currentStock, nextStock }) => ({
            variantId, expectedStock: currentStock, stock: nextStock,
          })),
        }),
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as
          | { error?: string }
          | null;
        setEditStockError(data?.error ?? "Ndryshimi i stokut deshtoi.");
        return;
      }

      const updateMap = new Map(
        changes.map((item) => [item.variantId, item.nextStock]),
      );

      setVariantsState((current) =>
        current.map((variant) => ({
          ...variant,
          stock: updateMap.get(variant.id) ?? variant.stock,
        })),
      );
      setEditStockColor(null);
      setEditStockInputs({});
      setSuccessToast("Stoku u ndryshua.");
      router.refresh();
    } catch {
      setEditStockError("Ndryshimi i stokut deshtoi.");
    } finally {
      setSavingEditStock(false);
    }
  }

  async function saveNewNumber() {
    const size = newSize.trim();
    const stock = Number(newStock);

    if (!numberEditorColor || !size || !Number.isInteger(stock) || stock < 0) {
      setCreateError("Ploteso numrin dhe sasine.");
      return;
    }

    setCreatingNumber(true);
    setCreateError(null);

    try {
      const response = await fetch("/api/variants/quick-create", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          productId,
          warehouseId: selectedWarehouseId,
          color: numberEditorColor,
          reuseExisting: true,
          size,
          stock,
        }),
      });

      const data = (await response.json().catch(() => null)) as
        | { error?: string; variant?: ProductQuickVariant }
        | null;

      if (!response.ok || !data?.variant) {
        setCreateError(data?.error ?? "Krijimi i numrit deshtoi.");
        return;
      }

      const createdVariant = data.variant;
      setVariantsState((current) => [
        ...current.filter((variant) => variant.id !== createdVariant.id),
        createdVariant,
      ]);
      setNumberEditorColor(null);
      setNewSize("");
      setNewStock("");
      setSuccessToast("Numri i ri u shtua.");
      router.refresh();
    } catch {
      setCreateError("Krijimi i numrit deshtoi.");
    } finally {
      setCreatingNumber(false);
    }
  }

  async function saveNewVariant() {
    const color = variantColor.trim();
    if (!color) {
      setVariantError("Ploteso ngjyren.");
      return;
    }

    if (existingVariantColor) {
      setVariantError("Kjo ngjyre ekziston tashme. Perdor Shto numer.");
      return;
    }

    const parsedPrice = Number(variantPrice);

    if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
      setVariantError("Jep cmimin per ngjyre te re.");
      return;
    }

    const pendingRows = [...variantRows];
    if (variantDraftSize.trim() || variantDraftStock.trim()) {
      pendingRows.push({
        id: Date.now() + pendingRows.length,
        size: variantDraftSize.trim(),
        stock: variantDraftStock.trim(),
      });
    }

    const cleanedRows = pendingRows
      .map((row) => ({
        size: row.size.trim(),
        stock: Number(row.stock),
      }))
      .filter((row) => row.size || row.stock || row.stock === 0);

    if (cleanedRows.length === 0) {
      setVariantError("Shto te pakten nje numer.");
      return;
    }

    const invalidRow = cleanedRows.find(
      (row) => !row.size || !Number.isInteger(row.stock) || row.stock < 0,
    );

    if (invalidRow) {
      setVariantError("Ploteso numrin dhe sasine per cdo rresht.");
      return;
    }

    const seenSizes = new Set<string>();
    for (const row of cleanedRows) {
      const normalizedSize = row.size.toLowerCase();
      if (seenSizes.has(normalizedSize)) {
        setVariantError(`Numri ${row.size} eshte shkruar me shume se nje here.`);
        return;
      }
      seenSizes.add(normalizedSize);
    }

    setCreatingVariant(true);
    setVariantError(null);

    try {
      const createdVariants: ProductQuickVariant[] = [];

      for (const [index, row] of cleanedRows.entries()) {
        const formData = new FormData();
        formData.append("productId", String(productId));
        if (selectedWarehouseId) {
          formData.append("warehouseId", String(selectedWarehouseId));
        }
        formData.append("color", color);
        formData.append("size", row.size);
        formData.append("stock", String(row.stock));
        formData.append("price", String(parsedPrice));

        if (index === 0 && variantImageFile) {
          formData.append("image", variantImageFile);
        }

        const response = await fetch("/api/variants/quick-create", {
          method: "POST",
          body: formData,
        });

        const data = (await response.json().catch(() => null)) as
          | { error?: string; variant?: ProductQuickVariant }
          | null;

        if (!response.ok || !data?.variant) {
          setVariantError(data?.error ?? "Krijimi i variantit deshtoi.");
          setCreatingVariant(false);
          return;
        }

        createdVariants.push(data.variant);
      }

      setVariantsState((current) => [...current, ...createdVariants]);
      resetVariantCreator();
      setSuccessToast("Variantet e reja u shtuan.");
      router.refresh();
    } catch {
      setVariantError("Krijimi i variantit deshtoi.");
    } finally {
      setCreatingVariant(false);
    }
  }

  function openModelEditor() {
    const prices = optimisticModelPrice?.source === modelPrices
      ? [optimisticModelPrice.price]
      : modelPrices;
    setModelEditInitial({ name: productName, prices });
    setModelNameDraft(productName);
    setModelPriceDraft(prices.length === 1 ? prices[0].toFixed(2) : "");
    setModelEditError(null);
    setShowModelEditor(true);
  }

  async function saveModelEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingModelEdit || !canSaveModel) return;
    setSavingModelEdit(true);
    setModelEditError(null);
    try {
      const response = await fetch("/api/products/rename", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId,
          name: modelNameDraft.trim(),
          previousName: modelEditInitial.name,
          price: modelPriceChanged ? modelPrice : null,
        }),
      });
      const result = await response.json() as { name?: string; price?: number | null; error?: string };
      if (!response.ok || !result.name) {
        setModelEditError(result.error ?? "Emri nuk u ruajt.");
        return;
      }
      setOptimisticName({ previous: initialProductName, next: result.name });
      if (typeof result.price === "number") {
        setOptimisticModelPrice({ source: modelPrices, price: result.price });
        setVariantsState((current) => current.map((variant) => ({ ...variant, price: result.price ?? variant.price })));
      }
      setShowModelEditor(false);
      setSuccessToast("Ndryshimet e modelit u ruajtën.");
      router.refresh();
    } catch {
      setModelEditError("Emri nuk u ruajt. Provo përsëri.");
    } finally {
      setSavingModelEdit(false);
    }
  }

  async function saveColorEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!colorEditTarget || savingColorEdit) return;
    const formData = getEditFormData(event.currentTarget);
    formData.set("productId", String(productId));
    formData.set("source", colorEditTarget);
    setSavingColorEdit(true);
    setColorEditError(null);
    try {
      const response = await fetch("/api/variants/edit-color", { method: "POST", body: formData });
      const result = await response.json() as { error?: string; variantIds?: number[]; color?: string; imagePath?: string | null; price?: number | null };
      if (!response.ok || !result.variantIds || typeof result.color !== "string") {
        setColorEditError(result.error ?? "Ndryshimet nuk u ruajtën.");
        return;
      }
      const ids = new Set(result.variantIds);
      const color = result.color;
      setVariantsState((current) => current.map((variant) => ids.has(variant.id)
        ? { ...variant, color, imagePath: result.imagePath ?? variant.imagePath, price: result.price ?? variant.price }
        : variant));
      setColorEditTarget(null);
      setSuccessToast("Ndryshimet e ngjyrës u ruajtën.");
      router.refresh();
    } catch {
      setColorEditError("Ndryshimet nuk u ruajtën. Provo përsëri.");
    } finally {
      setSavingColorEdit(false);
    }
  }

  async function deleteColorGroup() {
    if (!deleteColorTarget) {
      return;
    }

    setDeletingColor(true);
    setDeleteColorError(null);

    try {
      const response = await fetch("/api/variants/delete-color", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          productId,
          color: deleteColorTarget,
        }),
      });

      const data = (await response.json().catch(() => null)) as
        | {
            error?: string;
            archivedVariantIds?: number[];
          }
        | null;

      if (!response.ok || !data?.archivedVariantIds) {
        setDeleteColorError(data?.error ?? "Arkivimi i ngjyres deshtoi.");
        return;
      }

      const deletedIds = new Set(data.archivedVariantIds);
      setVariantsState((current) =>
        current.filter((variant) => !deletedIds.has(variant.id)),
      );
      setDeleteColorTarget(null);
      setSuccessToast("Ngjyra u arkivua.");
      router.refresh();
    } catch {
      setDeleteColorError("Arkivimi i ngjyres deshtoi.");
    } finally {
      setDeletingColor(false);
    }
  }

  return (
    <>
      {showImageButton ? (
        <button
          type="button"
          onClick={() =>
            imagePath
              ? setPreviewImage({
                  src: imagePath,
                  alt: productName,
                })
              : undefined
          }
          className={`relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100 ${className} ${
            imagePath ? "transition hover:border-slate-300" : ""
          }`}
          title={imagePath ? "Hap foton" : "Pa foto"}
        >
          {imagePath ? (
            <UploadedImage
              src={imagePath}
              alt={productName}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">
              IMG
            </div>
          )}
        </button>
      ) : null}

        <button
          type="button"
          ref={stockTriggerRef}
          onClick={() => setShowStock(true)}
          className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 ${stockButtonClassName}`}
          aria-label="Stoku"
          title="Stoku"
        >
          <svg
            viewBox="0 0 24 24"
            className="h-4 w-4 fill-none stroke-current stroke-[1.8]"
            aria-hidden="true"
          >
            <path d="M4 7h16" />
            <path d="M4 12h16" />
            <path d="M4 17h16" />
          </svg>
        </button>

      {successToast ? (
        <div className="fixed bottom-4 right-4 z-[120] rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700 shadow-lg">
          {successToast}
        </div>
      ) : null}

      {showStock ? (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/55 p-3 sm:p-4"
          onClick={() => { setShowStock(false); stockTriggerRef.current?.focus(); }}
        >
          <div
            ref={stockPanelRef} role="dialog" aria-modal={!hasNestedOverlay} aria-label={productName + " · Stoku"} tabIndex={-1}
            className="flex max-h-[calc(100vh-24px)] w-full max-w-3xl flex-col overflow-hidden rounded-[28px] bg-white shadow-2xl sm:max-h-[calc(100vh-32px)]"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex flex-col gap-4 border-b border-slate-100 px-4 py-4 sm:px-5 sm:py-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 sm:h-16 sm:w-16">
                  {imagePath ? (
                    <UploadedImage
                      src={imagePath}
                      alt={productName}
                      className="h-full w-full object-cover"
                    />
                  ) : null}
                </div>
                  <div className="min-w-0">
                  <p className="text-lg font-semibold leading-tight text-slate-950 [overflow-wrap:anywhere] sm:text-xl">
                    {productName}
                  </p>
                  <p className="mt-1 text-sm text-slate-500">{productBrand}</p>
                  <span
                    className={`mt-2 inline-flex rounded-full px-3 py-1 text-xs font-semibold ${stockTone.badgeClassName}`}
                  >
                    {totalStock} cope - {stockTone.label}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                {canAdjustStock ? (
                  <button
                    type="button"
                    onClick={() => {
      setShowVariantCreator(true);
      setVariantColor("");
      setVariantPrice("");
      setVariantRows([]);
      setVariantDraftSize("");
      setVariantDraftStock("");
      setVariantImageFile(null);
      if (variantImagePreview) {
        URL.revokeObjectURL(variantImagePreview);
                      }
                      setVariantImagePreview(null);
                      setVariantError(null);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 sm:px-3 sm:text-sm"
                  >
                    <IconPlus />
                    Shto variant
                  </button>
                ) : null}
                {canDeleteColor ? (
                  <button type="button" onClick={openModelEditor}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 sm:px-3 sm:text-sm">
                    <IconPencil />
                    Edito
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setShowStock(false)}
                  className="ml-auto inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-slate-500 transition hover:bg-slate-50 hover:text-slate-900 sm:ml-0"
                  aria-label="Mbyll"
                >
                  x
                </button>
              </div>
            </div>
            </div>

            <div className="space-y-4 overflow-y-auto px-4 py-4 sm:px-5 sm:py-5">
              {Array.from(groupedVariants.entries()).map(([color, colorVariants]) => {
                const colorImage =
                  colorVariants.find((variant) => variant.imagePath)?.imagePath ??
                  null;
                const colorStockTotal = colorVariants.reduce(
                  (sum, variant) => sum + variant.stock,
                  0,
                );

                return (
                  <section
                    key={color}
                    className="rounded-[24px] border border-slate-200 bg-slate-50/70 p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 flex-1 items-center gap-3 sm:gap-4">
                        <button
                          type="button"
                          onClick={() =>
                            colorImage
                              ? setPreviewImage({
                                  src: colorImage,
                                  alt: `${productName} ${color}`,
                                })
                              : undefined
                          }
                          className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white sm:h-16 sm:w-16"
                          title={colorImage ? "Hap foton" : "Pa foto"}
                        >
                          {colorImage ? (
                            <UploadedImage
                              src={colorImage}
                              alt={`${productName} ${color}`}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">
                              IMG
                            </span>
                          )}
                        </button>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex h-3 w-3 rounded-full ${getColorSwatchClass(color)}`}
                            />
                            <h3 className="text-base font-semibold text-slate-900">
                              {color}
                            </h3>
                          </div>
                          <p className="mt-1 text-xs font-medium uppercase tracking-[0.14em] text-slate-400">
                            {colorStockTotal} cope
                          </p>
                        </div>
                      </div>

                      {canAdjustStock ? (
                        <div className="relative shrink-0 self-start">
                          <button
                            type="button"
                            onClick={(event) => {
                              setActionsAnchor(event.currentTarget);
                              setOpenColorActions((current) =>
                                current === color ? null : color,
                              );
                            }}
                            aria-expanded={openColorActions === color}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
                            aria-label={`Veprimet per ${color}`}
                          >
                            <IconMore />
                          </button>

                          {openColorActions === color && actionsAnchor ? (
                            <>
                              <StockActionsPopover anchor={actionsAnchor} onClose={() => setOpenColorActions(null)}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenColorActions(null);
                                    quickReceiptId.current = crypto.randomUUID();
                                    setStockEditorColor(color);
                                    setStockInputs({});
                                    setStockReason("INCOMING_STOCK");
                                    setStockError(null);
                                  }}
                                  className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                                >
                                  <IconBox />
                                  Shto sasi
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenColorActions(null);
                                    setNumberEditorColor(color);
                                    setNewSize("");
                                    setNewStock("");
                                    setCreateError(null);
                                  }}
                                  className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                                >
                                  <IconLayers />
                                  Shto numer
                                </button>
                                {canAdjustStock ? (
                                  <button
                                    type="button"
                                    disabled={savingColorEdit}
                                    onClick={() => {
                                      setOpenColorActions(null);
                                      setColorEditTarget(color);
                                      setColorEditError(null);
                                    }}
                                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                                  >
                                    <IconPencil />
                                    Edito
                                  </button>
                                ) : null}
                                {canDeleteColor ? (
                                  <>
                                    <div className="my-1.5 h-px bg-slate-100" />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenColorActions(null);
                                        setDeleteColorTarget(color);
                                        setDeleteColorError(null);
                                      }}
                                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-medium text-rose-600 transition hover:bg-rose-50"
                                    >
                                      <span className="inline-flex h-4 w-4 items-center justify-center text-base leading-none">
                                        ×
                                      </span>
                                      Arkivo ngjyren
                                    </button>
                                  </>
                                ) : null}
                              </StockActionsPopover>

                            </>
                          ) : null}
                        </div>
                      ) : null}
                    </div>

                    <div className="mt-4 grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap">
                      {colorVariants.map((variant) => {
                        const tone =
                          variant.stock > 0 && variant.stock <= LOW_STOCK_THRESHOLD
                            ? "border-rose-200 bg-rose-50 text-rose-700"
                            : variant.stock > 0
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-slate-200 bg-slate-100 text-slate-500";

                        return (
                          <div
                            key={`${color}-${variant.size}-${variant.id}`}
                            className={`rounded-2xl border px-3 py-2.5 sm:min-w-[92px] ${tone}`}
                          >
                            <p className="text-[11px] font-semibold uppercase tracking-[0.14em]">
                              Nr {variant.size}
                            </p>
                            <p className="mt-1 text-xs font-medium">
                              {variant.stock} ne stok
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      {colorEditTarget ? (
        <div className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/60 p-3"
          onClick={() => { if (!savingColorEdit) setColorEditTarget(null); }}>
          <form key={colorEditTarget} role="dialog" aria-modal="true" aria-label="Edito ngjyrën" onSubmit={saveColorEdit}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => { if (event.key === "Escape" && !savingColorEdit) setColorEditTarget(null); }}
            className="grid max-h-[90dvh] w-full max-w-lg gap-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
            <h2 className="text-lg font-semibold text-slate-950">Edito ngjyrën</h2>
            <div className="flex items-start gap-3">
              <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                {imageForColorEdit ? <UploadedImage src={imageForColorEdit} alt={colorEditTarget} className="h-full w-full object-contain" /> : <span className="grid h-full place-items-center text-xs text-slate-500">Pa foto</span>}
              </div>
              <label className="grid min-w-0 flex-1 gap-1 text-sm font-medium text-slate-700">
                Emri i ngjyrës
                <input name="name" defaultValue={colorEditTarget} required maxLength={180} disabled={savingColorEdit}
                  className="w-full min-w-0 max-w-xs rounded-lg border border-slate-200 px-2.5 py-1 text-base sm:text-sm" />
              </label>
            </div>
            <label className="grid gap-1 text-sm font-medium text-slate-700">
              Ndrysho foton (deri në 4 MB)
              <input name="image" type="file" accept="image/*" disabled={savingColorEdit}
                className="w-full min-w-0 text-sm file:mr-2 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2" />
            </label>
            <EditPriceField variants={variantsForColorEdit} disabled={savingColorEdit} />
            <section className="rounded-xl border border-slate-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-950">Stoku sipas numrit</h3>
                <button type="button" disabled={savingColorEdit} onClick={() => openStockEditor(colorEditTarget, variantsForColorEdit)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700">
                  Edito stokun
                </button>
              </div>
              <ul className="mt-2 flex flex-wrap gap-2">
                {variantsForColorEdit.map(({ id, size, stock }) => (
                  <li key={id} className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700">
                    <strong>Nr {size}</strong> · {stock} copë
                  </li>
                ))}
              </ul>
            </section>
            {colorEditError ? <p role="alert" className="text-sm text-rose-700">{colorEditError}</p> : null}
            <div className="flex justify-end gap-2">
              <button type="button" disabled={savingColorEdit} onClick={() => setColorEditTarget(null)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">Anulo</button>
              <button type="submit" disabled={savingColorEdit} className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
                {savingColorEdit ? "Po ruhet…" : "Ruaj ndryshimet"}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {showModelEditor ? (
        <div className="fixed inset-0 z-[96] flex items-center justify-center bg-slate-950/60 p-3"
          onClick={() => { if (!savingModelEdit) setShowModelEditor(false); }}>
          <form role="dialog" aria-modal="true" aria-label="Edito modelin" onSubmit={saveModelEdit}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => { if (event.key === "Escape" && !savingModelEdit) setShowModelEditor(false); }}
            className="grid max-h-[90dvh] w-full max-w-md overflow-auto rounded-2xl bg-white shadow-2xl">
            <header className="border-b border-slate-100 px-5 py-4">
              <h2 className="text-lg font-semibold text-slate-950">Edito modelin</h2>
            </header>
            <div className="grid gap-4 px-5 py-4">
              <label className="grid gap-1.5 text-sm font-medium text-slate-700">
                Emri i modelit
                <input name="name" value={modelNameDraft} onChange={(event) => setModelNameDraft(event.target.value)} required maxLength={180} disabled={savingModelEdit}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base outline-none focus:border-slate-500 sm:text-sm" />
              </label>
              <label className="grid gap-1.5 text-sm font-medium text-slate-700">
                {modelEditInitial.prices.length > 1 ? "Çmimi i ri" : initialModelPrice !== null ? "Çmimi aktual" : "Çmimi"}
                <div className="relative w-36 max-w-full">
                  <input name="price" value={modelPriceDraft} onChange={(event) => setModelPriceDraft(event.target.value)} inputMode="decimal" maxLength={14}
                    disabled={savingModelEdit} aria-invalid={modelPrice === undefined} aria-describedby="quick-model-price-help"
                    className="w-full rounded-lg border border-slate-200 py-2 pl-3 pr-9 text-base tabular-nums outline-none focus:border-slate-500 sm:text-sm" />
                  <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-slate-500">€</span>
                </div>
                <span id="quick-model-price-help" className="text-xs font-normal text-slate-600">
                  {modelEditInitial.prices.length > 1 ? `Çmimet aktuale ${modelEditInitial.prices[0].toFixed(2)}–${modelEditInitial.prices.at(-1)?.toFixed(2)} €. ` : ""}
                  Ndryshimi zbatohet për të gjitha ngjyrat dhe numrat.
                </span>
              </label>
              {modelPrice === undefined || modelEditError ? <p role="alert" className="text-sm text-rose-700">{modelPrice === undefined ? invalidPriceMessage : modelEditError}</p> : null}
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 px-5 py-3">
              <button type="button" disabled={savingModelEdit} onClick={() => setShowModelEditor(false)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50">Anulo</button>
              <button type="submit" disabled={savingModelEdit || !canSaveModel} className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white enabled:hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45">
                {savingModelEdit ? "Po ruhet…" : "Ruaj ndryshimet"}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {previewImage ? (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/80 p-4"
          onClick={() => setPreviewImage(null)}
        >
          <div
            className="relative max-h-[90vh] w-full max-w-3xl overflow-hidden rounded-[28px] bg-white p-3 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setPreviewImage(null)}
              className="absolute right-4 top-4 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full bg-slate-950/75 text-white transition hover:bg-slate-950"
              aria-label="Mbyll foton"
            >
              x
            </button>
            <div className="overflow-hidden rounded-[22px]">
              <UploadedImage
                src={previewImage.src}
                alt={previewImage.alt}
                className="h-auto max-h-[80vh] w-full object-contain bg-slate-50"
              />
            </div>
          </div>
        </div>
      ) : null}

      {deleteColorTarget ? (
        <div
          className="fixed inset-0 z-[96] flex items-center justify-center bg-slate-950/65 p-4"
          onClick={() => {
            if (!deletingColor) {
              setDeleteColorTarget(null);
              setDeleteColorError(null);
            }
          }}
        >
          <div
            className={`${modalCardClass()} max-w-md`}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-950">
                  Arkivo ngjyren
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  Kjo do arkivoje ngjyren <span className="font-semibold text-slate-900">{deleteColorTarget}</span> dhe te gjithe numrat e saj.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!deletingColor) {
                    setDeleteColorTarget(null);
                    setDeleteColorError(null);
                  }
                }}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-slate-500 transition hover:bg-slate-50 hover:text-slate-900"
                aria-label="Mbyll"
              >
                x
              </button>
            </div>

            {deleteColorError ? (
              <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {deleteColorError}
              </div>
            ) : null}

            <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => {
                  if (!deletingColor) {
                    setDeleteColorTarget(null);
                    setDeleteColorError(null);
                  }
                }}
                className="inline-flex items-center justify-center rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                disabled={deletingColor}
              >
                Anulo
              </button>
              <button
                type="button"
                onClick={() => void deleteColorGroup()}
                className="inline-flex items-center justify-center rounded-2xl bg-rose-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-60"
                disabled={deletingColor}
              >
                {deletingColor ? "Duke arkivuar..." : "Arkivo ngjyren"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {stockEditorColor ? (
        <div
          className="fixed inset-0 z-[96] flex items-center justify-center bg-slate-950/65 p-3 sm:p-4"
          onClick={() => {
            if (!savingStock) {
              setStockEditorColor(null);
              setStockError(null);
            }
          }}
        >
          <div
            className={`${modalCardClass()} max-h-[calc(100vh-24px)] max-w-xl overflow-hidden p-0 sm:max-h-[calc(100vh-32px)]`}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex max-h-[calc(100vh-24px)] flex-col sm:max-h-[calc(100vh-32px)]">
            <div className="flex items-start justify-between gap-4 px-5 pb-0 pt-5">
              <div>
                <h3 className="text-lg font-semibold text-slate-950">
                  Shto sasi - {stockEditorColor}
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  Zgjidh arsyen dhe vendos sa pale po shtohen per secilin numer.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!savingStock) {
                    setStockEditorColor(null);
                    setStockError(null);
                  }
                }}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-slate-500 transition hover:bg-slate-50 hover:text-slate-900"
                aria-label="Mbyll"
              >
                x
              </button>
            </div>

            <div className="mt-5 flex-1 overflow-y-auto px-5 pb-4">
            <div className="rounded-[24px] border border-slate-200 bg-slate-50/80 p-3">
              <div className="mb-3 grid gap-3 rounded-2xl bg-white px-4 py-3 sm:grid-cols-[1fr_auto] sm:items-center">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">
                    Ngjyra
                  </p>
                  <p className="mt-1 flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <span
                      className={`inline-flex h-3 w-3 rounded-full ${getColorSwatchClass(
                        stockEditorColor,
                      )}`}
                    />
                    {stockEditorColor}
                  </p>
                </div>
                <div className="text-left sm:text-right">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">
                    Po shtohen
                  </p>
                  <p className="mt-1 text-sm font-semibold text-emerald-700">
                    +{totalAddedForColor}
                  </p>
                </div>
              </div>

              <label className="mb-3 block space-y-2">
                <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
                  Arsyeja
                </span>
                <select
                  value={stockReason}
                  onChange={(event) => setStockReason(event.target.value as StockReason)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-100"
                >
                  <option value="INCOMING_STOCK">Hyrje stoku</option>
                  <option value="CUSTOMER_RETURN">Kthim klienti</option>
                </select>
              </label>

              <div className="space-y-3">
                {colorEditorVariants.map((variant) => (
                  <div
                    key={`edit-${variant.id}-${variant.size}`}
                    className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 sm:grid-cols-[minmax(0,1fr)_140px] sm:items-center"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900">
                          Nr {variant.size}
                        </p>
                        <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600">
                          {variant.stock} ne stok
                        </span>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400 sm:text-right">
                        Sasia
                      </p>
                      <input
                        type="number"
                        min="0"
                        inputMode="numeric"
                        value={stockInputs[variant.id] ?? ""}
                        onChange={(event) =>
                          setStockInputs((current) => ({
                            ...current,
                            [variant.id]: event.target.value,
                          }))
                        }
                        placeholder="0"
                        className={stockNumberInputClass}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
            </div>

            {stockError ? (
              <div className="mx-5 mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {stockError}
              </div>
            ) : null}

            <div className="mt-5 flex flex-col-reverse gap-3 border-t border-slate-100 bg-white px-5 pb-5 pt-4 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => {
                  if (!savingStock) {
                    setStockEditorColor(null);
                    setStockError(null);
                  }
                }}
                className="inline-flex items-center justify-center rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                disabled={savingStock}
              >
                Anulo
              </button>
              <button
                type="button"
                onClick={() => void saveQuickStock()}
                className="inline-flex items-center justify-center rounded-2xl bg-slate-950 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                disabled={savingStock}
              >
                {!savingStock ? <IconCheck /> : null}
                {savingStock ? "Duke ruajtur..." : "Ruaj"}
              </button>
            </div>
            </div>
          </div>
        </div>
      ) : null}

      {editStockColor ? (
        <div
          className="fixed inset-0 z-[96] flex items-center justify-center bg-slate-950/65 p-3 sm:p-4"
          onClick={() => {
            if (!savingEditStock) {
              setEditStockColor(null);
              setEditStockError(null);
            }
          }}
        >
          <div
            className={`${modalCardClass()} max-h-[calc(100vh-24px)] max-w-xl overflow-hidden p-0 sm:max-h-[calc(100vh-32px)]`}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex max-h-[calc(100vh-24px)] flex-col sm:max-h-[calc(100vh-32px)]">
            <div className="flex items-start justify-between gap-4 px-5 pb-0 pt-5">
              <div>
                <h3 className="text-lg font-semibold text-slate-950">
                  Edito stokun - {editStockColor}
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  Shkruaj stokun final per secilin numer te kesaj ngjyre.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!savingEditStock) {
                    setEditStockColor(null);
                    setEditStockError(null);
                  }
                }}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-slate-500 transition hover:bg-slate-50 hover:text-slate-900"
                aria-label="Mbyll"
              >
                x
              </button>
            </div>

            <div className="mt-5 flex-1 overflow-y-auto px-5 pb-4">
            <div className="rounded-[24px] border border-slate-200 bg-slate-50/80 p-3">
              <div className="space-y-3">
                {colorVariantsForEdit.map((variant) => (
                  <div
                    key={`set-${variant.id}`}
                    className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 sm:grid-cols-[minmax(0,1fr)_140px] sm:items-center"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900">
                          Nr {variant.size}
                        </p>
                        <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600">
                          aktual: {variant.stock}
                        </span>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400 sm:text-right">
                        Numri final
                      </p>
                      <input
                        type="number"
                        min="0"
                        inputMode="numeric"
                        value={editStockInputs[variant.id] ?? ""}
                        onChange={(event) =>
                          setEditStockInputs((current) => ({
                            ...current,
                            [variant.id]: event.target.value,
                          }))
                        }
                        className={stockNumberInputClass}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
            </div>

            {editStockError ? (
              <div className="mx-5 mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {editStockError}
              </div>
            ) : null}

            <div className="mt-5 flex flex-col-reverse gap-3 border-t border-slate-100 bg-white px-5 pb-5 pt-4 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => {
                  if (!savingEditStock) {
                    setEditStockColor(null);
                    setEditStockError(null);
                  }
                }}
                className="inline-flex items-center justify-center rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                disabled={savingEditStock}
              >
                Anulo
              </button>
              <button
                type="button"
                onClick={() => void saveEditedStock()}
                className="inline-flex items-center justify-center rounded-2xl bg-slate-950 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                disabled={savingEditStock}
              >
                {!savingEditStock ? <IconCheck /> : null}
                {savingEditStock ? "Duke ruajtur..." : "Ruaj stokun"}
              </button>
            </div>
            </div>
          </div>
        </div>
      ) : null}

      {numberEditorColor ? (
        <div
          className="fixed inset-0 z-[96] flex items-center justify-center bg-slate-950/65 p-3 sm:p-4"
          onClick={() => {
            if (!creatingNumber) {
              setNumberEditorColor(null);
              setCreateError(null);
            }
          }}
        >
          <div
            className={`${modalCardClass()} max-h-[calc(100vh-24px)] max-w-xl overflow-hidden p-0 sm:max-h-[calc(100vh-32px)]`}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex max-h-[calc(100vh-24px)] flex-col sm:max-h-[calc(100vh-32px)]">
            <div className="flex items-start justify-between gap-4 px-5 pb-0 pt-5">
              <div>
                <h3 className="text-lg font-semibold text-slate-950">
                  Shto numer - {numberEditorColor}
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  Krijo numer te ri brenda kesaj ngjyre. Cmimi merret automatikisht.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!creatingNumber) {
                    setNumberEditorColor(null);
                    setCreateError(null);
                  }
                }}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-slate-500 transition hover:bg-slate-50 hover:text-slate-900"
                aria-label="Mbyll"
              >
                x
              </button>
            </div>

            <div className="mt-5 flex-1 overflow-y-auto px-5 pb-4">
            <div className="rounded-[24px] border border-slate-200 bg-slate-50/80 p-4">
              <div className="mb-4 flex items-center justify-between rounded-2xl bg-white px-4 py-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">
                    Ngjyra
                  </p>
                  <p className="mt-1 flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <span
                      className={`inline-flex h-3 w-3 rounded-full ${getColorSwatchClass(
                        numberEditorColor,
                      )}`}
                    />
                    {numberEditorColor}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">
                    Variante ekzistuese
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">
                    {colorVariantsForNewNumber.length}
                  </p>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="space-y-2">
                  <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
                    Numri
                  </span>
                  <input
                    type="text"
                    value={newSize}
                    onChange={(event) => setNewSize(event.target.value)}
                    placeholder="44"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-100"
                  />
                </label>

                <label className="space-y-2">
                  <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
                    Sasia
                  </span>
                  <input
                    type="number"
                    min="0"
                    inputMode="numeric"
                    value={newStock}
                    onChange={(event) => setNewStock(event.target.value)}
                    placeholder="0"
                    className={stockNumberInputClass.replace(
                      "text-right ",
                      "",
                    )}
                  />
                </label>
              </div>

              {colorVariantsForNewNumber.length > 0 ? (
                <div className="mt-4 rounded-2xl border border-dashed border-slate-200 bg-white px-4 py-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">
                    Numrat ekzistues
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {colorVariantsForNewNumber.map((variant) => (
                      <span
                        key={`existing-${variant.id}`}
                        className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600"
                      >
                        Nr {variant.size}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
            </div>

            {createError ? (
              <div className="mx-5 mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {createError}
              </div>
            ) : null}

            <div className="mt-5 flex flex-col-reverse gap-3 border-t border-slate-100 bg-white px-5 pb-5 pt-4 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => {
                  if (!creatingNumber) {
                    setNumberEditorColor(null);
                    setCreateError(null);
                  }
                }}
                className="inline-flex items-center justify-center rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                disabled={creatingNumber}
              >
                Anulo
              </button>
              <button
                type="button"
                onClick={() => void saveNewNumber()}
                className="inline-flex items-center justify-center rounded-2xl bg-slate-950 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                disabled={creatingNumber}
              >
                {!creatingNumber ? <IconCheck /> : null}
                {creatingNumber ? "Duke ruajtur..." : "Ruaj numerin"}
              </button>
            </div>
            </div>
          </div>
        </div>
      ) : null}

      {showVariantCreator ? (
        <div
          className="fixed inset-0 z-[96] flex items-center justify-center bg-slate-950/65 p-3 sm:p-4"
          onClick={() => {
            if (!creatingVariant) {
              resetVariantCreator();
            }
          }}
        >
          <div
            className={`${modalCardClass()} max-h-[calc(100vh-24px)] max-w-3xl overflow-hidden p-0 sm:max-h-[calc(100vh-32px)]`}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex max-h-[calc(100vh-24px)] flex-col sm:max-h-[calc(100vh-32px)]">
            <div className="flex items-start justify-between gap-4 px-5 pb-0 pt-5">
              <div>
                <h3 className="text-lg font-semibold text-slate-950">
                  Shto variant
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  Krijo ngjyre te re dhe shto disa numra ne nje hap.
                </p>
                {availableColors.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {availableColors.map((color) => (
                      <span
                        key={`variant-color-${color}`}
                        className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-medium text-slate-600"
                      >
                        <span
                          className={`inline-flex h-2.5 w-2.5 rounded-full ${getColorSwatchClass(
                            color,
                          )}`}
                        />
                        {color}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!creatingVariant) {
                    resetVariantCreator();
                  }
                }}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 text-slate-500 transition hover:bg-slate-50 hover:text-slate-900"
                aria-label="Mbyll"
              >
                x
              </button>
            </div>

            <div className="mt-5 flex-1 overflow-y-auto px-5 pb-4">
            <div className="rounded-[24px] border border-slate-200 bg-slate-50/80 p-4">
              <div className="grid items-start gap-4 lg:grid-cols-[132px_minmax(0,1fr)]">
                <div className="self-start rounded-2xl border border-slate-200 bg-white p-3">
                  <button
                    type="button"
                    onClick={() =>
                      variantImagePreview
                        ? setPreviewImage({
                            src: variantImagePreview,
                            alt: `${productName} ${variantColor || "variant"}`,
                          })
                        : undefined
                    }
                    className="flex h-[92px] w-full items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-50"
                    title={variantImagePreview ? "Hap foton" : "Pa foto"}
                  >
                    {variantImagePreview ? (
                      <UploadedImage
                        src={variantImagePreview}
                        alt={`${productName} ${variantColor || "variant"}`}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">
                        IMG
                      </span>
                    )}
                  </button>
                  <input
                    id="quick-variant-image"
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/avif"
                    onChange={(event) => {
                      const file = event.target.files?.[0] ?? null;

                      if (variantImagePreview) {
                        URL.revokeObjectURL(variantImagePreview);
                      }

                      if (!file) {
                        setVariantImageFile(null);
                        setVariantImagePreview(null);
                        return;
                      }

                      setVariantImageFile(file);
                      setVariantImagePreview(URL.createObjectURL(file));
                    }}
                    className="hidden"
                  />
                  <label
                    htmlFor="quick-variant-image"
                    className="mt-2 inline-flex w-full cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-slate-950 px-2.5 py-2 text-[11px] font-medium text-white transition hover:bg-slate-800"
                  >
                    Choose file
                  </label>
                </div>

                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="space-y-2">
                      <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
                        Ngjyra e re
                      </span>
                      <input
                        type="text"
                        value={variantColor}
                        onChange={(event) => setVariantColor(event.target.value)}
                        placeholder="Blue"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-100"
                      />
                    </label>

                    <label className="space-y-2">
                      <span className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
                        Cmimi
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={variantPrice}
                        onChange={(event) => setVariantPrice(event.target.value)}
                        placeholder="0"
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-100"
                      />
                    </label>
                  </div>

                  {existingVariantColor ? (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-700">
                      Kjo ngjyre ekziston tashme. Perdor `Shto numer`.
                    </div>
                  ) : null}

                  <div className="rounded-2xl border border-slate-200 bg-white p-4">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
                        Numrat
                      </p>
                    </div>

                    <div className="mt-3 grid gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-2.5 grid-cols-[minmax(0,1fr)_88px_auto] sm:grid-cols-[minmax(0,1fr)_96px_auto]">
                      <label className="space-y-2">
                        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                          Numri
                        </span>
                        <input
                          type="text"
                          value={variantDraftSize}
                          onChange={(event) => setVariantDraftSize(event.target.value)}
                          placeholder="44"
                          className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-100"
                        />
                      </label>
                      <label className="space-y-2">
                        <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                          Sasia
                        </span>
                        <input
                          type="number"
                          min="0"
                          value={variantDraftStock}
                          onChange={(event) => setVariantDraftStock(event.target.value)}
                          placeholder="0"
                          className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 outline-none transition focus:border-slate-900 focus:ring-4 focus:ring-slate-100"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={addVariantRow}
                        className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50 self-end"
                      >
                        <IconPlus />
                        Shto
                      </button>
                    </div>

                    {variantRows.length > 0 ? (
                      <div className="mt-4 rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-3">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                          Numrat qe po shtohen
                        </p>
                        <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                          {variantRows.map((row) => (
                            <div
                              key={row.id}
                              className="inline-flex min-w-0 items-center justify-between gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 sm:max-w-full sm:justify-start"
                            >
                              <span className="text-sm font-semibold text-slate-900">
                                Nr {row.size}
                              </span>
                              <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                                {row.stock} cope
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setVariantRows((current) =>
                                    current.filter((item) => item.id !== row.id),
                                  )
                                }
                                className="inline-flex items-center justify-center rounded-full border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-600 transition hover:bg-slate-50"
                              >
                                Hiq
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
            </div>

            {variantError ? (
              <div className="mx-5 mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {variantError}
              </div>
            ) : null}

            <div className="mt-5 flex flex-col-reverse gap-3 border-t border-slate-100 bg-white px-5 pb-5 pt-4 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => {
                  if (!creatingVariant) {
                    resetVariantCreator();
                  }
                }}
                className="inline-flex items-center justify-center rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
                disabled={creatingVariant}
              >
                Anulo
              </button>
              <button
                type="button"
                onClick={() => void saveNewVariant()}
                className="inline-flex items-center justify-center rounded-2xl bg-slate-950 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                disabled={creatingVariant}
              >
                {!creatingVariant ? <IconCheck /> : null}
                {creatingVariant ? "Duke ruajtur..." : "Ruaj variantin"}
              </button>
            </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
