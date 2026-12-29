import type { OrderPreview } from "@/types/orders.types";
import type { StoreConfig } from "@/types/catalog.types";
export function deckQuantity(
  quote: OrderPreview | null | undefined,
  categories: StoreConfig["categories"] = [],
) {
  const ids = new Set(
    categories
      .filter((c) => ["TAROT", "ORACLE", "LENORMAND"].includes(c.code))
      .map((c) => c.id),
  );
  return (
    quote?.items.reduce(
      (sum, item) =>
        sum +
        (ids.has(item.categoryId) && item.stockModeAtBuy !== "PRE_ORDER"
          ? item.quantity
          : 0),
      0,
    ) ?? 0
  );
}
