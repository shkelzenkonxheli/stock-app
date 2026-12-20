import { prisma } from "@/lib/prisma";

export const BUSINESS_TIME_ZONE = "Europe/Belgrade";

export function getMonthStringInTimeZone(date: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
  });

  return formatter.format(date).slice(0, 7);
}

function getTimeZoneOffsetMs(date: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  const parts = formatter.formatToParts(date);
  const values = Object.fromEntries(
    parts
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value]),
  ) as Record<string, string>;

  const zonedTimeAsUtc = Date.UTC(
    Number(values.year),
    Number(values.month) - 1,
    Number(values.day),
    Number(values.hour),
    Number(values.minute),
    Number(values.second),
  );

  return zonedTimeAsUtc - date.getTime();
}

export function getTimeZoneMonthBounds(monthString: string, timeZone: string) {
  const [year, month] = monthString.split("-").map(Number);
  const startApprox = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0));
  const endApprox = new Date(Date.UTC(year, month, 1, 0, 0, 0));
  const startOffset = getTimeZoneOffsetMs(startApprox, timeZone);
  const endOffset = getTimeZoneOffsetMs(endApprox, timeZone);

  return {
    start: new Date(startApprox.getTime() - startOffset),
    end: new Date(endApprox.getTime() - endOffset),
  };
}

export function getSalesReportPeriod(params: { month?: string | null; year?: string | null }) {
  const defaultMonth = getMonthStringInTimeZone(new Date(), BUSINESS_TIME_ZONE);
  const requestedYear = params.year?.trim() ?? "";
  const requestedMonth = params.month?.trim() ?? "";
  const yearly = /^[1-9]\d{3}$/.test(requestedYear);
  const month = /^[1-9]\d{3}-(?:0[1-9]|1[0-2])$/.test(requestedMonth) ? requestedMonth : defaultMonth;
  const key = yearly ? requestedYear : month;
  const firstMonth = yearly ? `${key}-01` : month;
  const lastMonth = yearly ? `${key}-12` : month;
  const [year, monthNumber] = firstMonth.split("-").map(Number);
  const previousMonth = new Date(Date.UTC(year, monthNumber - 2, 1)).toISOString().slice(0, 7);
  const bounds = {
    start: getTimeZoneMonthBounds(firstMonth, BUSINESS_TIME_ZONE).start,
    end: getTimeZoneMonthBounds(lastMonth, BUSINESS_TIME_ZONE).end,
  };
  const previous = yearly ? {
    start: getTimeZoneMonthBounds(`${year - 1}-01`, BUSINESS_TIME_ZONE).start,
    end: bounds.start,
  } : getTimeZoneMonthBounds(previousMonth, BUSINESS_TIME_ZONE);

  return {
    key, yearly, month, bounds, previous,
    query: new URLSearchParams(yearly ? { year: key } : { month: key }).toString(),
    label: yearly ? key : new Intl.DateTimeFormat("sq-AL", {
      timeZone: BUSINESS_TIME_ZONE, month: "long", year: "numeric",
    }).format(new Date(`${month}-01T12:00:00Z`)),
  };
}

export type SalesReport = {
  periodLabel: string;
  yearly: boolean;
  ordersCount: number;
  totalPairs: number;
  averageItemsPerOrder: number;
  activeModelsCount: number;
  topSourceLabel: string | null;
  topSourceQuantity: number;
  sourceBreakdown: Array<{ source: string; label: string; quantity: number }>;
  topModels: Array<{
    brand: string;
    name: string;
    quantity: number;
    imagePath: string | null;
    status: "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";
  }>;
  topBrands: Array<{ brand: string; quantity: number }>;
  salesSeries: Array<{ key: string; label: string; quantity: number }>;
};

