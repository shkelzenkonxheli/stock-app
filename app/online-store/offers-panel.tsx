"use client";

import Image from "next/image";
import { useState } from "react";
import { previewPrice, type Offer, type OfferGroup, type OfferSettings } from "./offers";

type Product = { id: number; name: string; brand: string; image: string | null; inStockPriceCents: number | null };
const input = "min-h-10 w-full rounded-lg bg-neutral-100 px-3 text-sm text-neutral-950";
const button = "min-h-10 rounded-lg border border-neutral-200 px-3 text-sm font-medium disabled:opacity-40";
const primary = "min-h-10 rounded-lg bg-neutral-950 px-4 text-sm font-semibold text-white disabled:opacity-40";
const eur = new Intl.NumberFormat("sq", { style: "currency", currency: "EUR" });
const money = (cents: number) => eur.format(cents / 100);
const identifier = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, "0")).join("");

export function ProductSelection({ products, ids, onChange, limit, brandOptions }: { products: Product[]; ids: number[]; onChange: (ids: number[]) => void; limit?: number; brandOptions?: string[] }) {
  const [query, setQuery] = useState("");
  const [brandFilter, setBrandFilter] = useState("");
  const [modelFilter, setModelFilter] = useState("");
  const selected = new Set(ids);
  const search = query.trim().toLocaleLowerCase("sq");
  const sortNames = (names: string[]) => [...new Set(names.filter(Boolean))].sort((a, b) => a.localeCompare(b, "sq", { numeric: true }));
  const brands = sortNames(brandOptions ?? products.map(({ brand }) => brand));
  const modelsForBrand = products.filter(({ brand }) => !brandFilter || brand === brandFilter);
  const models = sortNames(modelsForBrand.map(({ name }) => name));
  const shown = modelsForBrand.filter(({ id, name, brand }) =>
    (!modelFilter || name === modelFilter) && (`${name} ${brand} #${id}`).toLocaleLowerCase("sq").includes(search),
  );
  return <div className="space-y-2">
    <input type="search" aria-label="Kërko produkte" className={input} placeholder="Kërko sipas emrit, markës ose ID-së" value={query} onChange={(e) => setQuery(e.target.value)} />
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="grid min-w-0 gap-1 text-sm font-medium">Marka
        <select className={input} value={brandFilter} onChange={(event) => {
          const brand = event.target.value;
          setBrandFilter(brand);
          if (!products.some((product) => product.name === modelFilter && (!brand || product.brand === brand))) setModelFilter("");
        }}>
          <option value="">Të gjitha markat</option>
          {brands.map((brand) => <option key={brand} value={brand}>{brand}</option>)}
        </select>
      </label>
      <label className="grid min-w-0 gap-1 text-sm font-medium">Modeli
        <select className={input} value={modelFilter} onChange={(event) => setModelFilter(event.target.value)}>
          <option value="">Të gjitha modelet</option>
          {models.map((model) => <option key={model} value={model}>{model}</option>)}
        </select>
      </label>
    </div>
    <div className="flex flex-wrap items-center gap-2 text-sm"><span>{ids.length}{limit ? "/" + limit : ""} të zgjedhura</span>
      {!limit && <button type="button" className={button} disabled={!shown.length} onClick={() => onChange([...new Set([...ids, ...shown.map(({ id }) => id)])])}>Zgjidh rezultatet</button>}
    </div>
    {!shown.length && <p className="text-sm text-neutral-600">{brandFilter && !modelsForBrand.length ? "Kjo markë s’ka produkte të publikuara në web." : "Nuk u gjet asnjë produkt."}</p>}
    <ul className="grid max-h-80 grid-cols-2 gap-2 overflow-y-auto p-1 sm:grid-cols-3">
      {shown.map(({ id, name, brand, image, inStockPriceCents }) => {
        const checked = selected.has(id);
        return <li key={id} className="min-w-0">
          <label className={`relative flex h-full cursor-pointer flex-col overflow-hidden rounded-lg border focus-within:ring-2 focus-within:ring-neutral-900 ${checked ? "border-neutral-950 bg-neutral-100" : "border-neutral-200 bg-white hover:border-neutral-500"}`}>
            <span className="relative grid aspect-[4/3] place-items-center overflow-hidden bg-neutral-100">
              {image?.startsWith("https://res.cloudinary.com/")
                ? <Image src={image} alt="" fill sizes="(max-width: 640px) 44vw, 220px" className="object-contain" />
                : <span className="text-xs text-neutral-500">Pa foto</span>}
            </span>
            <input type="checkbox" className="absolute right-2 top-2 z-10 size-5 accent-neutral-950"
              checked={checked} disabled={!checked && limit !== undefined && ids.length >= limit} onChange={(e) => onChange(e.target.checked ? [...ids, id] : ids.filter((item) => item !== id))} />
            <span className="grid gap-0.5 p-2 text-sm">
              <span className="truncate text-xs text-neutral-500">{brand || "Produkti"} · #{id}</span>
              <span className="break-words font-semibold leading-snug">{name}</span>
              <span className="text-xs text-neutral-600">{inStockPriceCents === null ? "Pa stok" : money(inStockPriceCents)}</span>
            </span>
          </label>
        </li>;
      })}
    </ul>
  </div>;
}

