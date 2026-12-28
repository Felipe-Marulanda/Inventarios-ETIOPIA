import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";

const createSchema = z.object({
  operation: z.literal("create"),
  name: z.string().trim().min(2).max(100),
  email: z.string().email(),
  password: z.string().min(12).max(200),
  role: z.enum(["cocina", "bar", "mesero"]),
});

const updateSchema = z.object({
  operation: z.enum(["deactivate", "activate", "reset"]),
  userId: z.string().uuid(),
  password: z.string().min(12).max(200).optional(),
});

export async function POST(request: Request) {
  const body = await request.json();
  const parsedCreate = createSchema.safeParse(body);
  const parsedUpdate = updateSchema.safeParse(body);
  if (!parsedCreate.success && !parsedUpdate.success) {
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

    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();
    if (profile?.role !== "admin") {
      return NextResponse.json({ error: "Solo administradores." }, { status: 403 });
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const secretKey =
      process.env.SUPABASE_SECRET_KEY ??
      process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !secretKey) {
      return NextResponse.json(
        { error: "Falta la clave secreta de Supabase en el servidor." },
        { status: 500 },
      );
    }

    const admin = createClient(url, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    if (parsedCreate.success) {
      const data = parsedCreate.data;
      const { data: created, error } = await admin.auth.admin.createUser({
        email: data.email,
        password: data.password,
        email_confirm: true,
        app_metadata: { role: data.role },
        user_metadata: { name: data.name },
      });
      if (error) throw error;

      const { error: profileError } = await admin
        .from("profiles")
        .update({ name: data.name, role: data.role, active: true })
        .eq("id", created.user.id);
      if (profileError) throw profileError;

      return NextResponse.json({ ok: true, userId: created.user.id });
    }

    if (!parsedUpdate.success) {
      return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
    }

    const updateData = parsedUpdate.data;
    if (updateData.operation === "reset") {
      if (!updateData.password) {
        return NextResponse.json(
          { error: "La nueva contraseña es obligatoria." },
          { status: 400 },
        );
      }
      const { error } = await admin.auth.admin.updateUserById(updateData.userId, {
        password: updateData.password,
      });
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }

    const active = updateData.operation === "activate";
    const { error } = await admin
      .from("profiles")
      .update({ active })
      .eq("id", updateData.userId);
    if (error) throw error;

    await admin.auth.admin.updateUserById(updateData.userId, {
      ban_duration: active ? "none" : "876000h",
    });
    return NextResponse.json({ ok: true });
  } catch (caught) {
    return NextResponse.json(
      {
        error:
          caught instanceof Error
            ? caught.message
            : "No fue posible gestionar el usuario.",
      },
      { status: 500 },
    );
  }
}
