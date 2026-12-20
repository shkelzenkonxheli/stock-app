"use client";

import { useState } from "react";

const fieldClass = "w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none focus:border-slate-900 focus:ring-4 focus:ring-slate-200";

export function BrandField({ brands }: { brands: string[] }) {
  const [selection, setSelection] = useState(brands.length ? "" : "new");

  return (
    <div className="space-y-2">
      <label htmlFor="brand" className="block text-sm font-medium text-slate-800">Brandi</label>
      <select id="brand" name="brand" required value={selection} onChange={(event) => setSelection(event.target.value)} className={fieldClass}>
        <option value="" disabled>Zgjidh brandin</option>
        {brands.map((brand) => <option key={brand} value={`existing:${brand}`}>{brand}</option>)}
        <option value="new">+ Shto brand të ri</option>
      </select>
      {selection === "new" && (
        <label className="grid gap-2 text-sm font-medium text-slate-800">
          Emri i brandit të ri
          <input name="newBrand" required maxLength={180} placeholder="p.sh. Nike" className={fieldClass} />
        </label>
      )}
    </div>
  );
}
