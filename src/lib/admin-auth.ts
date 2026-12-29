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

  const { data: claimsResult, error: claimsError } =
    await supabase.auth.getClaims();
  if (claimsError || !claimsResult?.claims) {
    return {
      ok: false as const,
      status: 503,
      error: "No se pudo validar la sesión autenticada.",
    };
  }
  const sessionId =
    typeof claimsResult.claims.session_id === "string"
      ? claimsResult.claims.session_id
      : "";
  if (!sessionId) {
    return {
      ok: false as const,
      status: 403,
      error: "La sesión no contiene una identidad verificable.",
    };
  }

  const { data: verification, error: verificationError } = await supabase
    .from("admin_server_verifications")
    .select("expires_at")
    .eq("user_id", user.id)
    .eq("session_id", sessionId)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (verificationError) {
    return {
      ok: false as const,
      status: 503,
      error: "No se pudo validar la sesión de administración.",
    };
  }
  if (!verification) {
    return {
      ok: false as const,
      status: 403,
      error: "Confirma el código de verificación para continuar.",
    };
  }

  const { data: lockState } = await supabase
    .from("admin_verification_state")
    .select("locked_at")
    .eq("user_id", user.id)
    .maybeSingle();
  if (lockState?.locked_at) {
    return {
      ok: false as const,
      status: 423,
      error: "La cuenta está bloqueada. Usa el código enviado al correo del administrador.",
    };
  }

  return { ok: true as const, supabase, userId: user.id };
}
