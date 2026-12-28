import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";

const schema = z.object({
  sessionId: z.string().uuid(),
  productId: z.string().uuid(),
  quantity: z.number().finite().min(0).max(1_000_000),
  action: z.string().max(40),
  novelty: z.string().max(500).optional(),
  snapshot: z.object({
    id: z.string().uuid(),
    name: z.string(),
    category: z.string(),
    minimum: z.number().nullable(),
    supplier: z.string().nullable(),
  }),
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

    const { data: session } = await supabase
      .from("inventory_sessions")
      .select("id,status,owner_id")
      .eq("id", parsed.data.sessionId)
      .maybeSingle();

    if (!session || session.status !== "open") {
      return NextResponse.json(
        { error: "El inventario no está abierto." },
        { status: 409 },
      );
    }

    const { error } = await supabase.from("inventory_entries").upsert(
      {
        session_id: session.id,
        product_id: parsed.data.productId,
        product_snapshot: parsed.data.snapshot,
        quantity: parsed.data.quantity,
        entry_status: parsed.data.action,
        action: parsed.data.action,
        novelty: parsed.data.novelty ?? null,
      },
      { onConflict: "session_id,product_id" },
    );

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
