"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Area = "cocina" | "bar" | "mesero";
type Role = Area | "admin";
type Product = {
  id: string;
  area: Area;
  category_id: string | null;
  name: string;
  supplier: string | null;
  unit: string;
  minimum: number | null;
  measurement_type: "units" | "scale";
  scale_minimum: number | null;
  order_name: string | null;
  sort_order: number;
  active: boolean;
};
type Category = { id: string; name: string };
type ProductForm = {
  name: string;
  category: string;
  newCategoryName: string;
  supplier: string;
  newSupplierName: string;
  unit: string;
  minimum: string;
  measurementType: "units" | "scale";
  scaleMinimum: string;
  orderName: string;
};

const createCategoryOption = "__create_category__";
const createSupplierOption = "__create_supplier__";
const areaOptions: { value: Area; label: string }[] = [
  { value: "cocina", label: "Cocina" },
  { value: "bar", label: "Bar" },
  { value: "mesero", label: "Meseros" },
];
const emptyForm: ProductForm = {
  name: "",
  category: "",
  newCategoryName: "",
  supplier: "",
  newSupplierName: "",
  unit: "unidad",
  minimum: "",
  measurementType: "units",
  scaleMinimum: "",
  orderName: "",
};
const inputClass =
  "min-h-12 w-full rounded-xl border border-[var(--line)] bg-[var(--control)] px-4";

