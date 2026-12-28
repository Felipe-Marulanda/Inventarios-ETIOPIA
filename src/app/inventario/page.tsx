import { redirect } from "next/navigation";
import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase/server";
import { InventoryCard, type InventoryProduct } from "@/components/inventory-card";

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

export default async function InventoryPage() {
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

  const { data: categories } = await supabase
    .from("categories")
    .select("id,name")
    .eq("area", profile.role)
    .eq("active", true)
    .order("sort_order");

  const { data: products } = await supabase
    .from("products")
    .select("id,name,minimum,category_id,supplier")
    .eq("area", profile.role)
    .eq("active", true)
    .order("sort_order");

  const mappedCategories = new Map(
    (categories ?? []).map((category) => [category.id, category.name]),
  );

  const inventoryProducts: InventoryProduct[] = (products ?? []).map(
    (product) => ({
      id: product.id,
      name: product.name,
      category: mappedCategories.get(product.category_id) ?? "General",
      minimum: product.minimum,
      supplier: product.supplier,
      prepared: mappedCategories.get(product.category_id) === "Preparados",
    }),
  );

  const { data: existing } = await supabase
    .from("inventory_sessions")
    .select("id")
    .eq("area", profile.role)
    .eq("owner_id", user.id)
    .eq("status", "open")
    .order("opened_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  let sessionId = existing?.id;
  if (!sessionId) {
    const { data: created, error } = await supabase
      .from("inventory_sessions")
      .insert({
        area: profile.role,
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

  return (
    <InventoryCard
      sessionId={sessionId}
      products={inventoryProducts}
    />
  );
}
