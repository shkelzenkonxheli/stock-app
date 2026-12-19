export type StoreBanner = { url: string; published: boolean; mobileUrl?: string; href?: string };

export function brandDestination(brand: string) {
  return "/produktet?" + new URLSearchParams({ brand: brand.trim().toLocaleLowerCase("sq") });
}

function validDestination(href: string) {
  if (/^\/(?:produktet(?:\/(?:[1-9]\d{0,9})|\?(?:category=[1-9]\d{0,9}|sort=new|offers=1))?|)$/.test(href)) return true;
  if (!href.startsWith("/produktet?brand=") || href.length > 512) return false;
  const brand = new URLSearchParams(href.slice(href.indexOf("?") + 1)).get("brand");
  return !!brand && brand.length <= 100 && !/[\u0000-\u001f\u007f]/.test(brand) && brandDestination(brand) === href;
}

function cloudinary(value: unknown) {
  if (typeof value !== "string" || value.length > 1024) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "res.cloudinary.com" && !url.username && !url.password &&
      /^\/[^/]+\/image\/upload\//.test(url.pathname) ? url.href : null;
  } catch { return null; }
}

export function parseBanners(value: unknown): StoreBanner[] | null {
  if (!Array.isArray(value) || value.length > 8) return null;
  const banners: StoreBanner[] = [];
  for (const entry of value) {
    if (!entry || typeof entry.published !== "boolean") return null;
    const url = cloudinary(entry.url);
    const mobileUrl = entry.mobileUrl === undefined ? undefined : cloudinary(entry.mobileUrl);
    const href = entry.href ?? (typeof entry.brand === "string" ? brandDestination(entry.brand) : undefined);
    if (!url || mobileUrl === null || banners.some((banner) => banner.url === url)) return null;
    if (href !== undefined && (typeof href !== "string" || !validDestination(href))) return null;
    banners.push({ url, published: entry.published, ...(mobileUrl ? { mobileUrl } : {}), ...(href ? { href } : {}) });
  }
  return banners;
}