export function ProductManager({ role }: { role: Role }) {
  const [area, setArea] = useState<Area>(role === "admin" ? "cocina" : role);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [form, setForm] = useState<ProductForm>(emptyForm);
  const [editingId, setEditingId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pendingId, setPendingId] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  const load = useCallback(async () => {
    const supabase = createClient();
    const [categoryResult, productResult] = await Promise.all([
      supabase
        .from("categories")
        .select("id,name")
        .eq("area", area)
        .order("sort_order")
        .order("name"),
      supabase
        .from("products")
        .select(
          "id,area,category_id,name,supplier,unit,minimum,measurement_type,scale_minimum,order_name,sort_order,active",
        )
        .eq("area", area)
        .order("sort_order")
        .order("name"),
    ]);

    if (categoryResult.error || productResult.error) {
      throw new Error("No se pudieron cargar los productos.");
    }
    return {
      categories: categoryResult.data ?? [],
      products: productResult.data ?? [],
    };
  }, [area]);

  useEffect(() => {
    let current = true;
    void load()
      .then((data) => {
        if (!current) return;
        setCategories(data.categories);
        setProducts(data.products);
        setError("");
      })
      .catch(() => {
        if (current) {
          setError("No se pudieron cargar los productos. Intenta de nuevo.");
        }
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [load]);

  async function refresh() {
    setLoading(true);
    try {
      const data = await load();
      setCategories(data.categories);
      setProducts(data.products);
      setError("");
    } catch {
      setError("No se pudieron cargar los productos. Intenta de nuevo.");
    } finally {
      setLoading(false);
    }
  }

  function updateForm(field: keyof ProductForm, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function edit(product: Product) {
    const category = categories.find((item) => item.id === product.category_id);
    setEditingId(product.id);
    setForm({
      name: product.name,
      category: category?.id ?? "",
      newCategoryName: "",
      supplier: product.supplier ?? "",
      newSupplierName: "",
      unit: product.unit,
      minimum: product.minimum?.toString() ?? "",
      measurementType: product.measurement_type ?? "units",
      scaleMinimum: product.scale_minimum?.toString() ?? "",
      orderName: product.order_name ?? "",
    });
    setSaved("");
    setError("");
  }

  function resetForm() {
    setEditingId("");
    setForm(emptyForm);
  }

  async function saveProduct(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSaved("");
    const supabase = createClient();
    let createdCategoryId = "";

    try {
      if (
        form.supplier === createSupplierOption &&
        !form.newSupplierName.trim()
      ) {
        setError("Escribe el nombre del proveedor nuevo.");
        return;
      }

      let categoryId: string | null = null;
      if (form.category === createCategoryOption) {
        const categoryName = form.newCategoryName.trim();
        if (!categoryName) {
          setError("Escribe un nombre para la categoría nueva.");
          return;
        }
        const existing = categories.find(
          (category) =>
            category.name.toLocaleLowerCase("es") ===
            categoryName.toLocaleLowerCase("es"),
        );
        if (existing) {
          categoryId = existing.id;
        } else {
          const { data: createdCategory, error: categoryError } = await supabase
            .from("categories")
            .insert({
              area,
              name: categoryName,
              sort_order: categories.length + 1,
            })
            .select("id,name")
            .single();

          if (categoryError?.code === "23505") {
            const { data: duplicate, error: duplicateError } = await supabase
              .from("categories")
              .select("id")
              .eq("area", area)
              .eq("name", categoryName)
              .single();
            if (duplicateError) throw duplicateError;
            categoryId = duplicate.id;
          } else if (categoryError) {
            throw categoryError;
          } else {
            categoryId = createdCategory.id;
            createdCategoryId = createdCategory.id;
            setCategories((current) => [...current, createdCategory]);
          }
        }
      } else {
        categoryId = form.category || null;
      }

      const values = {
        area,
        category_id: categoryId,
        name: form.name.trim(),
        supplier:
          (form.supplier === createSupplierOption
            ? form.newSupplierName
            : form.supplier
          ).trim() || null,
            unit: form.measurementType === "scale"
              ? "escala"
              : form.unit.trim() || "unidad",
            minimum: form.measurementType === "units"
              ? form.minimum === "" ? null : Number(form.minimum)
              : null,
            measurement_type: form.measurementType,
            scale_minimum:
              form.measurementType === "scale" && form.scaleMinimum !== ""
                ? Number(form.scaleMinimum)
                : null,
        order_name: form.orderName.trim() || null,
      };
      const result = editingId
        ? await supabase
            .from("products")
            .update(values)
            .eq("id", editingId)
        : await supabase.from("products").insert({
            ...values,
            sort_order: products.length + 1,
          });

      if (result.error) {
        if (result.error.code === "23505") {
          throw new Error("Ya existe un producto con ese nombre en esta área.");
        }
        throw result.error;
      }

      setSaved(editingId ? "Cambios guardados." : "Producto creado.");
      resetForm();
      await refresh();
    } catch {
      if (createdCategoryId) {
        const { error: cleanupError } = await supabase
          .from("categories")
          .delete()
          .eq("id", createdCategoryId);
        if (cleanupError) {
          setError(
            cleanupError.code === "23503"
              ? "No se pudo confirmar el guardado; la categoría se conserva porque aún tiene productos."
              : "No se pudo guardar el producto ni limpiar la categoría vacía.",
          );
          return;
        }
        setCategories((current) =>
          current.filter((category) => category.id !== createdCategoryId),
        );
      }
      setError("No se pudo guardar el producto. Revisa los datos e inténtalo de nuevo.");
    } finally {
      setSaving(false);
    }
  }

  async function setProductActive(product: Product, active: boolean) {
    setPendingId(product.id);
    setError("");
    setSaved("");
    const { error: updateError } = await createClient()
      .from("products")
      .update({ active })
      .eq("id", product.id);

    if (updateError) {
      setError(
        active
          ? "No se pudo restaurar el producto."
          : "No se pudo eliminar el producto.",
      );
      setPendingId("");
      return;
    }

    setSaved(active ? "Producto restaurado." : "Producto eliminado.");
    await refresh();
    setPendingId("");
  }

  const visibleProducts = products.filter(
    (product) => showArchived || product.active,
  );
  const usedCategoryIds = new Set(
    products
      .map((product) => product.category_id)
      .filter((categoryId): categoryId is string => categoryId !== null),
  );
  const selectableCategories = categories.filter((category) =>
    usedCategoryIds.has(category.id),
  );
  const categoryNames = new Map(
    categories.map((category) => [category.id, category.name]),
  );
  const supplierOptions = [
    ...new Set(
      products
        .map((product) => product.supplier?.trim())
        .filter((supplier): supplier is string => Boolean(supplier)),
    ),
  ].sort((a, b) => a.localeCompare(b, "es"));

  return (
    <main className="mx-auto max-w-[1400px]">
      <div>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-[var(--brand)]">
            Catálogo del equipo
          </p>
          <h1 className="mt-1 text-4xl font-semibold">Productos</h1>
          <p className="mt-2 max-w-xl text-[var(--muted)]">
            Mantén al día los productos que aparecen en el conteo de cada turno.
          </p>
        </div>
        {role === "admin" ? (
          <label className="min-w-44 text-sm font-semibold">
            Área
            <select
              value={area}
              onChange={(event) => {
                        setLoading(true);
                setArea(event.target.value as Area);
                resetForm();
              }}
              className={`mt-2 ${inputClass}`}
            >
              {areaOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="rounded-lg bg-[var(--control)] px-4 py-3 text-sm font-semibold">
            {areaOptions.find((option) => option.value === area)?.label}
          </p>
        )}
      </header>

      {(error || saved) && (
        <p
          role={error ? "alert" : "status"}
          className={`mt-5 rounded-xl p-3 text-sm font-semibold ${
            error
              ? "bg-[#f7e7e3] text-[var(--danger)]"
              : "bg-[#e5eee5] text-[var(--brand-dark)]"
          }`}
        >
          {error || saved}
        </p>
      )}

      <div className="mt-7 grid items-start gap-7 xl:grid-cols-[minmax(320px,0.72fr)_minmax(0,1.28fr)]">
        <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6">
          <h2 className="text-2xl font-semibold">
            {editingId ? "Editar producto" : "Agregar producto"}
          </h2>
          <form className="mt-5 grid gap-4" onSubmit={saveProduct}>
            <label className="text-sm font-semibold">
              Nombre
              <input
                required
                maxLength={100}
                value={form.name}
                onChange={(event) => updateForm("name", event.target.value)}
                className={`mt-2 ${inputClass}`}
              />
            </label>
            <label className="text-sm font-semibold">
              Categoría
              <select
                value={form.category}
                onChange={(event) => {
                  updateForm("category", event.target.value);
                  if (event.target.value !== createCategoryOption) {
                    updateForm("newCategoryName", "");
                  }
                }}
                disabled={loading || saving}
                className={`mt-2 ${inputClass}`}
              >
                <option value="">Sin categoría</option>
                {selectableCategories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
                <option value={createCategoryOption}>
                  Crear categoría nueva…
                </option>
              </select>
              {form.category === createCategoryOption && (
                <input
                  required
                  maxLength={80}
                  value={form.newCategoryName}
                  disabled={saving}
                  onChange={(event) =>
                    updateForm("newCategoryName", event.target.value)
                  }
                  className={`mt-2 ${inputClass}`}
                  placeholder="Nombre de la nueva categoría"
                />
              )}
            </label>
            <label className="text-sm font-semibold">
              Tipo de cantidad
              <select
                value={form.measurementType}
                onChange={(event) =>
                  updateForm(
                    "measurementType",
                    event.target.value as "units" | "scale",
                  )
                }
                className={`mt-2 ${inputClass}`}
              >
                <option value="units">Unidades</option>
                <option value="scale">Escala de capacidad</option>
              </select>
            </label>
            {form.measurementType === "scale" ? (
              <label className="text-sm font-semibold">
                Mínimo (opcional)
                <select
                  value={form.scaleMinimum}
                  onChange={(event) =>
                    updateForm("scaleMinimum", event.target.value)
                  }
                  className={`mt-2 ${inputClass}`}
                >
                  <option value="">Sin mínimo</option>
                  {["Poquito", "Casi medio", "Medio", "Más de medio", "Lleno"].map(
                    (level, index) => (
                      <option key={level} value={String(index)}>
                        {level}
                      </option>
                    ),
                  )}
                </select>
              </label>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <label className="text-sm font-semibold">
                  Unidad
                  <input
                    required
                    maxLength={40}
                    value={form.unit}
                    onChange={(event) => updateForm("unit", event.target.value)}
                    className={`mt-2 ${inputClass}`}
                  />
                </label>
                <label className="text-sm font-semibold">
                  Mínimo
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={form.minimum}
                    onChange={(event) =>
                      updateForm("minimum", event.target.value)
                    }
                    className={`mt-2 ${inputClass}`}
                  />
                </label>
              </div>
            )}
            <label className="text-sm font-semibold">
              Proveedor
              <select
                value={form.supplier}
                onChange={(event) => {
                  updateForm("supplier", event.target.value);
                  if (event.target.value !== createSupplierOption) {
                    updateForm("newSupplierName", "");
                  }
                }}
                className={`mt-2 ${inputClass}`}
              >
                <option value="">Sin proveedor</option>
                {supplierOptions.map((supplier) => (
                  <option key={supplier} value={supplier}>
                    {supplier}
                  </option>
                ))}
                <option value={createSupplierOption}>
                  Agregar proveedor nuevo…
                </option>
              </select>
              {form.supplier === createSupplierOption && (
                <input
                  required
                  maxLength={100}
                  value={form.newSupplierName}
                  disabled={saving}
                  onChange={(event) =>
                    updateForm("newSupplierName", event.target.value)
                  }
                  className={`mt-2 ${inputClass}`}
                  placeholder="Nombre del proveedor"
                />
              )}
            </label>
            <label className="text-sm font-semibold">
              Nombre para el pedido
              <input
                maxLength={100}
                value={form.orderName}
                onChange={(event) => updateForm("orderName", event.target.value)}
                className={`mt-2 ${inputClass}`}
              />
            </label>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={saving}
                className="min-h-12 flex-1 rounded-xl bg-[var(--brand)] px-4 font-bold text-white hover:bg-[var(--brand-dark)] disabled:opacity-60"
              >
                {saving
                  ? "Guardando…"
                  : editingId
                    ? "Guardar cambios"
                    : "Agregar producto"}
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="min-h-12 rounded-xl border border-[var(--line)] px-4 font-semibold"
                >
                  Cancelar
                </button>
              )}
            </div>
          </form>
        </section>

        <section>
          <div className="flex min-h-12 flex-wrap items-center justify-between gap-3">
            <h2 className="text-2xl font-semibold">
              Lista{" "}
              <span className="font-sans text-base font-medium text-[var(--muted)]">
                {visibleProducts.length}
              </span>
            </h2>
            <button
              type="button"
              onClick={() => setShowArchived((current) => !current)}
              className="min-h-11 rounded-xl border border-[var(--line)] px-3 text-sm font-semibold"
            >
              {showArchived ? "Ocultar archivados" : "Ver archivados"}
            </button>
          </div>

          {loading ? (
            <p className="mt-4 rounded-2xl bg-[var(--surface)] p-5 text-[var(--muted)]">
              Cargando productos…
            </p>
          ) : visibleProducts.length === 0 ? (
            <p className="mt-4 rounded-2xl bg-[var(--surface)] p-5 text-[var(--muted)]">
              {showArchived
                ? "Aún no hay productos en esta área."
                : "No hay productos activos. Agrega el primero desde el formulario."}
            </p>
          ) : (
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {visibleProducts.map((product) => (
                <article
                  key={product.id}
                  className={`rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 ${
                    product.active ? "" : "opacity-75"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--brand)]">
                        {categoryNames.get(product.category_id ?? "") ?? "General"}
                      </p>
                      <h3 className="mt-1 truncate text-xl font-semibold">
                        {product.name}
                      </h3>
                      <p className="mt-2 text-sm text-[var(--muted)]">
                        {product.measurement_type === "scale"
                          ? product.scale_minimum == null
                            ? "Escala · Sin mínimo"
                            : `Escala · Mínimo ${
                                ["Poquito", "Casi medio", "Medio", "Más de medio", "Lleno"][
                                  product.scale_minimum
                                ]
                              }`
                          : product.minimum == null
                            ? "Sin mínimo"
                            : `Mínimo ${product.minimum} ${product.unit === "unidad" && product.minimum !== 1 ? "unidades" : product.unit}`}
                        {product.supplier ? ` · ${product.supplier}` : ""}
                      </p>
                    </div>
                    {!product.active && (
                      <span className="shrink-0 rounded-full bg-[var(--control)] px-3 py-1 text-xs font-semibold text-[var(--muted)]">
                        Archivado
                      </span>
                    )}
                  </div>
                  <div className="mt-4 flex gap-2 border-t border-[var(--line)] pt-3">
                    {product.active && (
                      <button
                        type="button"
                        onClick={() => edit(product)}
                        className="min-h-10 flex-1 rounded-lg border border-[var(--line)] px-3 text-sm font-semibold"
                      >
                        Editar
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={pendingId === product.id}
                      onClick={() => {
                        if (
                          product.active &&
                          !window.confirm(`¿Eliminar ${product.name}?`)
                        ) {
                          return;
                        }
                        void setProductActive(product, !product.active);
                      }}
                      className="min-h-10 flex-1 rounded-lg border border-[var(--line)] px-3 text-sm font-semibold disabled:opacity-50"
                    >
                      {pendingId === product.id
                        ? "Guardando…"
                        : product.active
                          ? "Eliminar"
                          : "Restaurar"}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
      </div>
    </main>
  );
}
