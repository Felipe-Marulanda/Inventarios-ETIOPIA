import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { HistoryDownload } from "@/components/history-download";
import { HistoryCorrectionForm } from "@/components/history-correction-form";
import {
  buildInventoryReport,
  type InventoryReportEntry,
} from "@/lib/inventory-report";
import {
  loadCurrentCategoryOrder,
  loadCurrentProductCategories,
  resolveSnapshotCategory,
} from "@/lib/inventory-data";

function snapshotName(value: unknown) {
  if (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    "name" in value &&
    typeof value.name === "string"
  ) {
    return value.name;
  }
  return "Producto";
}

function snapshotRecord(value: unknown): Record<string, unknown> {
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

export default function HistoryPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-md px-5 py-10">
          Cargando historial…
        </main>
      }
    >
      <HistoryContent />
    </Suspense>
  );
}

async function HistoryContent() {
  await connection();
  let supabase;
  try {
    supabase = await createServerSupabase();
  } catch {
    return (
      <main className="mx-auto max-w-md px-5 py-10">
        <h1 className="text-2xl font-bold">Configuración pendiente</h1>
        <p className="mt-3 text-[var(--muted)]">
          Añade las variables de Supabase para consultar el historial.
        </p>
      </main>
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role,name")
    .eq("id", user.id)
    .single();
  if (!profile) redirect("/login");
  const { data: assurance, error: assuranceError } =
    await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const canCorrect =
    profile.role === "admin" &&
    !assuranceError &&
    assurance.currentLevel === "aal2";

  let query = supabase
    .from("inventory_sessions")
    .select(
      "id,area,turn_date,opened_at,closed_at,status,summary,notes,owner_id,whatsapp_message",
    )
    .eq("status", "closed")
    .order("closed_at", { ascending: false })
    .limit(30);

  if (profile.role !== "admin") {
    query = query.eq("area", profile.role);
  }

  const { data: sessions, error } = await query;
  if (error) {
    return (
      <main className="mx-auto max-w-6xl px-5 py-10">
        <h1 className="text-2xl font-bold">No se pudo cargar el historial</h1>
        <p className="mt-3 text-[var(--muted)]">
          Verifica tu conexión e inténtalo de nuevo.
        </p>
      </main>
    );
  }

  const visibleSessions = (sessions ?? []).slice(0, 10);
  if (visibleSessions.length === 0) {
    return (
      <main className="mx-auto max-w-6xl py-4">
        <header>
          <p className="text-sm font-semibold text-[var(--brand)]">Historial</p>
          <h1 className="mt-1 text-4xl font-semibold">Últimos cierres</h1>
        </header>
        <p className="mt-6 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 text-[var(--muted)]">
          Aún no hay inventarios cerrados para tu área.
        </p>
      </main>
    );
  }

  const sessionIds = visibleSessions.map((session) => session.id);
  const ownerIds = [
    ...new Set(visibleSessions.map((session) => session.owner_id)),
  ];

  const [entriesResult, profilesResult] = await Promise.all([
    supabase
      .from("inventory_entries")
      .select(
        "session_id,id,product_id,quantity,level_value,quantity_source,entry_status,action,novelty,product_snapshot,updated_at",
      )
      .in("session_id", sessionIds),
    supabase
      .from("profiles")
      .select("id,name")
      .in("id", ownerIds),
  ]);
  if (entriesResult.error || profilesResult.error) {
    return (
      <main className="mx-auto max-w-6xl py-4">
        <h1 className="text-3xl font-semibold">No se pudo cargar el historial</h1>
        <p className="mt-3 text-[var(--muted)]">
          Verifica tu conexión e inténtalo de nuevo.
        </p>
      </main>
    );
  }
  const entries = entriesResult.data;
  const profiles = profilesResult.data;
  const productIds = [
    ...new Set(
      (entries ?? [])
        .map((entry) => entry.product_id)
        .filter((productId): productId is string => productId !== null),
    ),
  ];
  let currentCategories: Awaited<
    ReturnType<typeof loadCurrentProductCategories>
  >;
  let categoryOrder: Awaited<ReturnType<typeof loadCurrentCategoryOrder>>;
  try {
    [currentCategories, categoryOrder] = await Promise.all([
      loadCurrentProductCategories(supabase, productIds),
      loadCurrentCategoryOrder(
        supabase,
        visibleSessions.map((session) => session.area),
      ),
    ]);
  } catch {
    return (
      <main className="mx-auto max-w-6xl py-4">
        <h1 className="text-3xl font-semibold">No se pudo cargar el historial</h1>
        <p className="mt-3 text-[var(--muted)]">
          Verifica la conexión e inténtalo de nuevo.
        </p>
      </main>
    );
  }

  const ownerNames = new Map(
    (profiles ?? []).map((owner) => [owner.id, owner.name]),
  );
  const entriesBySession = new Map<string, typeof entries>();
  for (const entry of entries ?? []) {
    const current = entriesBySession.get(entry.session_id) ?? [];
    current.push(entry);
    entriesBySession.set(entry.session_id, current);
  }

  return (
    <main className="mx-auto max-w-6xl py-4">
      <header>
        <p className="text-sm font-semibold text-[var(--brand)]">Historial</p>
        <h1 className="mt-1 text-4xl font-semibold">Últimos cierres</h1>
      </header>

      <section className="mt-6 grid gap-4 xl:grid-cols-2">
        {visibleSessions.map((session) => {
          const closedAt = session.closed_at
            ? new Date(session.closed_at).toLocaleString("es-CO", {
                timeZone: "America/Bogota",
                dateStyle: "medium",
                timeStyle: "short",
              })
            : "Sin hora";
          const title = `${session.area} - ${session.turn_date}`;
          const report = buildInventoryReport(
            {
              area: session.area,
              turnDate: session.turn_date,
              closedAt: session.closed_at,
              ownerName: ownerNames.get(session.owner_id) ?? null,
              summary: session.summary,
              notes: session.notes,
            },
            (entriesBySession.get(session.id) ?? []).map(
              (entry): InventoryReportEntry => {
                const snapshot = snapshotRecord(entry.product_snapshot);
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
            ),
          );
          const message = session.whatsapp_message ?? report.message;

          return (
            <article
              key={session.id}
              className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold capitalize">{session.area}</h2>
                  <p className="mt-1 text-sm text-[var(--muted)]">
                    {session.turn_date} · {closedAt}
                  </p>
                </div>
                <HistoryDownload
                  title={title}
                  message={message}
                  plainText={report.plainText}
                />
              </div>
              {session.summary && (
                <p className="mt-4 text-sm leading-6">{session.summary}</p>
              )}
              <pre className="mt-4 whitespace-pre-wrap rounded-xl bg-[var(--control)] p-4 text-sm leading-6">
                {message}
              </pre>
              {canCorrect && (
                <details className="mt-4 rounded-xl border border-[var(--line)] p-4">
                  <summary className="cursor-pointer font-semibold">
                    Corregir cierre
                  </summary>
                  <HistoryCorrectionForm
                    sessionId={session.id}
                    expectedWhatsappMessage={session.whatsapp_message}
                    summary={session.summary}
                    notes={session.notes}
                    entries={(entriesBySession.get(session.id) ?? []).map(
                      (entry) => ({
                        id: entry.id,
                        updatedAt: entry.updated_at,
                        name: snapshotName(entry.product_snapshot),
                        quantity: entry.quantity,
                        quantitySource: entry.quantity_source,
                        action: entry.action,
                        entryStatus: entry.entry_status,
                        novelty: entry.novelty,
                      }),
                    )}
                  />
                </details>
              )}
            </article>
          );
        })}

      </section>
    </main>
  );
}
