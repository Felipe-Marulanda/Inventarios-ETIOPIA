import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireAdminAal2 } from "@/lib/admin-auth";

export async function GET() {
  const authorization = await requireAdminAal2();
  if (!authorization.ok) {
    return NextResponse.json(
      { error: authorization.error },
      { status: authorization.status },
    );
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey =
    process.env.SUPABASE_SECRET_KEY ??
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !secretKey) {
    return NextResponse.json(
      { error: "La gestión de usuarios no está configurada en el servidor." },
      { status: 503 },
    );
  }

  const admin = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const [{ data: profiles, error: profileError }, { data: authData, error: authError }] =
    await Promise.all([
      admin.from("profiles").select("id,name,role,active").order("name"),
      admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
    ]);

  if (profileError || authError) {
    return NextResponse.json(
      { error: "No se pudo cargar la lista de usuarios." },
      { status: 503 },
    );
  }

  const emails = new Map(
    authData.users.map((user) => [user.id, user.email ?? ""]),
  );
  return NextResponse.json({
    users: (profiles ?? []).map((profile) => ({
      ...profile,
      email: emails.get(profile.id) ?? "",
    })),
  });
}

const roleSchema = z.enum(["cocina", "bar", "mesero"]);
const userIdSchema = z.string().uuid();
const operationSchema = z.discriminatedUnion("operation", [
  z.object({
    operation: z.literal("create"),
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().transform((email) => email.toLowerCase()),
    password: z.string().min(12).max(200),
    role: roleSchema,
  }),
  z.object({
    operation: z.literal("update"),
    userId: userIdSchema,
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().transform((email) => email.toLowerCase()),
    role: roleSchema,
  }),
  z.object({ operation: z.literal("activate"), userId: userIdSchema }),
  z.object({ operation: z.literal("deactivate"), userId: userIdSchema }),
  z.object({
    operation: z.literal("reset"),
    userId: userIdSchema,
    password: z.string().min(12).max(200),
  }),
]);

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El formato de la solicitud no es válido." }, { status: 400 });
  }

  const parsed = operationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Revisa los datos ingresados." }, { status: 400 });
  }

  const authorization = await requireAdminAal2();
  if (!authorization.ok) {
    return NextResponse.json(
      { error: authorization.error },
      { status: authorization.status },
    );
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey =
    process.env.SUPABASE_SECRET_KEY ??
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !secretKey) {
    return NextResponse.json(
      { error: "La gestión de usuarios no está configurada en el servidor." },
      { status: 503 },
    );
  }

  const admin = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const operation = parsed.data;

  if (operation.operation === "create") {
    const { data: created, error } = await admin.auth.admin.createUser({
      email: operation.email,
      password: operation.password,
      email_confirm: true,
      app_metadata: { role: operation.role },
      user_metadata: { name: operation.name },
    });
    if (error) {
      return NextResponse.json(
        { error: "No se pudo crear el usuario. Revisa si el correo ya está registrado." },
        { status: 400 },
      );
    }

    const { error: profileError } = await admin
      .from("profiles")
      .update({ name: operation.name, role: operation.role, active: true })
      .eq("id", created.user.id);
    if (profileError) {
      return NextResponse.json(
        { error: "La cuenta se creó, pero no se pudo completar su perfil." },
        { status: 503 },
      );
    }

    return NextResponse.json({ ok: true, userId: created.user.id });
  }

  const { data: target, error: targetError } = await admin
    .from("profiles")
    .select("id,role")
    .eq("id", operation.userId)
    .maybeSingle();
  if (targetError) {
    return NextResponse.json(
      { error: "No se pudo consultar el usuario." },
      { status: 503 },
    );
  }
  if (!target) {
    return NextResponse.json({ error: "No se encontró el usuario." }, { status: 404 });
  }
  if (target.role === "admin") {
    return NextResponse.json(
      { error: "No se pueden modificar otras cuentas administradoras desde aquí." },
      { status: 403 },
    );
  }

  if (operation.operation === "update") {
    const { error: authError } = await admin.auth.admin.updateUserById(
      operation.userId,
      { email: operation.email, email_confirm: true },
    );
    if (authError) {
      return NextResponse.json(
        { error: "No se pudo actualizar el correo del usuario." },
        { status: 400 },
      );
    }

    const { error: profileError } = await admin
      .from("profiles")
      .update({
        name: operation.name,
        role: operation.role,
      })
      .eq("id", operation.userId);
    if (profileError) {
      return NextResponse.json(
        { error: "El correo se actualizó, pero no se pudo completar el perfil." },
        { status: 503 },
      );
    }
    return NextResponse.json({ ok: true });
  }

  if (operation.operation === "reset") {
    const { error } = await admin.auth.admin.updateUserById(operation.userId, {
      password: operation.password,
    });
    if (error) {
      return NextResponse.json(
        { error: "No se pudo restablecer la contraseña." },
        { status: 400 },
      );
    }
    return NextResponse.json({ ok: true });
  }

  const active = operation.operation === "activate";
  if (active) {
    const { error: authError } = await admin.auth.admin.updateUserById(
      operation.userId,
      { ban_duration: "none" },
    );
    if (authError) {
      return NextResponse.json(
        { error: "No se pudo reactivar el acceso del usuario." },
        { status: 503 },
      );
    }
  }

  const { error: profileError } = await admin
    .from("profiles")
    .update({ active })
    .eq("id", operation.userId);
  if (profileError) {
    return NextResponse.json(
      {
        error: active
          ? "No se pudo activar el perfil. El acceso permanece bloqueado."
          : "No se pudo desactivar el perfil.",
      },
      { status: 503 },
    );
  }

  if (!active) {
    const { error: authError } = await admin.auth.admin.updateUserById(
      operation.userId,
      { ban_duration: "876000h" },
    );
    if (authError) {
      return NextResponse.json(
        {
          error:
            "El perfil quedó desactivado, pero no se pudo bloquear el inicio de sesión. Vuelve a intentar.",
        },
        { status: 503 },
      );
    }
  }

  return NextResponse.json({ ok: true });
}
