"use client";

import { useActionState, useRef, useState } from "react";
import Image from "next/image";
import { saveOnlineStore, uploadBanner } from "./actions";
import { HomeCollectionsPanel } from "./home-collections-panel";
import type { HomeCollections } from "./home-collections";
import { OffersPanel } from "./offers-panel";
import type { OfferSettings } from "./offers";
import { brandDestination, type StoreBanner } from "./banners";

type Color = { key: string; label: string; image: string | null; stock: Record<number, number>; onlineStock: number; inStockPriceCents: number | null; eligible: boolean; priceCents: number };
type Product = { id: number; name: string; brand: string; colors: Color[]; priceCents: number };
type Props = {
  products: Product[];
  warehouses: { id: number; name: string }[];
  initial: { collections: HomeCollections; name: string; phone: string; warehouseId?: number; published: number[]; colors: Record<string, string[]>; featured: number[]; banners: StoreBanner[]; offerSettings: OfferSettings };
};

const field = "min-h-10 w-full rounded-lg bg-neutral-100 px-3 text-sm text-neutral-950 focus:outline-2 focus:outline-neutral-900";
const control = "min-h-9 rounded-lg px-3 text-sm font-medium hover:bg-neutral-100 disabled:opacity-40";
const primary = "min-h-10 rounded-lg bg-neutral-950 px-4 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-40";
const tabs = [{ id: "products", label: "Produktet" }, { id: "collections", label: "Koleksionet" }, { id: "offers", label: "Ofertat" }, { id: "banners", label: "Bannerët" }, { id: "settings", label: "Cilësimet" }] as const;

function Switch({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: () => void; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={onChange} disabled={disabled}
    className={`relative h-6 w-10 shrink-0 rounded-full transition-colors disabled:opacity-40 ${checked ? "bg-neutral-900" : "bg-neutral-200"}`}>
    <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow-sm transition-transform ${checked ? "left-0.5 translate-x-4" : "left-0.5"}`} />
  </button>;
}

function isCloudinary(url: string | null): url is string {
  return !!url && url.startsWith("https://res.cloudinary.com/");
}

function BrandFilters({ brands, selected, onSelect }: {
  brands: string[];
  selected: string;
  onSelect: (brand: string) => void;
}) {
  const row = useRef<HTMLDivElement>(null);
  const brandButtons = useRef(new Map<string, HTMLButtonElement>());

  function selectBrand(brand: string) {
    onSelect(brand);
    const list = row.current;
    const button = brandButtons.current.get(brand);
    if (list && button) {
      const viewport = list.getBoundingClientRect();
      const bounds = button.getBoundingClientRect();
      if (bounds.left < viewport.left || bounds.right > viewport.right) {
        list.scrollBy({ left: bounds.left - viewport.left, behavior: "smooth" });
      }
    }
  }

  return (
    <div className="mb-4">
      <div className="flex items-center gap-2">
        <button type="button" aria-label="Markat majtas" className={control + " hidden shrink-0 md:inline-flex"}
          onClick={() => row.current?.scrollBy({ left: -row.current.clientWidth, behavior: "smooth" })}>
          <span aria-hidden="true">‹</span>
        </button>
        <div ref={row} role="group" aria-label="Filtro sipas markës"
          className="flex min-w-0 flex-1 gap-2 overflow-x-auto p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {["", ...brands].map((brand) => (
            <button key={brand} type="button" aria-pressed={selected === brand}
              ref={(button) => {
                if (button) brandButtons.current.set(brand, button);
                else brandButtons.current.delete(brand);
              }}
              onClick={() => selectBrand(brand)}
              className={`shrink-0 whitespace-nowrap rounded-full px-3 py-2 text-sm font-medium ${selected === brand ? "bg-neutral-950 text-white" : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"}`}
            >
              {brand || "Të gjitha"}
            </button>
          ))}
        </div>
        <button type="button" aria-label="Markat djathtas" className={control + " hidden shrink-0 md:inline-flex"}
          onClick={() => row.current?.scrollBy({ left: row.current.clientWidth, behavior: "smooth" })}>
          <span aria-hidden="true">›</span>
        </button>
      </div>
    </div>
  );
}

