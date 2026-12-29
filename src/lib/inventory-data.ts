import type { createServerSupabase } from "@/lib/supabase/server";

type ServerSupabase = Awaited<ReturnType<typeof createServerSupabase>>;

const knownQuantitySources = ["entered", "carried", "legacy", "level"] as const;

export function inventoryCategoryKey(area: string, category: string) {
  return `${area}\u0000${category}`;
}

export function resolveSnapshotCategory(
  area: string,
  snapshot: Record<string, unknown>,
  currentCategory: { name: string; sortOrder: number } | undefined,
  categoryOrder: ReadonlyMap<string, number>,
) {
  const captured = snapshot.categoryCaptured === true;
  const rawCategory =
    typeof snapshot.category === "string" ? snapshot.category.trim() : "";
  const category =
    rawCategory && (rawCategory !== "General" || captured)
      ? rawCategory
      : captured
        ? ""
        : currentCategory?.name ?? "";
  const snapshotSortOrder =
    typeof snapshot.categorySortOrder === "number" &&
    Number.isFinite(snapshot.categorySortOrder)
      ? snapshot.categorySortOrder
      : undefined;
  const sortOrder = category
    ? snapshotSortOrder ??
      categoryOrder.get(inventoryCategoryKey(area, category)) ??
      (category === currentCategory?.name ? currentCategory.sortOrder : null)
    : null;

  return {
    category: category || null,
    categorySortOrder: sortOrder,
  };
}

export function resolveInventoryQuantity(
  enteredQuantity: number | null,
  action: string,
  previousQuantity: number | undefined,
) {
  if (enteredQuantity !== null) {
    return { quantity: enteredQuantity, quantitySource: "entered" as const };
  }
  if (action === "Igual" && previousQuantity !== undefined) {
    return { quantity: previousQuantity, quantitySource: "carried" as const };
  }
  return { quantity: null, quantitySource: "none" as const };
}

export async function loadCurrentProductCategories(
  supabase: ServerSupabase,
  productIds: readonly string[],
) {
  const categoriesByProduct = new Map<
    string,
    { name: string; sortOrder: number }
  >();
  if (!productIds.length) return categoriesByProduct;

  const { data: products, error: productsError } = await supabase
    .from("products")
    .select("id,category_id")
    .in("id", [...productIds]);
  if (productsError) {
    throw new Error("No se pudieron consultar las categorías actuales.");
  }

  const categoryIds = [
    ...new Set(
      (products ?? [])
        .map((product) => product.category_id)
        .filter((categoryId): categoryId is string => categoryId !== null),
    ),
  ];
  if (!categoryIds.length) return categoriesByProduct;

  const { data: categories, error: categoriesError } = await supabase
    .from("categories")
    .select("id,name,sort_order")
    .in("id", categoryIds)
    .eq("active", true);
  if (categoriesError) {
    throw new Error("No se pudieron consultar las categorías actuales.");
  }
  const categoryById = new Map(
    (categories ?? []).map((category) => [
      category.id,
      { name: category.name, sortOrder: category.sort_order },
    ]),
  );
  for (const product of products ?? []) {
    if (!product.category_id) continue;
    const category = categoryById.get(product.category_id);
    if (category) categoriesByProduct.set(product.id, category);
  }

  return categoriesByProduct;
}

export async function loadCurrentCategoryOrder(
  supabase: ServerSupabase,
  areas: readonly string[],
) {
  const sortOrderByCategory = new Map<string, number>();
  if (!areas.length) return sortOrderByCategory;

  const { data, error } = await supabase
    .from("categories")
    .select("area,name,sort_order")
    .in("area", [...new Set(areas)])
    .eq("active", true);
  if (error) {
    throw new Error("No se pudo consultar el orden actual de las categorías.");
  }
  for (const category of data ?? []) {
    sortOrderByCategory.set(
      inventoryCategoryKey(category.area, category.name),
      category.sort_order,
    );
  }
  return sortOrderByCategory;
}

export async function loadLatestInventoryQuantities(
  supabase: ServerSupabase,
  area: string,
  productIds: readonly string[],
) {
  const quantities = new Map<string, number>();
  if (!productIds.length) return quantities;

  const { data, error } = await supabase
    .from("inventory_entries")
    .select(
      "product_id,quantity,level_value,quantity_source,inventory_sessions!inner(id,area,status,closed_at)",
    )
    .in("product_id", [...productIds])
    .in("quantity_source", [...knownQuantitySources])
    .eq("inventory_sessions.area", area)
    .eq("inventory_sessions.status", "closed")
    .order("closed_at", {
      referencedTable: "inventory_sessions",
      ascending: false,
    })
    .order("id", {
      referencedTable: "inventory_sessions",
      ascending: false,
    });

  if (error) throw new Error("No se pudo consultar la cantidad del último cierre.");

  for (const entry of data ?? []) {
    if (entry.product_id && !quantities.has(entry.product_id)) {
      if (entry.quantity_source === "level" && entry.level_value !== null) {
        quantities.set(entry.product_id, entry.level_value);
      } else if (entry.quantity !== null) {
        quantities.set(entry.product_id, entry.quantity);
      }
    }
  }
  return quantities;
}
