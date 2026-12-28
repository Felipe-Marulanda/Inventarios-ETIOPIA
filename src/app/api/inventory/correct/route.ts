import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminAal2 } from "@/lib/admin-auth";
import {
  buildInventoryReport,
  type InventoryReportEntry,
} from "@/lib/inventory-report";
import {
  loadCurrentCategoryOrder,
  loadCurrentProductCategories,
  resolveSnapshotCategory,
} from "@/lib/inventory-data";

const quantitySources = [
  "entered",
  "carried",
  "legacy",
  "legacy_unknown",
  "none",
] as const;
const actions = [
  "Igual",
  "Hay",
  "Poco",
  "No hay",
  "Pedir",
  "Hacer",
  "Por porcionar",
] as const;
const schema = z.object({
  sessionId: z.string().uuid(),
  expectedWhatsappMessage: z.string().nullable(),
  summary: z.string().max(2000).nullable(),
  notes: z.string().max(2000).nullable(),
  entries: z.array(
    z.object({
      id: z.string().uuid(),
      expectedUpdatedAt: z.string().datetime({ offset: true }),
      quantity: z.number().finite().min(0).max(1_000_000).nullable(),
      quantitySource: z.enum(quantitySources),
      action: z.enum(actions),
      novelty: z.string().max(500).nullable(),
    }),
  ),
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

export async function PUT(request: Request) {
  let requestBody: unknown;
  try {
    requestBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "El cuerpo de la solicitud no es válido." },
      { status: 400 },
    );
  }

  const parsed = schema.safeParse(requestBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  }

  const authorization = await requireAdminAal2();
  if (!authorization.ok) {
    return NextResponse.json(
      { error: authorization.error },
      { status: authorization.status },
    );
  }

  try {
    const { supabase } = authorization;
    const { data: session, error: sessionError } = await supabase
      .from("inventory_sessions")
      .select(
        "id,area,turn_date,closed_at,status,owner_id,summary,notes,whatsapp_message",
      )
      .eq("id", parsed.data.sessionId)
      .maybeSingle();

    if (sessionError) {
      return NextResponse.json(
        { error: "No se pudo consultar el cierre." },
        { status: 500 },
      );
    }
    if (!session || session.status !== "closed") {
      return NextResponse.json(
        { error: "No se encontró el cierre para corregir." },
        { status: 404 },
      );
    }

    const [entriesResult, ownerResult] = await Promise.all([
      supabase
        .from("inventory_entries")
        .select(
          "id,product_id,quantity,quantity_source,action,entry_status,novelty,product_snapshot,updated_at",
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
    const entries = entriesResult.data ?? [];
    const productIds = entries
      .map((entry) => entry.product_id)
      .filter((productId): productId is string => productId !== null);
    const [currentCategories, categoryOrder] = await Promise.all([
      loadCurrentProductCategories(supabase, productIds),
      loadCurrentCategoryOrder(supabase, [session.area]),
    ]);
    const submittedIds = parsed.data.entries.map((entry) => entry.id);
    if (
      submittedIds.length !== entries.length ||
      new Set(submittedIds).size !== submittedIds.length ||
      entries.some((entry) => !submittedIds.includes(entry.id))
    ) {
      return NextResponse.json(
        { error: "Las entradas cambiaron. Recarga el historial e inténtalo de nuevo." },
        { status: 409 },
      );
    }

    const submittedById = new Map(
      parsed.data.entries.map((entry) => [entry.id, entry]),
    );
    const reportEntries: InventoryReportEntry[] = entries.map((entry) => {
      const submitted = submittedById.get(entry.id);
      if (!submitted) {
        throw new Error("Falta una entrada del cierre.");
      }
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
        quantity: submitted.quantity,
        quantitySource: submitted.quantitySource,
        action: submitted.action,
        entryStatus: submitted.action,
        novelty: submitted.novelty,
        productSnapshot: {
          name: optionalString(snapshot.name),
          orderName: optionalString(snapshot.orderName) ?? null,
          category: categoryInfo.category,
          categorySortOrder: categoryInfo.categorySortOrder,
          minimum: optionalNumber(snapshot.minimum),
        },
      };
    });

    const report = buildInventoryReport(
      {
        area: session.area,
        turnDate: session.turn_date,
        closedAt: session.closed_at,
        ownerName: ownerResult.data?.name ?? null,
        summary: parsed.data.summary,
        notes: parsed.data.notes,
      },
      reportEntries,
    );

    const { error: correctionError } = await supabase.rpc(
      "correct_inventory_session",
      {
        p_session_id: session.id,
        p_entries: parsed.data.entries.map((entry) => ({
          id: entry.id,
          expected_updated_at: entry.expectedUpdatedAt,
          quantity: entry.quantity,
          quantity_source: entry.quantitySource,
          action: entry.action,
          novelty: entry.novelty,
        })),
        p_summary: parsed.data.summary,
        p_notes: parsed.data.notes,
        p_expected_whatsapp_message: parsed.data.expectedWhatsappMessage,
        p_whatsapp_message: report.message,
      },
    );

    if (correctionError) {
      const status =
        correctionError.code === "40001"
          ? 409
          : correctionError.code === "42501"
            ? 403
            : correctionError.code === "22023"
              ? 400
              : 500;
      return NextResponse.json(
        {
          error:
            correctionError.code === "40001"
              ? "El cierre cambió mientras lo editabas. Recarga e inténtalo de nuevo."
              : correctionError.message ||
                "No se pudo guardar la corrección del cierre.",
        },
        { status },
      );
    }

    return NextResponse.json({ ok: true, message: report.message });
  } catch {
    return NextResponse.json(
      { error: "No se pudo guardar la corrección del cierre." },
      { status: 500 },
    );
  }
}