export async function getSalesReport(period: ReturnType<typeof getSalesReportPeriod>) {
  const { start, end } = period.bounds;

  const [ordersCount, orderItems] = await Promise.all([
    prisma.order.count({
      where: {
        status: { not: "CANCELED" },
        createdAt: {
          gte: start,
          lt: end,
        },
      },
    }),
    prisma.orderItem.findMany({
      where: {
        order: {
          status: { not: "CANCELED" },
          createdAt: {
            gte: start,
            lt: end,
          },
        },
      },
      select: {
        quantity: true,
        order: {
          select: {
            source: true,
            createdAt: true,
          },
        },
        variant: {
          select: {
            imagePath: true,
            productId: true,
            product: {
              select: {
                brand: true,
                name: true,
              },
            },
          },
        },
      },
    }),
  ]);

  const totalPairs = orderItems.reduce((sum, item) => sum + item.quantity, 0);

  const sourceMap = orderItems.reduce(
    (acc, item) => {
      acc[item.order.source] = (acc[item.order.source] ?? 0) + item.quantity;
      return acc;
    },
    {} as Record<string, number>,
  );

  const sourceLabels: Record<string, string> = {
    INSTAGRAM: "Instagram",
    STORE: "Shitore",
    WHOLESALE: "Shumice",
  };

  const topSourceEntry =
    Object.entries(sourceMap).sort((a, b) => b[1] - a[1])[0] ?? null;

  const modelMap = orderItems.reduce(
    (acc, item) => {
      const key = `${item.variant.product.brand}|||${item.variant.product.name}`;
      const current = acc.get(key) ?? {
        brand: item.variant.product.brand,
        name: item.variant.product.name,
        quantity: 0,
        imagePath: item.variant.imagePath ?? null,
        productId: item.variant.productId,
      };
      current.quantity += item.quantity;
      if (!current.imagePath && item.variant.imagePath) {
        current.imagePath = item.variant.imagePath;
      }
      acc.set(key, current);
      return acc;
    },
    new Map<
      string,
      {
        brand: string;
        name: string;
        quantity: number;
        imagePath: string | null;
        productId: number;
      }
    >(),
  );

  const brandMap = orderItems.reduce(
    (acc, item) => {
      const key = item.variant.product.brand;
      acc.set(key, (acc.get(key) ?? 0) + item.quantity);
      return acc;
    },
    new Map<string, number>(),
  );

  const dayFormatter = new Intl.DateTimeFormat("sq-AL", {
    timeZone: BUSINESS_TIME_ZONE, day: "2-digit", month: "2-digit",
  });
  const monthKeyFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: BUSINESS_TIME_ZONE, year: "numeric", month: "2-digit",
  });
  const seriesMap = orderItems.reduce(
    (acc, item) => {
      const key = period.yearly ? monthKeyFormatter.format(item.order.createdAt).slice(0, 7)
        : dayFormatter.format(item.order.createdAt);

      acc.set(key, (acc.get(key) ?? 0) + item.quantity);
      return acc;
    },
    new Map<string, number>(),
  );

  const productIds = [...new Set([...modelMap.values()].map((item) => item.productId))];
  const relatedProducts = productIds.length
    ? await prisma.product.findMany({
        where: {
          id: {
            in: productIds,
          },
        },
        select: {
          id: true,
          variants: {
            select: {
              stock: true,
            },
          },
        },
      })
    : [];

  const productStatusMap = new Map<
    number,
    "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK"
  >(
    relatedProducts.map((product) => {
      const totalStock = product.variants.reduce(
        (sum, variant) => sum + variant.stock,
        0,
      );
      const lowStockVariants = product.variants.filter(
        (variant) => variant.stock > 0 && variant.stock <= 3,
      ).length;

      if (totalStock <= 0) {
        return [product.id, "OUT_OF_STOCK"];
      }

      if (totalStock <= 6 || lowStockVariants > 0) {
        return [product.id, "LOW_STOCK"];
      }

      return [product.id, "IN_STOCK"];
    }),
  );

  const topModels = [...modelMap.values()]
    .sort((a, b) => b.quantity - a.quantity)
    .map((item) => ({
      brand: item.brand,
      name: item.name,
      quantity: item.quantity,
      imagePath: item.imagePath,
      status: productStatusMap.get(item.productId) ?? "IN_STOCK",
    }));

  const sourceBreakdown = (["INSTAGRAM", "STORE", "WHOLESALE"] as const).map(
    (source) => ({
      source,
      label: sourceLabels[source],
      quantity: sourceMap[source] ?? 0,
    }),
  );

  const topBrands = [...brandMap.entries()]
    .map(([brand, quantity]) => ({ brand, quantity }))
    .sort((a, b) => b.quantity - a.quantity)
    .slice(0, 8);

  const monthFormatter = new Intl.DateTimeFormat("sq-AL", { month: "short", timeZone: "UTC" });
  const salesSeries = period.yearly ? Array.from({ length: 12 }, (_, index) => {
    const key = `${period.key}-${String(index + 1).padStart(2, "0")}`;
    return { key, label: monthFormatter.format(new Date(`${key}-01T12:00:00Z`)), quantity: seriesMap.get(key) ?? 0 };
  }) : [...seriesMap.entries()]
    .map(([key, quantity]) => ({ key, label: key.slice(0, 2), quantity }))
    .sort((a, b) => a.label.localeCompare(b.label));

  return {
    periodLabel: period.label,
    yearly: period.yearly,
    ordersCount,
    totalPairs,
    averageItemsPerOrder: ordersCount > 0 ? totalPairs / ordersCount : 0,
    activeModelsCount: modelMap.size,
    topSourceLabel: topSourceEntry ? sourceLabels[topSourceEntry[0]] : null,
    topSourceQuantity: topSourceEntry?.[1] ?? 0,
    sourceBreakdown,
    topModels,
    topBrands,
    salesSeries,
  } satisfies SalesReport;
}
