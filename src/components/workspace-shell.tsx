"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Role = "admin" | "cocina" | "bar" | "mesero";

const links = [
  { href: "/inventario", label: "Inventario" },
  { href: "/productos", label: "Productos" },
  { href: "/historial", label: "Historial" },
];

const roleLabels: Record<Role, string> = {
  admin: "Administración",
  cocina: "Cocina",
  bar: "Bar",
  mesero: "Meseros",
};

export function WorkspaceShell({
  role,
  name,
  children,
}: {
  role: Role;
  name: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [logoutError, setLogoutError] = useState("");
  const items =
    role === "admin"
      ? [...links, { href: "/administracion", label: "Usuarios" }]
      : links;

  async function signOut() {
    setLogoutError("");
    const { error } = await createClient().auth.signOut();
    if (error) {
      setLogoutError("No se pudo cerrar sesión. Inténtalo de nuevo.");
      return;
    }
    router.replace("/login");
    router.refresh();
  }

  function navItem(item: (typeof items)[number], compact = false) {
    const active =
      pathname === item.href ||
      (item.href !== "/inventario" && pathname.startsWith(`${item.href}/`));

    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={`flex min-h-12 items-center rounded-xl font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand)] ${
          compact
            ? "justify-center px-1 text-center text-[11px] leading-tight"
            : "px-4 text-sm"
        } ${
          active
            ? "bg-[var(--brand)] text-white"
            : "text-[var(--ink)] hover:bg-[var(--control)]"
        }`}
      >
        {item.label}
      </Link>
    );
  }

  return (
    <div className="min-h-dvh lg:pl-64">
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-[var(--line)] bg-[var(--paper)] px-5 py-6 lg:flex">
        <Link href="/inventario" className="rounded-lg">
          <span className="font-display text-3xl font-semibold leading-none text-[var(--ink)]">
            Etiopia
          </span>
          <span className="mt-1 block text-sm text-[var(--muted)]">
            Control de inventario
          </span>
        </Link>
        <p className="mt-10 text-sm font-semibold text-[var(--muted)]">
          {roleLabels[role]}
        </p>
        <nav aria-label="Navegación principal" className="mt-3 grid gap-1">
          {items.map((item) => navItem(item))}
        </nav>
        <div className="mt-auto border-t border-[var(--line)] pt-4">
          <p className="truncate text-sm font-semibold">{name}</p>
          <button
            type="button"
            onClick={() => void signOut()}
            className="mt-3 min-h-11 w-full rounded-xl px-4 text-left text-sm font-semibold text-[var(--muted)] hover:bg-[var(--control)] focus-visible:outline-2 focus-visible:outline-[var(--brand)]"
          >
            Cerrar sesión
          </button>
        </div>
      </aside>

      <div className="mx-auto min-h-dvh w-full max-w-[1600px] px-4 pb-28 pt-5 sm:px-6 lg:px-10 lg:py-9">
        {children}
      </div>

      <nav
        aria-label="Navegación principal"
        className="fixed inset-x-0 bottom-0 z-20 grid border-t border-[var(--line)] bg-[var(--surface)]/95 px-2 pb-[max(8px,env(safe-area-inset-bottom))] pt-2 backdrop-blur lg:hidden"
        style={{ gridTemplateColumns: `repeat(${items.length + 1}, minmax(0, 1fr))` }}
      >
        {items.map((item) => navItem(item, true))}
        <button
          type="button"
          onClick={() => void signOut()}
          className="min-h-12 rounded-xl px-1 text-center text-[11px] font-semibold leading-tight text-[var(--muted)] focus-visible:outline-2 focus-visible:outline-[var(--brand)]"
        >
          Cerrar sesión
        </button>
      </nav>

      {logoutError && (
        <p
          role="alert"
          className="fixed bottom-20 left-4 right-4 z-30 rounded-xl bg-[var(--danger)] p-3 text-center text-sm font-semibold text-white lg:bottom-6 lg:left-auto lg:right-6"
        >
          {logoutError}
        </p>
      )}
    </div>
  );
}
