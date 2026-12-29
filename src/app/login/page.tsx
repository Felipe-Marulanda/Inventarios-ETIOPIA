"use client";

import Image from "next/image";
import { Suspense, useCallback, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { authErrorMessage } from "@/lib/auth-errors";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next");
  const mfaRequired = searchParams.get("mfa") === "required";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [qrCode, setQrCode] = useState("");
  const [setupSecret, setSetupSecret] = useState("");
  const [factorId, setFactorId] = useState("");
  const [step, setStep] = useState<"password" | "enroll" | "challenge">(
    "password",
  );
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [locked, setLocked] = useState(false);
  const [unlockCode, setUnlockCode] = useState("");
  const [unlockRequested, setUnlockRequested] = useState(false);

  const destination = useCallback((role: string) => {
    if (role !== "admin" && nextPath?.startsWith("/administracion")) {
      return "/inventario";
    }
    return nextPath?.startsWith("/") && !nextPath.startsWith("//")
      ? nextPath
      : "/inventario";
  }, [nextPath]);

  const continueAfterSignIn = useCallback(async () => {
    const supabase = createClient();
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();
    if (userError || !user) throw new Error("No se pudo validar la cuenta.");

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role,active")
      .eq("id", user.id)
      .single();
    if (profileError || !profile) throw new Error("No se pudo validar la cuenta.");
    if (!profile.active) {
      await supabase.auth.signOut();
      throw new Error("Esta cuenta está desactivada. Contacta al administrador.");
    }

    if (profile.role !== "admin") {
      router.replace(destination(profile.role));
      router.refresh();
      return;
    }

    const { data: assurance, error: assuranceError } =
      await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (assuranceError) throw assuranceError;
    if (assurance.currentLevel === "aal2") {
      router.replace(destination(profile.role));
      router.refresh();
      return;
    }

    const { data: factors, error: factorsError } =
      await supabase.auth.mfa.listFactors();
    if (factorsError) throw factorsError;
    const verified = factors.all.find(
      (factor) =>
        factor.factor_type === "totp" && factor.status === "verified",
    );

    if (verified) {
      setFactorId(verified.id);
      setStep("challenge");
      return;
    }

    for (const pending of factors.all.filter(
      (factor) =>
        factor.factor_type === "totp" && factor.status === "unverified",
    )) {
      const { error: unenrollError } = await supabase.auth.mfa.unenroll({
        factorId: pending.id,
      });
      if (unenrollError) throw unenrollError;
    }

    const { data: enrollment, error: enrollmentError } =
      await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "Inventarios Etiopia",
      });
    if (enrollmentError) throw enrollmentError;
    setFactorId(enrollment.id);
    setQrCode(enrollment.totp.qr_code);
    setSetupSecret(enrollment.totp.secret);
    setStep("enroll");
  }, [destination, router]);

  async function signIn(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");

    try {
      const { error: signInError } = await createClient().auth.signInWithPassword({
        email,
        password,
      });
      if (signInError) throw signInError;
      await continueAfterSignIn();
    } catch (caught) {
      setError(authErrorMessage(caught));
    } finally {
      setLoading(false);
    }
  }

  async function verifyCode(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");

    try {
      const supabase = createClient();
      const { data: challenge, error: challengeError } =
        await supabase.auth.mfa.challenge({ factorId });
      if (challengeError) throw challengeError;

      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId,
        challengeId: challenge.id,
        code,
      });
      if (verifyError) throw verifyError;

      const { data: assurance, error: assuranceError } =
        await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (assuranceError || assurance.currentLevel !== "aal2") {
        throw new Error("No se pudo confirmar la verificación en dos pasos.");
      }

      const sessionResponse = await fetch("/api/admin/verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operation: "create_session" }),
      });
      if (!sessionResponse.ok) {
        const body = await sessionResponse.json();
        throw new Error(body.error || "No se pudo validar la sesión.");
      }

      router.replace(destination("admin"));
      router.refresh();
    } catch (caught) {
      const failureResponse = await fetch("/api/admin/verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operation: "failure" }),
      }).catch(() => null);
      if (failureResponse?.ok) {
        const body = await failureResponse.json();
        if (body.locked) setLocked(true);
      }
      setError(authErrorMessage(caught));
    } finally {
      setLoading(false);
    }
  }

  async function requestUnlock() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operation: "request_unlock" }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setUnlockRequested(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo solicitar el código.");
    } finally {
      setLoading(false);
    }
  }

  async function verifyUnlock(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ operation: "verify_unlock", code: unlockCode }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setLocked(false);
      setUnlockRequested(false);
      setUnlockCode("");
      setError("Cuenta desbloqueada. Puedes intentar el código de autenticación.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo desbloquear.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-5xl flex-col justify-center px-5 py-10 sm:px-8">
      <header className="mb-8 max-w-xl">
        <p className="font-display text-3xl font-semibold leading-none text-[var(--brand)]">
          Etiopia
        </p>
        <h1 className="mt-3 text-4xl font-semibold leading-tight">
          {step === "password"
            ? mfaRequired
              ? "Confirma tu acceso"
              : "Ingreso al inventario"
            : step === "enroll"
              ? "Activa la verificación"
              : "Confirma tu identidad"}
        </h1>
        <p className="mt-2 text-[var(--muted)]">
          Control diario de cocina, bar y meseros.
        </p>
      </header>

      <section className="grid gap-8 rounded-[28px] border border-[var(--line)] bg-[var(--surface)] p-5 shadow-[0_2px_12px_rgba(41,41,35,0.04)] sm:p-8 md:grid-cols-[minmax(0,1fr)_minmax(260px,0.8fr)]">
        {step === "password" ? (
          <form onSubmit={signIn} className="max-w-xl">
            <label className="block text-sm font-semibold">
              Correo
              <input
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="mt-2 min-h-14 w-full rounded-xl border border-[var(--line)] bg-[var(--control)] px-4 text-base"
              />
            </label>
            <label className="mt-5 block text-sm font-semibold">
              Contraseña
              <span className="mt-2 flex min-h-14 rounded-xl border border-[var(--line)] bg-[var(--control)]">
                <input
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="min-w-0 flex-1 rounded-l-xl bg-transparent px-4 text-base outline-none focus-visible:outline-none"
                />
                <button
                  type="button"
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((visible) => !visible)}
                  className="min-w-20 rounded-r-xl px-3 text-sm font-semibold text-[var(--brand-dark)]"
                >
                  {showPassword ? "Ocultar" : "Ver"}
                </button>
              </span>
            </label>
            <button
              type="submit"
              disabled={loading}
              className="mt-6 min-h-14 w-full rounded-xl bg-[var(--brand)] px-5 text-lg font-bold text-white hover:bg-[var(--brand-dark)] disabled:cursor-wait disabled:opacity-60"
            >
              {loading ? "Verificando…" : "Entrar"}
            </button>
          </form>
        ) : (
          <form onSubmit={verifyCode} className="max-w-xl">
            {step === "enroll" ? (
              <div>
                <p className="text-sm leading-6 text-[var(--muted)]">
                  Escanea este código con Google Authenticator, 1Password u otra
                  aplicación de códigos. Este paso protege la cuenta de administración.
                </p>
                {qrCode && (
                  <Image
                    src={qrCode}
                    alt="Código QR para activar la verificación en dos pasos"
                    width={208}
                    height={208}
                    unoptimized
                    className="mx-auto mt-5 h-52 w-52 rounded-xl border border-[var(--line)] bg-white p-3"
                  />
                )}
                <details className="mt-4 text-sm">
                  <summary className="min-h-11 cursor-pointer font-semibold text-[var(--brand-dark)]">
                    No puedo escanear el código
                  </summary>
                  <code className="block break-all rounded-lg bg-[var(--control)] p-3 text-xs">
                    {setupSecret}
                  </code>
                </details>
                <p className="mt-4 text-sm text-[var(--muted)]">
                  Ingresa el código de seis dígitos para terminar la activación.
                </p>
              </div>
            ) : (
              <p className="text-sm leading-6 text-[var(--muted)]">
                Escribe el código vigente de tu aplicación de autenticación para
                continuar como administrador.
              </p>
            )}
            <label className="mt-5 block text-sm font-semibold">
              Código de verificación
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                value={code}
                onChange={(event) =>
                  setCode(event.target.value.replace(/\D/g, "").slice(0, 6))
                }
                className="mt-2 min-h-14 w-full rounded-xl border border-[var(--line)] bg-[var(--control)] px-4 text-center text-2xl font-bold tracking-[0.25em]"
              />
            </label>
            <button
              type="submit"
              disabled={loading || code.length !== 6}
              className="mt-5 min-h-14 w-full rounded-xl bg-[var(--brand)] px-5 text-lg font-bold text-white hover:bg-[var(--brand-dark)] disabled:cursor-wait disabled:opacity-60"
            >
              {loading ? "Verificando…" : "Verificar código"}
            </button>
          </form>
        )}

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-xl bg-[#f7e7e3] p-3 text-sm text-[var(--danger)]"
          >
            {error}
          </p>
        )}
        {locked && (
          <div className="mt-4 rounded-2xl border border-[var(--line)] bg-[var(--control)] p-4">
            <p className="font-bold">Cuenta bloqueada</p>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Solo se puede desbloquear con un código enviado al correo del administrador.
            </p>
            {!unlockRequested ? (
              <button
                type="button"
                onClick={() => void requestUnlock()}
                disabled={loading}
                className="mt-3 min-h-12 w-full rounded-xl border border-[var(--line)] bg-white px-4 font-bold"
              >
                Enviar código al correo
              </button>
            ) : (
              <form className="mt-3" onSubmit={verifyUnlock}>
                <input
                  value={unlockCode}
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  onChange={(event) =>
                    setUnlockCode(event.target.value.replace(/\D/g, "").slice(0, 6))
                  }
                  className="min-h-12 w-full rounded-xl border border-[var(--line)] bg-white px-4 text-center text-xl font-bold tracking-[0.25em]"
                  aria-label="Código de desbloqueo"
                />
                <button
                  type="submit"
                  disabled={loading || unlockCode.length !== 6}
                  className="mt-3 min-h-12 w-full rounded-xl bg-[var(--brand)] px-4 font-bold text-white"
                >
                  Desbloquear
                </button>
              </form>
            )}
          </div>
        )}
        <aside className="flex flex-col justify-end rounded-2xl bg-[var(--control)] p-5 md:min-h-64">
          <p className="font-display text-2xl font-semibold">Un conteo claro, un turno tranquilo.</p>
          <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
            El equipo registra lo suyo. Las cuentas de administración confirman
            su identidad en dos pasos.
          </p>
        </aside>
      </section>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-md px-5 py-10">Cargando…</main>}>
      <LoginForm />
    </Suspense>
  );
}