export function StoreForm({ products, warehouses, initial }: Props) {
  const [result, save, pending] = useActionState(saveOnlineStore, { error: false, message: "" });
  const [tab, setTab] = useState<(typeof tabs)[number]["id"]>("products");
  const [name, setName] = useState(initial.name);
  const [phone, setPhone] = useState(initial.phone);
  const [warehouse, setWarehouse] = useState(String(initial.warehouseId ?? ""));
  const [colorSelections, setColorSelections] = useState(initial.colors);
  const published = Object.keys(colorSelections).map(Number);
  const [featured, setFeatured] = useState(initial.featured);
  const [collections, setCollections] = useState(() => ({ new: initial.collections.new.filter((id) => initial.published.includes(id)), luxury: initial.collections.luxury.filter((id) => initial.published.includes(id)), bestsellers: initial.collections.bestsellers.filter((id) => initial.published.includes(id)) }));
  const [offerSettings, setOfferSettings] = useState(initial.offerSettings);
  const [quickOffer, setQuickOffer] = useState({ product: undefined as number | undefined, revision: 0 });
  const [banners, setBanners] = useState(initial.banners);
  const [uploading, setUploading] = useState(false);
  const [uploadMessage, setUploadMessage] = useState("");
  const [preview, setPreview] = useState<string>();
  const previewBanner = banners.find(({ url }) => url === preview);
  const previewUsesMobileFrame = Boolean(previewBanner?.mobileUrl || banners.some(({ published, mobileUrl }) => published && mobileUrl));
  const [query, setQuery] = useState("");
  const [brandFilter, setBrandFilter] = useState("");
  const [depotFilter, setDepotFilter] = useState("");
  const [filter, setFilter] = useState("all");
  const visible = new Set(published);
  const highlighted = new Set(Object.values(collections).flat());
  const search = query.trim().toLocaleLowerCase("sq");
  const brands = [...new Set(products.map(({ brand }) => brand).filter(Boolean))].sort((a,b) => a.localeCompare(b,"sq"));
  const bannerBrands = new Map(brands.filter((brand) => brand.trim()).map((brand) => [brandDestination(brand), brand.trim()]));
  const namedWarehouses = warehouses.filter(({ name }) => /^(lipjan|prishtin[ëa]?)$/i.test(name.trim()));
  const onlineWarehouses = namedWarehouses.length ? namedWarehouses : warehouses.filter(({ id }) => id === Number(warehouse));
  const isPublished = (id: number, key: string) => colorSelections[id]?.includes(key) ?? false;
  const stockedModelsByBrand = new Map<string, number>();
  const stockedCards = products.flatMap(({ id, name, brand, colors }) => {
    const stockedColors = colors.filter(({ onlineStock }) => onlineStock > 0);
    if (stockedColors.length) {
      stockedModelsByBrand.set(brand, (stockedModelsByBrand.get(brand) ?? 0) + 1);
    }
    return stockedColors.map((color) => ({ id, name, brand, ...color }));
  });
  const productBrands = [...brands].sort((a, b) =>
    (stockedModelsByBrand.get(b) ?? 0) - (stockedModelsByBrand.get(a) ?? 0) ||
    a.localeCompare(b, "sq"),
  );
  const shown = stockedCards.filter(({ id, name, brand, key, label, stock }) =>
    (!brandFilter || brand === brandFilter) && (!depotFilter || (stock[Number(depotFilter)] ?? 0) > 0) &&
    (filter === "all" || (filter === "featured" ? highlighted.has(id) && isPublished(id, key) : isPublished(id, key) === (filter === "published"))) &&
    (name + " " + brand + " " + label).toLocaleLowerCase("sq").includes(search),
  );

  function setPublication(cards: { id: number; key: string; eligible: boolean }[], checked: boolean) {
    const next = { ...colorSelections };
    for (const { id, key, eligible } of cards) {
      if (checked && !eligible) continue;
      const keys = new Set(next[id] ?? []);
      if (checked) keys.add(key);
      else keys.delete(key);
      if (keys.size) next[id] = [...keys];
      else delete next[id];
    }
    setColorSelections(next);
    if (!checked) {
      setFeatured((previous) => previous.filter((id) => next[id]?.length));
      setCollections((previous) => ({ new: previous.new.filter((id) => next[id]?.length), luxury: previous.luxury.filter((id) => next[id]?.length), bestsellers: previous.bestsellers.filter((id) => next[id]?.length) }));
    }
  }

  function moveBanner(index: number, offset: number) {
    setBanners((previous) => {
      const next = [...previous];
      [next[index], next[index + offset]] = [next[index + offset], next[index]];
      return next;
    });
  }

  async function addBanner(file: File, desktopUrl?: string) {
    setUploading(true);
    setUploadMessage("");
    const data = new FormData();
    data.set("file", file);
    try {
      const response = await uploadBanner(data);
      if (response.url) {
        const url = response.url;
        setBanners((previous) => desktopUrl
          ? previous.map((item) => item.url === desktopUrl ? { ...item, mobileUrl: url } : item)
          : [...previous, { url, published: false }]);
        setPreview(desktopUrl ?? url);
      } else setUploadMessage(response.error ?? "Ngarkimi dështoi.");
    } catch { setUploadMessage("Ngarkimi dështoi."); }
    finally { setUploading(false); }
  }

  const offerProducts = products.filter(({ id }) => visible.has(id)).map((product) => ({
        ...product,
        image: product.colors.find((color) => isPublished(product.id, color.key) && color.inStockPriceCents !== null && isCloudinary(color.image))?.image
          ?? product.colors.find((color) => isPublished(product.id, color.key) && isCloudinary(color.image))?.image ?? null,
        inStockPriceCents: product.colors.reduce<number | null>((lowest, { key, inStockPriceCents }) =>
          isPublished(product.id, key) && inStockPriceCents !== null ? Math.min(lowest ?? inStockPriceCents, inStockPriceCents) : lowest, null),
      }));

  const countAddedColors = (current: Props["initial"]["colors"], previous: Props["initial"]["colors"]) =>
    Object.entries(current).reduce((count, [id, colors]) => {
      const saved = new Set(previous[id] ?? []);
      return count + new Set(colors.filter((color) => !saved.has(color))).size;
    }, 0);
  const colorsAdded = countAddedColors(colorSelections, initial.colors);
  const colorsRemoved = countAddedColors(initial.colors, colorSelections);
  const originalBanners = new Map(initial.banners.map((banner) => [banner.url, banner]));
  const currentBanners = new Map(banners.map((banner) => [banner.url, banner]));
  const sharedPositions = new Map(initial.banners.filter(({ url }) => currentBanners.has(url)).map(({ url }, index) => [url, index]));
  let sharedPosition = 0;
  const changedBanners = banners.filter((banner) => {
    const original = originalBanners.get(banner.url);
    if (!original) return true;
    const reordered = sharedPositions.get(banner.url) !== sharedPosition++;
    return reordered || original.published !== banner.published || original.mobileUrl !== banner.mobileUrl || original.href !== banner.href;
  }).length + initial.banners.filter(({ url }) => !currentBanners.has(url)).length;
  const collectionsChanged = JSON.stringify(collections) !== JSON.stringify(initial.collections);
  const offersChanged = JSON.stringify(offerSettings) !== JSON.stringify(initial.offerSettings);
  const settingsChanged = name !== initial.name || phone !== initial.phone || warehouse !== String(initial.warehouseId ?? "");
  const changes = [
    colorsAdded ? (colorsAdded === 1 ? "1 ngjyrë publikohet" : `${colorsAdded} ngjyra publikohen`) : "",
    colorsRemoved ? (colorsRemoved === 1 ? "1 ngjyrë hiqet nga webi" : `${colorsRemoved} ngjyra hiqen nga webi`) : "",
    changedBanners ? (changedBanners === 1 ? "1 banner ndryshon" : `${changedBanners} bannerë ndryshojnë`) : "",
    collectionsChanged || JSON.stringify(featured) !== JSON.stringify(initial.featured) ? "Ballina ndryshon" : "",
    offersChanged ? "Ofertat ndryshojnë" : "",
    settingsChanged ? "Cilësimet ndryshojnë" : "",
  ].filter(Boolean);
  const dirty = changes.length > 0;

  return <form action={save} className="space-y-5 text-neutral-950">
    {Object.entries({ name, phone, warehouseId: warehouse, published: JSON.stringify(published), colorSelections: JSON.stringify(colorSelections),
      colorChanges: colorsAdded || colorsRemoved ? "1" : "0",
      featured: JSON.stringify(featured), banners: JSON.stringify(banners),
      homeCollections: JSON.stringify(collections), collectionsChanged: collectionsChanged ? "1" : "0",
      offerSettings: JSON.stringify(offerSettings), offerChanges: offersChanged ? "1" : "0",
      bannerChanges: changedBanners ? "1" : "0" }).map(([key, value]) => <input key={key} type="hidden" name={key} value={value} />)}
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200">
      <nav className="flex flex-wrap gap-1" aria-label="Online Store">
        {tabs.map(({ id, label }) => <button key={id} type="button" aria-pressed={tab === id}
          className={`border-b-2 px-2 py-3 text-sm font-semibold sm:px-4 ${tab === id ? "border-neutral-950" : "border-transparent text-neutral-500 hover:text-neutral-950"}`}
          onClick={() => setTab(id)}>{label}</button>)}
      </nav>
      <div className="mb-2 flex max-w-full flex-wrap items-center gap-2 sm:justify-end">
        <p aria-live="polite" className="max-w-sm text-xs text-neutral-600 sm:text-right">{changes.join(" · ")}</p>
        <button disabled={pending || uploading || !dirty || !warehouses.length} className={primary}>
          {pending ? "Duke ruajtur…" : tab === "offers" ? "Publiko ndryshimet" : "Ruaj ndryshimet"}
        </button>
      </div>
    </div>
    {result.message && <p role={result.error ? "alert" : "status"} className={result.error ? "text-sm text-red-700" : "text-sm text-neutral-600"}>{result.message}</p>}
    <fieldset disabled={pending} className="min-w-0">
      {tab === "products" && <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <input className={field + " sm:w-64"} aria-label="Kërko model, markë ose ngjyrë" type="search" placeholder="Kërko model, markë ose ngjyrë" value={query} onChange={(e) => setQuery(e.target.value)} />
            <select className={field + " sm:w-auto"} aria-label="Depoja" value={depotFilter} onChange={(e) => setDepotFilter(e.target.value)}>
              <option value="">Të dy depot</option>{onlineWarehouses.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
            <select className={field + " sm:w-auto"} aria-label="Filtro produktet" value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="all">Të gjitha</option><option value="published">Në web</option><option value="hidden">Të fshehura</option><option value="featured">Në koleksione</option>
            </select>
          </div>
          <p className="text-sm text-neutral-600">{Object.values(colorSelections).flat().length} ngjyra në web · {highlighted.size} modele në koleksione</p>
        </div>
        <BrandFilters brands={productBrands} selected={brandFilter} onSelect={setBrandFilter} />
        {!shown.length && <p className="rounded-lg bg-neutral-100 p-4 text-sm text-neutral-600">Nuk u gjet asnjë produkt.</p>}
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {shown.map((card) => {
            const { id, name, brand, image, stock, key, label, eligible, onlineStock } = card;
            const publishedColor = isPublished(id, key);
            const total = Object.values(stock).reduce((sum, quantity) => sum + quantity, 0);
            return (
            <li key={JSON.stringify([id, key])} className="min-w-0 overflow-hidden rounded-xl bg-white ring-1 ring-neutral-200">
              <div className="relative grid aspect-[4/3] place-items-center overflow-hidden bg-neutral-100">
                {isCloudinary(image) ? <Image src={image} alt="" fill sizes="(max-width: 640px) 50vw, 220px" className="object-contain" />
                  : <span className="text-xs text-neutral-500">Pa foto</span>}
              </div>
              <div className="space-y-2 p-2.5">
                <div><p className="truncate text-xs text-neutral-500">{brand}</p><p className="truncate text-sm font-semibold" title={name}>{name}</p></div>
                <p className="text-sm font-medium">{label}</p>
                <p className="text-xs font-semibold">{total} copë gjithsej</p>
                <ul className="space-y-0.5 text-xs text-neutral-600">
                  {onlineWarehouses.map(({ id, name }) => <li key={id} className="flex justify-between gap-1"><span>{name}</span><span>{stock[id] ?? 0}</span></li>)}
                </ul>
                {onlineStock !== total && <p className="text-xs text-neutral-500">{onlineStock} të disponueshme për web</p>}
                {!eligible && <p className="text-xs text-neutral-500">Pa variante aktive</p>}
                <div className="flex items-center justify-between gap-1 text-xs"><span>Në web</span>
                  <Switch label={`Publiko ${name}, ${label}`} checked={publishedColor} disabled={!eligible} onChange={() => setPublication([card], !publishedColor)} /></div>
                {highlighted.has(id) && <p className="text-xs text-neutral-500">Në koleksion</p>}
              </div>
              <button type="button" disabled={!visible.has(id)} className="mx-2.5 mb-2.5 text-left text-xs font-semibold underline underline-offset-2 disabled:opacity-40"
                onClick={() => { setQuickOffer((previous) => ({ product: id, revision: previous.revision + 1 })); setTab("offers"); }}>Vendos zbritje</button>
            </li>
          ); })}
        </ul>
      </section>}
      {tab === "collections" && <HomeCollectionsPanel brandOptions={brands} products={offerProducts} value={collections} onChange={setCollections} />}
      {tab === "offers" && <OffersPanel brandOptions={brands} key={quickOffer.revision} value={offerSettings} quickProduct={quickOffer.product} onChange={setOfferSettings} products={offerProducts} />}
      {tab === "banners" && <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-neutral-600">{banners.length}/8 bannerë · JPG, PNG ose WebP deri në 4 MB</p>
          <label className={primary + " inline-flex cursor-pointer items-center"}>
            {uploading ? "Duke ngarkuar…" : "Ngarko banner"}
            <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading || banners.length >= 8}
              onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void addBanner(file); }} />
          </label>
        </div>
        {uploadMessage && <p role="alert" className="text-sm text-red-700">{uploadMessage}</p>}
        {previewBanner && (
          <div className="space-y-3 rounded-xl border border-neutral-200 p-3 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Pamja paraprake e bannerit</h2>
              <button type="button" className={control} onClick={() => setPreview(undefined)}>Mbyll</button>
            </div>
            <div className="grid items-start gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <figure className="space-y-2">
                <figcaption className="text-xs font-medium text-neutral-700">Desktop · 3:1</figcaption>
                <div className="relative aspect-[3/1] overflow-hidden rounded-lg bg-neutral-100">
                  <Image src={previewBanner.url} alt="Banneri në desktop" fill sizes="(max-width: 768px) 100vw, 65vw" className="object-contain" />
                </div>
              </figure>
              <figure className="w-full max-w-[390px] space-y-2">
                <figcaption className="text-xs font-medium text-neutral-700">
                  Mobile · {previewUsesMobileFrame ? "4:3" : "3:1"}{!previewBanner.mobileUrl && " · Fotoja e desktopit"}
                </figcaption>
                <div className={`relative overflow-hidden rounded-lg bg-neutral-100 ${previewUsesMobileFrame ? "aspect-[4/3]" : "aspect-[3/1]"}`}>
                  <Image src={previewBanner.mobileUrl ?? previewBanner.url} alt="Banneri në mobile" fill sizes="(max-width: 390px) 100vw, 390px" className="object-contain" />
                </div>
              </figure>
            </div>
          </div>
        )}
        {!banners.length && <p className="rounded-lg bg-neutral-100 p-4 text-sm text-neutral-600">Ngarko imazhin gati për ballinë.</p>}
        <ol className="divide-y divide-neutral-200">
          {banners.map(({ url, published, mobileUrl, href }, index) => <li key={url} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <button type="button" className="relative h-14 w-28 overflow-hidden rounded-lg bg-neutral-100" onClick={() => setPreview(url)} aria-label={`Shiko bannerin ${index + 1}`}>
              <Image src={url} alt="" fill sizes="112px" className="object-contain" />
            </button>
            <div className="flex flex-wrap items-center gap-1">
              <Switch label={`Publiko bannerin ${index + 1}`} checked={published} onChange={() => setBanners((previous) => previous.map((item) => item.url === url ? { ...item, published: !published } : item))} />
              <label className={control + " inline-flex cursor-pointer items-center"}>
                {mobileUrl ? "Ndrysho foton mobile" : "Shto foto mobile"}
                <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading}
                  onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void addBanner(file, url); }} />
              </label>
              {mobileUrl && <button type="button" className={control} onClick={() => {
                setBanners((previous) => previous.map((item) => item.url === url ? { ...item, mobileUrl: undefined } : item));
              }}>Hiq foton mobile</button>}
              <label className="grid gap-1 text-xs">Destinacioni
                <select className={field} value={href ?? ""} onChange={(event) => {
                  const destination = event.target.value || undefined;
                  setBanners((previous) => previous.map((item) => item.url === url ? { ...item, href: destination } : item));
                }}>
                  <option value="">Pa lidhje</option><option value="/produktet">Produktet</option>
                  <option value="/produktet?offers=1">Ofertat</option>
                  {href && !bannerBrands.has(href) && !["/produktet", "/produktet?offers=1"].includes(href) && !products.some(({ id }) => href === "/produktet/" + id) &&
                    <option value={href}>Destinacioni ekzistues</option>}
                  <optgroup label="Markë">
                    {[...bannerBrands].map(([destination, brand]) => <option key={destination} value={destination}>{brand}</option>)}
                  </optgroup>
                  {products.filter(({ id }) => visible.has(id) || href === "/produktet/" + id).map(({ id, name }) => <option key={id} value={`/produktet/${id}`}>{name}</option>)}
                </select>
              </label>
              <button type="button" className={control} disabled={index === 0} onClick={() => moveBanner(index, -1)}>Lart</button>
              <button type="button" className={control} disabled={index === banners.length - 1} onClick={() => moveBanner(index, 1)}>Poshtë</button>
              <button type="button" className={control} onClick={() => { setBanners((previous) => previous.filter((item) => item.url !== url)); if (preview === url) setPreview(undefined); }}>Hiqe</button>
            </div>
          </li>)}
        </ol>
      </section>}
      {tab === "settings" && <section className="grid max-w-md gap-4">
        <label className="grid gap-1 text-sm font-medium">Emri i dyqanit<input className={field} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="grid gap-1 text-sm font-medium">WhatsApp<input className={field} type="tel" placeholder="+383" maxLength={30} value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
        <label className="grid gap-1 text-sm font-medium">Depoja rezervë kur nuk ka Lipjan ose Prishtinë<select className={field} value={warehouse} onChange={(e) => setWarehouse(e.target.value)}>
          <option value="">Zgjidh depon</option>{warehouses.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select></label>
      </section>}
    </fieldset>
  </form>;
}

