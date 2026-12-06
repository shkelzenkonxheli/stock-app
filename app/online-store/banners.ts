export type StoreBanner = { url: string; published: boolean; mobileUrl?: string; href?: string };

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
    const href = entry.href;
    if (!url || mobileUrl === null || banners.some((banner) => banner.url === url)) return null;
    if (href !== undefined && (typeof href !== "string" || !/^\/(?:produktet(?:\/(?:[1-9]\d{0,9})|\?(?:category=[1-9]\d{0,9}|sort=new|offers=1))?|)$/.test(href))) return null;
    banners.push({ url, published: entry.published, ...(mobileUrl ? { mobileUrl } : {}), ...(href ? { href } : {}) });
  }
  return banners;
}

