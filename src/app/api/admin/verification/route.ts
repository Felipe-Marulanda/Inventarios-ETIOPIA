import { randomBytes, randomInt, createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { createServerSupabase } from "@/lib/supabase/server";

const ADMIN_EMAIL = "juan.castro.felipe.2004@gmail.com";
const schema = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("request_unlock") }),
  z.object({
    operation: z.literal("verify_unlock"),
    code: z.string().regex(/^\d{6}$/),
  }),
  z.object({
    operation: z.literal("verify_mfa"),
    factorId: z.string().min(1).max(200),
    code: z.string().regex(/^\d{6}$/),
  }),
]);

function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function secureEqual(left: string, right: string) {
  const a = Buffer.from(left, "hex");
  const b = Buffer.from(right, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey =
    process.env.SUPABASE_SECRET_KEY ??
    process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !secretKey) throw new Error("SUPABASE_SERVER_CONFIG");
  return createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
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
    const { data: profile } = await supabase
      .from("profiles")
      .select("role,active")
      .eq("id", user.id)
      .maybeSingle();
    if (!profile?.active || profile.role !== "admin") {
      return NextResponse.json({ error: "No tienes permiso." }, { status: 403 });
    }

    const admin = serviceClient();
    if (parsed.data.operation === "request_unlock") {
      const { data: state } = await admin
        .from("admin_verification_state")
        .select("locked_at,resend_count,resend_window_started_at")
        .eq("user_id", user.id)
        .maybeSingle();
      if (!state?.locked_at) {
        return NextResponse.json(
          { error: "La cuenta no está bloqueada." },
          { status: 409 },
        );
      }

      const now = new Date();
      const windowStart = state.resend_window_started_at
        ? new Date(state.resend_window_started_at)
        : now;
      const inWindow =
        Number.isFinite(windowStart.getTime()) &&
        now.getTime() - windowStart.getTime() < 30 * 60 * 1000;
      const resendCount = inWindow ? state.resend_count : 0;
      if (resendCount >= 3) {
        return NextResponse.json(
          { error: "Límite de reenvíos alcanzado. Intenta más tarde." },
          { status: 429 },
        );
      }

      const resendKey = process.env.RESEND_API_KEY;
      const from = process.env.RESEND_FROM_EMAIL;
      if (!resendKey || !from) {
        return NextResponse.json(
          { error: "El envío de correo no está configurado." },
          { status: 503 },
        );
      }

      const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
      const expiresAt = new Date(now.getTime() + 10 * 60 * 1000).toISOString();
      await admin
        .from("admin_verification_state")
        .update({
          unlock_code_hash: hash(code),
          unlock_code_attempts: 0,
          unlock_code_expires_at: expiresAt,
          resend_count: resendCount + 1,
          resend_window_started_at: inWindow
            ? state.resend_window_started_at
            : now.toISOString(),
          updated_at: now.toISOString(),
        })
        .eq("user_id", user.id);

      const emailResponse = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [ADMIN_EMAIL],
          subject: "Código para desbloquear Inventarios Etiopia",
          text: `Tu código de desbloqueo es ${code}. Vence en 10 minutos y solo puede usarse una vez.`,
        }),
      });
      if (!emailResponse.ok) {
        return NextResponse.json(
          { error: "No se pudo enviar el código. Intenta de nuevo." },
          { status: 502 },
        );
      }
      return NextResponse.json({ ok: true, expiresInSeconds: 600 });
    }

    if (parsed.data.operation === "verify_unlock") {
      const { data: state } = await admin
        .from("admin_verification_state")
        .select("locked_at,unlock_code_hash,unlock_code_attempts,unlock_code_expires_at")
        .eq("user_id", user.id)
        .maybeSingle();
      if (!state?.locked_at) {
        return NextResponse.json({ error: "La cuenta no está bloqueada." }, { status: 409 });
      }
      if (
        !state.unlock_code_hash ||
        !state.unlock_code_expires_at ||
        new Date(state.unlock_code_expires_at).getTime() <= Date.now()
      ) {
        return NextResponse.json({ error: "El código venció. Solicita uno nuevo." }, { status: 410 });
      }
      if (state.unlock_code_attempts >= 3) {
        return NextResponse.json({ error: "Alcanzaste el máximo de intentos." }, { status: 429 });
      }

      if (!secureEqual(state.unlock_code_hash, hash(parsed.data.code))) {
        const attempts = state.unlock_code_attempts + 1;
        await admin
          .from("admin_verification_state")
          .update({ unlock_code_attempts: attempts, updated_at: new Date().toISOString() })
          .eq("user_id", user.id);
        return NextResponse.json(
          { error: "Código incorrecto.", remainingAttempts: 3 - attempts },
          { status: 400 },
        );
      }

      await admin
        .from("admin_verification_state")
        .update({
          failed_attempts: 0,
          locked_at: null,
          unlock_code_hash: null,
          unlock_code_attempts: 0,
          unlock_code_expires_at: null,
          resend_count: 0,
          resend_window_started_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", user.id);
      return NextResponse.json({ ok: true });
    }

    if (parsed.data.operation === "verify_mfa") {
      const { data: lockState } = await admin
        .from("admin_verification_state")
        .select("locked_at")
        .eq("user_id", user.id)
        .maybeSingle();
      if (lockState?.locked_at) {
        return NextResponse.json(
          { error: "La cuenta está bloqueada.", locked: true },
          { status: 423 },
        );
      }

      const { data: challenge, error: challengeError } =
        await supabase.auth.mfa.challenge({
          factorId: parsed.data.factorId,
        });
      if (challengeError) {
        return NextResponse.json(
          { error: "No se pudo iniciar la verificación." },
          { status: 400 },
        );
      }

      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId: parsed.data.factorId,
        challengeId: challenge.id,
        code: parsed.data.code,
      });
      if (verifyError) {
        const { data: counter } = await admin.rpc(
          "increment_admin_mfa_failure",
          { p_user_id: user.id },
        );
        const result = Array.isArray(counter) ? counter[0] : null;
        return NextResponse.json(
          {
            error: "Código incorrecto.",
            failedAttempts: result?.failed_attempts ?? 1,
            locked: result?.locked === true,
          },
          { status: result?.locked === true ? 423 : 400 },
        );
      }

      const { data: assurance, error: assuranceError } =
        await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assuranceError || assurance?.currentLevel !== "aal2") {
        return NextResponse.json(
          { error: "No se pudo confirmar el nivel de autenticación." },
          { status: 403 },
        );
      }

      await admin
        .from("admin_verification_state")
        .update({
          failed_attempts: 0,
          locked_at: null,
          unlock_code_attempts: 0,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", user.id);

      const nonce = randomBytes(32).toString("hex");
      const nonceHash = hash(nonce);
      await admin.from("admin_verification_nonces").insert({
        user_id: user.id,
        nonce_hash: nonceHash,
        expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      });
      const { data: recorded, error: rpcError } = await supabase.rpc(
        "record_admin_server_verification",
        { p_nonce: nonce },
      );
      if (rpcError || recorded !== true) {
        return NextResponse.json(
          { error: "No se pudo registrar la sesión verificada." },
          { status: 403 },
        );
      }
      return NextResponse.json({ ok: true });
    }
  } catch (caught) {
    if (caught instanceof Error && caught.message === "SUPABASE_SERVER_CONFIG") {
      return NextResponse.json(
        { error: "El servidor no tiene las claves de Supabase configuradas." },
        { status: 503 },
      );
    }
    return NextResponse.json(
      { error: "No se pudo completar la operación." },
      { status: 500 },
    );
  }
}