export function OffersPanel({ products, value, onChange, quickProduct, brandOptions }: {
  products: Product[]; value: OfferSettings; onChange: (settings: OfferSettings) => void; quickProduct?: number; brandOptions: string[];
}) {
  const [now] = useState(() => Date.now());
  const [editing, setEditing] = useState<Offer | null>(null);
  const [name, setName] = useState("");
  const [scope, setScope] = useState<Offer["scope"]>("products");
  const [productIds, setProductIds] = useState(quickProduct ? [quickProduct] : []);
  const [brand, setBrand] = useState("");
  const [groupId, setGroupId] = useState("");
  const [kind, setKind] = useState<Offer["kind"]>("percent");
  const [amount, setAmount] = useState("");
  const [expiration, setExpiration] = useState("");
  const [group, setGroup] = useState<OfferGroup>({ id: "", name: "", productIds: [] });
  const brands = [...new Set(products.map((product) => product.brand).filter(Boolean))].sort();
  const groupIds = value.offerGroups.find(({ id }) => id === groupId)?.productIds ?? [];
  const matchingIds = new Set(scope === "category" ? groupIds : productIds);
  const matching = products.filter((p) => scope === "all" || (scope === "brand" ? p.brand === brand : matchingIds.has(p.id)));
  const previewProducts = matching.flatMap(({ id, name, inStockPriceCents }) => inStockPriceCents === null ? [] : [{ id, name, priceCents: inStockPriceCents }]);
  const limit = kind === "percent" ? 100 : 99999999.99;
  const amountNumber = Number(amount);
  const units = kind === "fixed" ? Math.round(amountNumber * 100) : amountNumber;
  const valid = Number.isFinite(amountNumber) && units > 0 && amountNumber <= limit && Number.isInteger(units);
  const canSave = valid && !!name.trim() && (matching.length > 0 || scope === "all");
  const setOffer = (offer: Offer) => onChange({ ...value, offers: value.offers.some(({ id }) => id === offer.id)
    ? value.offers.map((item) => item.id === offer.id ? offer : item) : [...value.offers, offer] });
  const reset = () => { setEditing(null); setName(""); setScope("products"); setProductIds([]); setBrand(""); setGroupId(""); setAmount(""); setKind("percent"); setExpiration(""); };

  function edit(offer: Offer) {
    setEditing(offer); setName(offer.name); setScope(offer.scope); setProductIds(offer.productIds); setBrand(offer.brand ?? "");
    setGroupId(offer.groupId ?? ""); setKind(offer.kind); setAmount(String(offer.kind === "fixed" ? offer.value / 100 : offer.value));
    if (!offer.expiresAt) setExpiration("");
    else { const date = new Date(offer.expiresAt); setExpiration(new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)); }
  }

  return <section className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]" aria-label="Ofertat">
    <div className="space-y-4 rounded-xl border border-neutral-200 p-4">
      <h2 className="text-lg font-semibold">{editing ? "Përditëso ofertën" : "Ofertë e re"}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">Emri i ofertës<input className={input} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} placeholder="p.sh. Oferta e fundjavës" /></label>
        <label className="grid gap-1 text-sm">Apliko për<select className={input} value={scope} onChange={(e) => setScope(e.target.value as Offer["scope"])}>
          <option value="products">Produkte të zgjedhura</option><option value="brand">Markë</option><option value="category">Kategori</option><option value="all">Të gjitha produktet në web</option>
        </select></label>
      </div>
      {scope === "products" && <ProductSelection brandOptions={brandOptions} products={products} ids={productIds} onChange={setProductIds} />}
      {scope === "brand" && <label className="grid gap-1 text-sm">Marka<select className={input} value={brand} onChange={(e) => setBrand(e.target.value)}>
        <option value="">Zgjidh markën</option>{brands.map((item) => <option key={item}>{item}</option>)}
      </select></label>}
      {scope === "category" && <label className="grid gap-1 text-sm">Kategoria<select className={input} value={groupId} onChange={(e) => setGroupId(e.target.value)}>
        <option value="">Zgjidh kategorinë</option>{value.offerGroups.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">Lloji i zbritjes<select className={input} value={kind} onChange={(e) => setKind(e.target.value as Offer["kind"])}>
          <option value="percent">Përqindje (%)</option><option value="fixed">Shumë fikse (€)</option>
        </select></label>
        <label className="grid gap-1 text-sm">Vlera<input className={input} type="number" min={kind === "percent" ? 1 : .01} max={limit}
          step={kind === "percent" ? 1 : .01} value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      </div>
      <label className="grid gap-1 text-sm">Skadon më (opsionale)<input className={input} type="datetime-local" value={expiration} onChange={(e) => setExpiration(e.target.value)} /></label>
      {valid && matching.length > 0 && !previewProducts.length && <p className="text-sm text-neutral-600">Produktet e kësaj oferte aktualisht s’kanë stok në web.</p>}
      {valid && previewProducts.length > 0 && <div className="space-y-2 rounded-lg bg-neutral-100 p-3">
        <h3 className="text-sm font-semibold">Pamje paraprake · {previewProducts.length} në stok</h3>
        {previewProducts.slice(0, 5).map((product) => {
          const final = previewPrice(product.priceCents, kind, units);
          return <div key={product.id} className="flex flex-wrap justify-between gap-2 text-sm">
            <span>{product.name}</span><span className="flex gap-2"><del>{money(product.priceCents)}</del><span>−{money(product.priceCents - final)}</span><strong className="text-red-700">{money(final)}</strong></span>
          </div>;
        })}
        <p className="text-xs text-neutral-600">Llogaritur nga varianti në stok me çmimin më të ulët. Kur ofertat përputhen, zbatohet vetëm çmimi më i ulët.</p>
      </div>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={primary} disabled={!canSave || (!editing && value.offers.length >= 75)} onClick={() => {
          const expiresAt = expiration ? new Date(expiration).toISOString() : undefined;
          setOffer({ id: editing?.id ?? identifier(), name: name.trim(), scope, productIds, brand, groupId, kind, value: units,
            active: editing?.active ?? true, expiresAt });
          reset();
        }}>{editing ? "Përditëso ofertën" : "Shto ofertën"}</button>
        {editing && <button type="button" className={button} onClick={reset}>Anulo editimin</button>}
      </div>
    </div>
    <div className="space-y-5">
      <div className="space-y-2">
        <h2 className="text-lg font-semibold">Ofertat e dyqanit</h2>
        {!value.offers.length && <p className="text-sm text-neutral-600">Ende nuk ka oferta.</p>}
        {value.offers.map((offer) => {
          const expired = offer.expiresAt && Date.parse(offer.expiresAt) <= now;
          return <article key={offer.id} className="rounded-lg border border-neutral-200 p-3">
            <div className="flex flex-wrap justify-between gap-2">
              <strong>{offer.name}</strong><span className="text-sm">{offer.kind === "percent" ? offer.value + "%" : money(offer.value)} · {expired ? "Skaduar" : offer.active ? "Aktive" : "Joaktive"}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              <button type="button" className={button} onClick={() => edit(offer)}>Edito</button>
              <button type="button" className={button} onClick={() => setOffer({ ...offer, active: !offer.active })}>{offer.active ? "Çaktivizo" : "Aktivizo"}</button>
              <button type="button" className={button} onClick={() => {
                if (editing?.id === offer.id) reset();
                onChange({ ...value, offers: value.offers.filter(({ id }) => id !== offer.id) });
              }}>Hiqe</button>
            </div>
          </article>;
        })}
      </div>
      <details className="space-y-3 rounded-lg border border-neutral-200 p-3" open={scope === "category" ? true : undefined}>
        <summary className="cursor-pointer font-semibold">Kategoritë e ofertave</summary>
        <div className="flex flex-wrap gap-1">
          {value.offerGroups.map((item) => <button key={item.id} type="button" className={button} onClick={() => setGroup(item)}>{item.name}</button>)}
        </div>
        <label className="grid gap-1 text-sm">Emri i kategorisë<input className={input} maxLength={100} value={group.name} onChange={(e) => setGroup({ ...group, name: e.target.value })} /></label>
        <ProductSelection brandOptions={brandOptions} products={products} ids={group.productIds} onChange={(ids) => setGroup({ ...group, productIds: ids })} />
        <button type="button" className={button} disabled={!group.name.trim() || !group.productIds.length || (!group.id && value.offerGroups.length >= 35)} onClick={() => {
          const next = { ...group, id: group.id || identifier(), name: group.name.trim() };
          onChange({ ...value, offerGroups: group.id ? value.offerGroups.map((item) => item.id === group.id ? next : item) : [...value.offerGroups, next] });
          setGroupId(next.id);
          setGroup({ id: "", name: "", productIds: [] });
        }}>Ruaj kategorinë</button>
      </details>
    </div>
  </section>;
}

