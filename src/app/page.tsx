import Link from "next/link";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-md flex-col justify-between px-5 py-8">
      <header>
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[var(--brand)]">
          Etiopia
        </p>
        <h1 className="mt-3 max-w-sm text-4xl font-bold leading-tight">
          Inventario diario
        </h1>
      </header>
      <section className="rounded-[28px] border border-[var(--line)] bg-white p-6 shadow-[0_16px_50px_rgba(29,38,31,0.08)]">
        <p className="text-lg leading-7 text-[var(--muted)]">
          Cuenta cocina, bar y meseros en una sola conversación rápida.
        </p>
        <Link
          href="/login"
          className="mt-6 flex min-h-14 w-full items-center justify-center rounded-2xl bg-[var(--brand)] px-5 text-lg font-bold text-white"
        >
          Ingresar
        </Link>
      </section>
      <p className="text-center text-sm text-[var(--muted)]">
        Zona horaria: America/Bogota
      </p>
    </main>
  );
}
