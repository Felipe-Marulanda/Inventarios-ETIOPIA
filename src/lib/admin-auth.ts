import { createServerSupabase } from "@/lib/supabase/server";

export async function requireAdminAal2() {
  let supabase: Awaited<ReturnType<typeof createServerSupabase>>;
  try {
    supabase = await createServerSupabase();
  } catch {
    return {
      ok: false as const,
      status: 503,
      error: "El servicio de autenticación no está disponible.",
    };
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError) {
    return {
      ok: false as const,
      status: 503,
      error: "No se pudo validar la sesión.",
    };
  }
  if (!user) {
    return { ok: false as const, status: 401, error: "Inicia sesión." };
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role,active")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) {
    return {
      ok: false as const,
      status: 503,
      error: "No se pudo validar el perfil.",
    };
  }
  if (!profile?.active || profile.role !== "admin") {
    return {
      ok: false as const,
      status: 403,
      error: "Esta acción requiere una cuenta administradora activa.",
    };
  }

  const { data: assurance, error: assuranceError } =
    await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assuranceError) {
    return {
      ok: false as const,
      status: 503,
      error: "No se pudo validar la verificación en dos pasos.",
    };
  }
  if (assurance.currentLevel !== "aal2") {
    return {
      ok: false as const,
      status: 403,
      error: "Confirma el código de verificación para continuar.",
    };
  }

  return { ok: true as const, supabase, userId: user.id };
}
