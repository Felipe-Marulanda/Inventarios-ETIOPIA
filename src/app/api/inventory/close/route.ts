import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";

const schema = z.object({
  sessionId: z.string().uuid(),
  summary: z.string().max(2000).optional(),
  notes: z.string().max(2000).optional(),
});

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json());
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

    const { data: session } = await supabase
      .from("inventory_sessions")
      .select("id,status")
      .eq("id", parsed.data.sessionId)
      .maybeSingle();

    if (!session) {
      return NextResponse.json({ error: "Inventario no encontrado." }, { status: 404 });
    }
    if (session.status === "closed") {
      return NextResponse.json({ ok: true });
    }

    const { error } = await supabase
      .from("inventory_sessions")
      .update({
        status: "closed",
        closed_at: new Date().toISOString(),
        summary: parsed.data.summary ?? null,
        notes: parsed.data.notes ?? null,
      })
      .eq("id", session.id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "No fue posible acceder a Supabase." },
      { status: 500 },
    );
  }
}
