"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function signIn(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");

    try {
      const supabase = createClient();
      const { data, error: signInError } =
        await supabase.auth.signInWithPassword({ email, password });

      if (signInError) throw signInError;

      const { data: factors } =
        await supabase.auth.mfa.listFactors();
      const adminProfile = await supabase
        .from("profiles")
        .select("role")
        .eq("id", data.user.id)
        .single();

      if (adminProfile.data?.role === "admin") {
        const verified = factors?.totp?.some(
          (factor) => factor.status === "verified",
        );
        if (!verified) {
          setError(
            "El administrador debe activar MFA antes de continuar.",
          );
          await supabase.auth.signOut();
          return;
        }
      }

      router.replace(searchParams.get("next") || "/inventario");
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No fue posible iniciar sesión.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-md flex-col px-5 py-8">
      <header>
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[var(--brand)]">
          Etiopia
        </p>
        <h1 className="mt-3 text-3xl font-bold">Ingresar</h1>
      </header>

      <form
        onSubmit={signIn}
        className="mt-10 rounded-[28px] border border-[var(--line)] bg-white p-5"
      >
        <label className="block text-sm font-semibold">
          Correo
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="mt-2 min-h-14 w-full rounded-2xl border border-[var(--line)] bg-[var(--paper)] px-4 text-base"
          />
        </label>
        <label className="mt-5 block text-sm font-semibold">
          Contraseña
          <input
            type="password"
            autoComplete="current-password"
            required
            minLength={12}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="mt-2 min-h-14 w-full rounded-2xl border border-[var(--line)] bg-[var(--paper)] px-4 text-base"
          />
        </label>

        {error && (
          <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-[var(--danger)]">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="mt-6 min-h-14 w-full rounded-2xl bg-[var(--brand)] text-lg font-bold text-white disabled:opacity-60"
        >
          {loading ? "Ingresando…" : "Entrar"}
        </button>
      </form>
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
