"use client";

import { useState } from "react";
import { ProductSelection } from "./offers-panel";
import { homeCollectionList, type HomeCollections } from "./home-collections";

type Props = {
  products: React.ComponentProps<typeof ProductSelection>["products"];
  brandOptions: string[];
  value: HomeCollections;
  onChange: (value: HomeCollections) => void;
};

export function HomeCollectionsPanel({ products, value, onChange, brandOptions }: Props) {
  const [active, setActive] = useState<keyof HomeCollections>("new");
  const stockedProducts = products.filter(({ inStockPriceCents }) => inStockPriceCents !== null);
  const byId = new Map(stockedProducts.map((product) => [product.id, product]));
  const ids = value[active].filter((id) => byId.has(id));
  const setIds = (next: number[]) => {
    const unavailable = value[active].filter((id) => !byId.has(id));
    onChange({ ...value, [active]: [...next, ...unavailable].slice(0, 4) });
  };
  function move(index: number, offset: number) {
    const updated = [...ids];
    [updated[index], updated[index + offset]] = [updated[index + offset], updated[index]];
    setIds(updated);
  }

  return <section aria-label="Koleksionet e ballinës" className="space-y-4">
    <div><h2 className="text-lg font-semibold">Koleksionet e ballinës</h2>
      <p className="text-sm text-neutral-600">Zgjidh deri në 4 modele për koleksion. Në web dalin modelet e publikuara që kanë stok.</p>
    </div>
    <nav aria-label="Zgjidh koleksionin" className="flex flex-wrap gap-2">
      {homeCollectionList.map(({ key, title }) => <button key={key} type="button" aria-pressed={active === key} onClick={() => setActive(key)}
        className={`rounded-lg border px-3 py-2 text-sm font-medium ${active === key ? "border-neutral-950 bg-neutral-950 text-white" : "border-neutral-200"}`}>
        {title} <span className="ml-1">{value[key].filter((id) => byId.has(id)).length}/4</span>
      </button>)}
    </nav>
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <ProductSelection brandOptions={brandOptions} key={active} products={stockedProducts} ids={ids} onChange={setIds} limit={4} />
      <div>
        <h3 className="mb-2 text-sm font-semibold">Rendi në ballinë</h3>
        {!ids.length && <p className="text-sm text-neutral-600">Zgjidh modelet që do të shfaqen.</p>}
        <ol className="divide-y divide-neutral-200">
          {ids.map((id, index) => <li key={id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span>{byId.get(id)?.name ?? "Modeli #" + id}</span>
            <div className="flex items-center gap-2">
              <button type="button" className="rounded border px-2 py-1 disabled:opacity-40" aria-label={`Lëvize lart modelin ${byId.get(id)?.name ?? id}`} disabled={index === 0} onClick={() => move(index, -1)}>Lart</button>
              <button type="button" className="rounded border px-2 py-1 disabled:opacity-40" aria-label={`Lëvize poshtë modelin ${byId.get(id)?.name ?? id}`} disabled={index === ids.length - 1} onClick={() => move(index, 1)}>Poshtë</button>
              <button type="button" className="rounded border px-2 py-1" aria-label={`Hiqe modelin ${byId.get(id)?.name ?? id}`} onClick={() => setIds(ids.filter((item) => item !== id))}>Hiqe</button>
            </div>
          </li>)}
        </ol>
      </div>
    </div>
  </section>;
}

