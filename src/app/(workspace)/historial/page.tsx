import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";
import { HistoryDownload } from "@/components/history-download";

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

  let query = supabase
    .from("inventory_sessions")
    .select(
      "id,area,turn_date,opened_at,closed_at,status,summary,notes,owner_id",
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
      .select("session_id,quantity,entry_status,action,novelty,product_snapshot")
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
          const lines = [
            `Usuario: ${ownerNames.get(session.owner_id) ?? "Usuario"}`,
            `Cierre: ${closedAt}`,
            `Resumen: ${session.summary ?? "Sin resumen"}`,
            `Nota siguiente turno: ${session.notes ?? "Sin nota"}`,
          ];

          for (const entry of entriesBySession.get(session.id) ?? []) {
            const snapshot = entry.product_snapshot as {
              name?: string;
              minimum?: number | null;
            };
            lines.push(
              `${snapshot.name ?? "Producto"}: ${entry.quantity} · ${entry.entry_status}${snapshot.minimum != null ? ` · mínimo ${snapshot.minimum}` : ""}${entry.novelty ? ` · ${entry.novelty}` : ""}`,
            );
          }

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
                <HistoryDownload title={title} lines={lines} />
              </div>
              {session.summary && (
                <p className="mt-4 text-sm leading-6">{session.summary}</p>
              )}
            </article>
          );
        })}

      </section>
    </main>
  );
}
