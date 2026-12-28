type CategoryOrder = { id: string; sort_order: number };
type CategorizedProduct = {
  category_id: string | null;
  name: string;
  sort_order: number;
};

export function orderInventoryProductsByCategory<T extends CategorizedProduct>(
  products: readonly T[],
  categories: readonly CategoryOrder[],
): T[] {
  const categoryOrder = new Map(
    categories.map((category) => [category.id, category.sort_order]),
  );

  return [...products].sort((a, b) => {
    const aCategoryOrder =
      a.category_id === null
        ? Number.MAX_SAFE_INTEGER
        : (categoryOrder.get(a.category_id) ?? Number.MAX_SAFE_INTEGER);
    const bCategoryOrder =
      b.category_id === null
        ? Number.MAX_SAFE_INTEGER
        : (categoryOrder.get(b.category_id) ?? Number.MAX_SAFE_INTEGER);

    return (
      aCategoryOrder - bCategoryOrder ||
      a.sort_order - b.sort_order ||
      a.name.localeCompare(b.name, "es")
    );
  });
}

export function parseInventoryIndex(
  value: string | null,
  productCount: number,
): number {
  const index = value === null ? 0 : Number(value);
  return Number.isInteger(index) && index >= 0 && index < productCount
    ? index
    : 0;
}

export function parseQuantity(value: string): number {
  const normalized = value.trim().replace(",", ".");
  if (!normalized) return 0;

  const fractionMap: Record<string, number> = {
    "¼": 0.25,
    "½": 0.5,
    "¾": 0.75,
  };
  if (fractionMap[normalized]) return fractionMap[normalized];

  if (/^\d+\s+[¼½¾]$/.test(normalized)) {
    const [whole, fraction] = normalized.split(/\s+/);
    return Number(whole) + (fractionMap[fraction] ?? 0);
  }

  if (/^\d+[¼½¾]$/.test(normalized)) {
    const whole = normalized.slice(0, -1);
    const fraction = normalized.slice(-1);
    return Number(whole) + (fractionMap[fraction] ?? 0);
  }

  if (/^\d+\s*\/\s*\d+$/.test(normalized)) {
    const [numerator, denominator] = normalized
      .split("/")
      .map((part) => Number(part.trim()));
    return denominator === 0 ? 0 : numerator / denominator;
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function quantityAction(quantity: number, minimum: number | null) {
  if (minimum !== null && quantity < minimum) return "Pedir";
  if (quantity === 0) return "Pedir";
  return "Igual";
}
