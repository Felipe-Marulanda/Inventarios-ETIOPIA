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
  action: z.enum([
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
      .select("id,name,area,minimum,unit,order_name,category_id")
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
    const { quantity, quantitySource } = resolveInventoryQuantity(
      parsed.data.quantity,
      parsed.data.action,
      previousQuantities.get(product.id),
    );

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
          },
          quantity,
          quantity_source: quantitySource,
          entry_status: parsed.data.action,
          action: parsed.data.action,
          novelty: parsed.data.novelty ?? null,
        },
        { onConflict: "session_id,product_id" },
      );

    if (saveError) {
      return NextResponse.json(
        { error: "No se pudo guardar el producto." },
        { status: 403 },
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
