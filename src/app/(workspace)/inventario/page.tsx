import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import {
  InventoryCard,
  type InventoryProduct,
  type SavedInventoryEntry,
} from "@/components/inventory-card";
import { loadLatestInventoryQuantities } from "@/lib/inventory-data";
import { orderInventoryProductsByCategory } from "@/lib/inventory";

function bogotaTurnDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

type InventoryPageProps = {
  searchParams: Promise<{ area?: string | string[] }>;
};

export default function InventoryPage(props: InventoryPageProps) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-md px-5 py-10">
          Cargando inventario…
        </main>
      }
    >
      <InventoryContent {...props} />
    </Suspense>
  );
}

async function InventoryContent({
  searchParams,
}: InventoryPageProps) {
  await connection();
  let supabase;
  try {
    supabase = await createServerSupabase();
  } catch {
    return (
      <main className="mx-auto max-w-md px-5 py-10">
        <h1 className="text-2xl font-bold">Configuración pendiente</h1>
        <p className="mt-3 text-[var(--muted)]">
          Añade las variables de Supabase antes de iniciar el inventario.
        </p>
        <Link className="mt-6 inline-block rounded-xl bg-[var(--brand)] px-5 py-3 font-bold text-white" href="/">
          Volver
        </Link>
      </main>
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, name")
    .eq("id", user.id)
    .single();
  if (!profile) redirect("/login");

  const requestedArea = (await searchParams).area;
  const requestedAreaValue = Array.isArray(requestedArea)
    ? requestedArea[0]
    : requestedArea;
  const allowedAdminAreas = ["cocina", "bar", "mesero"];
  const area =
    profile.role === "admin"
      ? allowedAdminAreas.includes(requestedAreaValue ?? "")
        ? requestedAreaValue
        : "cocina"
      : profile.role;

  const [categoryResult, productResult] = await Promise.all([
    supabase
      .from("categories")
      .select("id,name,sort_order")
      .eq("area", area)
      .eq("active", true)
      .order("sort_order"),
    supabase
      .from("products")
      .select("id,name,minimum,unit,measurement_type,scale_minimum,category_id,supplier,order_name,sort_order")
      .eq("area", area)
      .eq("active", true)
      .order("sort_order"),
  ]);

  if (categoryResult.error || productResult.error) {
    return (
      <main className="mx-auto max-w-3xl px-5 py-10">
        <h1 className="text-3xl font-semibold">No se pudo cargar el catálogo</h1>
        <p className="mt-3 text-[var(--muted)]">
          Verifica tu conexión e inténtalo de nuevo.
        </p>
      </main>
    );
  }
  const categories = categoryResult.data;
  const products = productResult.data;
  let latestQuantities: Map<string, number>;
  try {
    latestQuantities = await loadLatestInventoryQuantities(
      supabase,
      area,
      (products ?? []).map((product) => product.id),
    );
  } catch {
    return (
      <main className="mx-auto max-w-3xl px-5 py-10">
        <h1 className="text-3xl font-semibold">No se pudo consultar el último cierre</h1>
        <p className="mt-3 text-[var(--muted)]">
          Verifica la conexión e inténtalo de nuevo.
        </p>
      </main>
    );
  }

  const mappedCategories = new Map(
    (categories ?? []).map((category) => [category.id, category.name]),
  );

  const orderedProducts =
    area === "cocina"
      ? orderInventoryProductsByCategory(products ?? [], categories ?? [])
      : products ?? [];
  const inventoryProducts: InventoryProduct[] = orderedProducts.map(
    (product) => ({
      id: product.id,
      name: product.name,
      category: mappedCategories.get(product.category_id) ?? "General",
      minimum: product.minimum,
      unit: product.unit,
      measurementType: product.measurement_type ?? "units",
      scaleMinimum: product.scale_minimum,
      supplier: product.supplier,
      orderName: product.order_name,
      previousQuantity: latestQuantities.get(product.id) ?? null,
      prepared: mappedCategories.get(product.category_id) === "Preparados",
    }),
  );

  const { data: existing, error: existingError } = await supabase
    .from("inventory_sessions")
    .select("id")
    .eq("area", area)
    .eq("owner_id", user.id)
    .eq("status", "open")
    .order("opened_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (existingError) {
    return (
      <main className="mx-auto max-w-3xl px-5 py-10">
        <h1 className="text-3xl font-semibold">No se pudo abrir el inventario</h1>
        <p className="mt-3 text-[var(--muted)]">
          Verifica tu conexión e inténtalo de nuevo.
        </p>
      </main>
    );
  }

  let sessionId = existing?.id;
  if (!sessionId) {
    const { data: created, error } = await supabase
      .from("inventory_sessions")
      .insert({
        area,
        owner_id: user.id,
        turn_date: bogotaTurnDate(),
        status: "open",
      })
      .select("id")
      .single();
    if (error) {
      return (
        <main className="mx-auto max-w-md px-5 py-10">
          <h1 className="text-2xl font-bold">No se pudo abrir el inventario</h1>
          <p className="mt-3 text-[var(--muted)]">{error.message}</p>
        </main>
      );
    }
    sessionId = created.id;
  }

  const { data: savedEntries, error: savedEntriesError } = await supabase
    .from("inventory_entries")
    .select("product_id,quantity,level_value,quantity_source,entry_status,action,novelty")
    .eq("session_id", sessionId);
  if (savedEntriesError) {
    return (
      <main className="mx-auto max-w-3xl px-5 py-10">
        <h1 className="text-3xl font-semibold">No se pudo reanudar el inventario</h1>
        <p className="mt-3 text-[var(--muted)]">
          Verifica la conexión e inténtalo de nuevo.
        </p>
      </main>
    );
  }
  const initialEntries: Record<string, SavedInventoryEntry> = {};
  for (const entry of savedEntries ?? []) {
    if (!entry.product_id) continue;
    initialEntries[entry.product_id] = {
      quantity: entry.quantity,
      levelValue: entry.level_value,
      quantitySource: entry.quantity_source,
      entryStatus: entry.entry_status,
      action: entry.action,
      novelty: entry.novelty,
    };
  }

  return (
    <div>
      {profile.role === "admin" && (
        <nav
          aria-label="Área del inventario"
          className="mx-auto flex max-w-md gap-2 px-4 pt-4"
        >
          {["cocina", "bar", "mesero"].map((option) => (
            <Link
              key={option}
              href={`/inventario?area=${option}`}
              className={`min-h-11 flex-1 rounded-xl border px-2 text-center text-sm font-bold leading-[44px] ${
                area === option
                  ? "border-[var(--brand)] bg-green-50 text-[var(--brand-dark)]"
                  : "border-[var(--line)] bg-white"
              }`}
            >
              {option[0].toUpperCase() + option.slice(1)}
            </Link>
          ))}
        </nav>
      )}
      <InventoryCard
        key={sessionId}
        sessionId={sessionId}
        products={inventoryProducts}
        initialEntries={initialEntries}
        groupedByCategory={area === "cocina"}
      />
    </div>
  );
}
