export const CATALOG_LIMITS = [12, 24, 48] as const;

export const CATALOG_SORTS = ['newest', 'bestselling', 'price_asc', 'price_desc'] as const;

export type CatalogLimit = (typeof CATALOG_LIMITS)[number];
export type CatalogSort = (typeof CATALOG_SORTS)[number];
