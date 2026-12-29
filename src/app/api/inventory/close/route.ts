import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildInventoryReport,
  type InventoryReportEntry,
} from "@/lib/inventory-report";
import {
  loadCurrentCategoryOrder,
  loadCurrentProductCategories,
  resolveSnapshotCategory,
} from "@/lib/inventory-data";
import { createServerSupabase } from "@/lib/supabase/server";

const schema = z.object({
  sessionId: z.string().uuid(),
  summary: z.string().max(2000).optional(),
  notes: z.string().max(2000).optional(),
});

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function optionalString(value: unknown) {
  return typeof value === "string" ? value : undefined;
}

function optionalNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export async function POST(request: Request) {
  let requestBody: unknown;
  try {
    requestBody = await request.json();
  } catch {
    return NextResponse.json({ error: "El cuerpo de la solicitud no es válido." }, { status: 400 });
  }

  const parsed = schema.safeParse(requestBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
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
      .select(
        "id,area,turn_date,closed_at,status,owner_id,summary,notes,whatsapp_message",
      )
      .eq("id", parsed.data.sessionId)
      .maybeSingle();

    if (sessionError) {
      return NextResponse.json(
        { error: "No se pudo consultar el inventario." },
        { status: 500 },
      );
    }
    if (!session || session.owner_id !== user.id) {
      return NextResponse.json(
        { error: "El inventario no está disponible para tu cuenta." },
        { status: 404 },
      );
    }
    if (session.status === "closed") {
      if (session.whatsapp_message) {
        return NextResponse.json({
          ok: true,
          message: session.whatsapp_message,
        });
      }
      return NextResponse.json(
        { error: "Este inventario ya está cerrado. Recarga el historial." },
        { status: 409 },
      );
    }

    const [entriesResult, ownerResult] = await Promise.all([
      supabase
        .from("inventory_entries")
        .select(
          "id,product_id,quantity,level_value,quantity_source,action,entry_status,novelty,product_snapshot",
        )
        .eq("session_id", session.id),
      supabase
        .from("profiles")
        .select("name")
        .eq("id", session.owner_id)
        .maybeSingle(),
    ]);

    if (entriesResult.error || ownerResult.error) {
      return NextResponse.json(
        { error: "No se pudieron consultar los datos del cierre." },
        { status: 500 },
      );
    }

    const productIds = (entriesResult.data ?? [])
      .map((entry) => entry.product_id)
      .filter((productId): productId is string => productId !== null);
    const [currentCategories, categoryOrder] = await Promise.all([
      loadCurrentProductCategories(supabase, productIds),
      loadCurrentCategoryOrder(supabase, [session.area]),
    ]);

    const entries: InventoryReportEntry[] = (entriesResult.data ?? []).map(
      (entry) => {
        const snapshot = record(entry.product_snapshot);
        const currentCategory = entry.product_id
          ? currentCategories.get(entry.product_id)
          : undefined;
        const categoryInfo = resolveSnapshotCategory(
          session.area,
          snapshot,
          currentCategory,
          categoryOrder,
        );
        return {
          id: entry.id,
          quantity: entry.quantity,
          levelValue: entry.level_value,
          quantitySource: entry.quantity_source,
          action: entry.action,
          entryStatus: entry.entry_status,
          novelty: entry.novelty,
          productSnapshot: {
            name: optionalString(snapshot.name),
            orderName: optionalString(snapshot.orderName) ?? null,
            category: categoryInfo.category,
            categorySortOrder: categoryInfo.categorySortOrder,
            minimum: optionalNumber(snapshot.minimum),
            measurementType:
              snapshot.measurementType === "scale" ? "scale" : "units",
            scaleMinimum:
              typeof snapshot.scaleMinimum === "number"
                ? snapshot.scaleMinimum
                : null,
          },
        };
      },
    );
    const closedAt = new Date().toISOString();
    const report = buildInventoryReport(
      {
        area: session.area,
        turnDate: session.turn_date,
        closedAt,
        ownerName: ownerResult.data?.name ?? null,
        summary: parsed.data.summary ?? null,
        notes: parsed.data.notes ?? null,
      },
      entries,
    );

    const { data: closedSession, error: closeError } = await supabase
      .from("inventory_sessions")
      .update({
        status: "closed",
        closed_at: closedAt,
        summary: parsed.data.summary ?? null,
        notes: parsed.data.notes ?? null,
        whatsapp_message: report.message,
      })
      .eq("id", session.id)
      .eq("status", "open")
      .select("id")
      .maybeSingle();

    if (closeError) {
      return NextResponse.json(
        { error: "No se pudo cerrar el inventario." },
        { status: 403 },
      );
    }
    if (!closedSession) {
      const { data: latestSession } = await supabase
        .from("inventory_sessions")
        .select("whatsapp_message")
        .eq("id", session.id)
        .maybeSingle();
      if (latestSession?.whatsapp_message) {
        return NextResponse.json({
          ok: true,
          message: latestSession.whatsapp_message,
        });
      }
      return NextResponse.json(
        { error: "El inventario cambió. Recarga e inténtalo de nuevo." },
        { status: 409 },
      );
    }

    return NextResponse.json({
      ok: true,
      message: report.message,
      plainText: report.plainText,
    });
  } catch {
    return NextResponse.json(
      { error: "No fue posible acceder a Supabase." },
      { status: 500 },
    );
  }
}
