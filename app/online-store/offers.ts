export type OfferScope = "products" | "brand" | "category" | "all";
export type Offer = {
  id: string; name: string; scope: OfferScope; kind: "percent" | "fixed"; value: number;
  productIds: number[]; brand?: string; groupId?: string; active: boolean; expiresAt?: string;
};
export type OfferGroup = { id: string; name: string; productIds: number[] };
export type OfferSettings = { offers: Offer[]; offerGroups: OfferGroup[] };

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const id = (value: unknown): value is string => typeof value === "string" && /^[a-zA-Z0-9-]{1,64}$/.test(value);
const name = (value: unknown): value is string => typeof value === "string" && !!value.trim() && value.length <= 100;
function products(value: unknown): number[] {
  if (!Array.isArray(value) || value.length > 20000 || !value.every((item) => Number.isInteger(item) && item > 0 && item <= 2147483647)) throw Error("Përzgjedhja nuk është e vlefshme.");
  return [...new Set<number>(value)];
}

export function parseOffers(input: unknown): OfferSettings {
  if (!object(input) || !Array.isArray(input.offers) || input.offers.length > 75 || !Array.isArray(input.offerGroups) || input.offerGroups.length > 35) throw Error("Konfigurimi i ofertave nuk është i vlefshëm.");
  const offerGroups = input.offerGroups.map((entry): OfferGroup => {
    if (!object(entry) || !id(entry.id) || !name(entry.name)) throw Error("Kontrollo emrin e kategorisë.");
    const productIds = products(entry.productIds);
    if (!productIds.length) throw Error("Përzgjidh së paku një produkt për kategorinë.");
    return { id: entry.id, name: entry.name.trim(), productIds };
  });
  const groupIds = new Set(offerGroups.map((entry) => entry.id));
  const offers = input.offers.map((entry): Offer => {
    if (!object(entry) || !id(entry.id) || !name(entry.name) || typeof entry.value !== "number" || !Number.isInteger(entry.value) ||
      entry.value < 1 || typeof entry.active !== "boolean" ||
      !((entry.kind === "percent" && entry.value <= 100) || (entry.kind === "fixed" && entry.value <= 9999999999))) throw Error("Kontrollo emrin dhe vlerën e zbritjes.");
    const scope = entry.scope;
    if (scope !== "products" && scope !== "brand" && scope !== "category" && scope !== "all") throw Error("Zgjidh ku aplikohet oferta.");
    const productIds = scope === "products" ? products(entry.productIds) : [];
    if ((scope === "products" && !productIds.length) || (scope === "brand" && !name(entry.brand)) ||
      (scope === "category" && (!id(entry.groupId) || !groupIds.has(entry.groupId)))) throw Error("Zgjidh produktet, markën ose kategorinë.");
    const end = entry.expiresAt;
    if (end !== undefined && (typeof end !== "string" || end.length > 30 || !Number.isFinite(Date.parse(end)))) throw Error("Kontrollo datën e skadimit.");
    return { id: entry.id, name: entry.name.trim(), scope, kind: entry.kind === "fixed" ? "fixed" : "percent", value: entry.value,
      productIds, brand: scope === "brand" ? String(entry.brand) : undefined, groupId: scope === "category" ? String(entry.groupId) : undefined,
      active: entry.active, expiresAt: typeof end === "string" ? new Date(end).toISOString() : undefined };
  });
  if (new Set(offers.map(({ id }) => id)).size !== offers.length || groupIds.size !== offerGroups.length) throw Error("ID-të e ofertave duhen të jenë unike.");
  return { offers, offerGroups };
}

export function previewPrice(original: number, kind: Offer["kind"], amount: number) {
  return Math.max(0, original - (kind === "percent" ? Math.round(original * amount / 100) : amount));
}

