import { NextResponse } from "next/server";
import { z } from "zod";
import {
  loadLatestInventoryQuantities,
  resolveInventoryQuantity,
} from "@/lib/inventory-data";
import { createServerSupabase } from "@/lib/supabase/server";

const schema = z.object({
  sessionId: z.string().uuid(),
  productId: z.string().uuid(),
  quantity: z.number().finite().min(0).max(1_000_000).nullable(),
  levelValue: z.number().int().min(0).max(4).nullable().optional(),
  action: z.enum([
    "",
    "Igual",
    "Hay",
    "Poco",
    "No hay",
    "Pedir",
    "Hacer",
    "Por porcionar",
  ]),
  novelty: z.string().max(500).optional(),
});

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Datos inválidos.", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const supabase = await createServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Inicia sesión." }, { status: 401 });
    }

    const { data: session, error: sessionError } = await supabase
      .from("inventory_sessions")
      .select("id,status,owner_id,area")
      .eq("id", parsed.data.sessionId)
      .maybeSingle();

    if (sessionError) {
      return NextResponse.json(
        { error: "No se pudo consultar el inventario." },
        { status: 500 },
      );
    }
    if (!session || session.owner_id !== user.id || session.status !== "open") {
      return NextResponse.json(
        { error: "El inventario no está abierto para tu cuenta." },
        { status: 409 },
      );
    }

    const { data: product, error: productError } = await supabase
      .from("products")
      .select("id,name,area,minimum,unit,measurement_type,scale_minimum,order_name,category_id")
      .eq("id", parsed.data.productId)
      .eq("area", session.area)
      .maybeSingle();

    if (productError) {
      return NextResponse.json(
        { error: "No se pudo consultar el producto." },
        { status: 500 },
      );
    }
    if (!product) {
      return NextResponse.json(
        { error: "El producto no pertenece a este inventario." },
        { status: 404 },
      );
    }

    let category: { name: string; sort_order: number } | null = null;
    if (product.category_id) {
      const { data, error: categoryError } = await supabase
        .from("categories")
        .select("name,sort_order")
        .eq("id", product.category_id)
        .eq("active", true)
        .maybeSingle();
      if (categoryError) {
        return NextResponse.json(
          { error: "No se pudo consultar la categoría del producto." },
          { status: 500 },
        );
      }
      category = data;
    }

    const previousQuantities = await loadLatestInventoryQuantities(
      supabase,
      session.area,
      [product.id],
    );
    const scaleMode = product.measurement_type === "scale";
    const resolved = scaleMode
      ? parsed.data.levelValue !== null &&
        parsed.data.levelValue !== undefined
        ? { quantity: null, levelValue: parsed.data.levelValue, quantitySource: "level" as const }
        : parsed.data.action === "Igual" && previousQuantities.get(product.id) !== undefined
          ? { quantity: null, levelValue: previousQuantities.get(product.id), quantitySource: "level" as const }
          : { quantity: null, levelValue: null, quantitySource: "none" as const }
      : (() => {
          const result = resolveInventoryQuantity(
            parsed.data.quantity,
            parsed.data.action,
            previousQuantities.get(product.id),
          );
          return { ...result, levelValue: null };
        })();

    const { error: saveError } = await supabase
      .from("inventory_entries")
      .upsert(
        {
          session_id: session.id,
          product_id: product.id,
          product_snapshot: {
            name: product.name,
            orderName: product.order_name,
            category: category?.name ?? null,
            categorySortOrder: category?.sort_order ?? null,
            categoryCaptured: true,
            minimum: product.minimum,
            unit: product.unit,
            measurementType: product.measurement_type,
            scaleMinimum: product.scale_minimum,
          },
          quantity: resolved.quantity,
          level_value: resolved.levelValue,
          quantity_source: resolved.quantitySource,
          entry_status: parsed.data.action,
          action: parsed.data.action,
          novelty: parsed.data.novelty ?? null,
        },
        { onConflict: "session_id,product_id" },
      );

    if (saveError) {
      console.error("inventory.save.upsert_failed", {
        code: saveError.code,
        message: saveError.message,
        details: saveError.details,
        hint: saveError.hint,
        sessionId: session.id,
        productId: product.id,
        userId: user.id,
      });
      return NextResponse.json(
        {
          error:
            saveError.code === "42501"
              ? "No tienes permiso para guardar este producto en el inventario."
              : "No se pudo guardar el producto. Intenta de nuevo.",
        },
        { status: saveError.code === "42501" ? 403 : 500 },
      );
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "No fue posible acceder a Supabase." },
      { status: 500 },
    );
  }
}
