"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type UserRow = {
  id: string;
  name: string;
  role: "admin" | "cocina" | "bar" | "mesero";
  active: boolean;
};

export default function AdminPage() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"cocina" | "bar" | "mesero">("cocina");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  useEffect(() => {
    void loadUsers();
  }, []);

  async function loadUsers() {
    try {
      const supabase = createClient();
      const { data, error: loadError } = await supabase
        .from("profiles")
        .select("id,name,role,active")
        .order("name");
      if (loadError) throw loadError;
      setUsers(data ?? []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No fue posible cargar usuarios.");
    }
  }

  async function manage(operation: "create" | "deactivate" | "activate" | "reset", userId?: string) {
    setError("");
    setSaved("");
    try {
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          operation === "create"
            ? { operation, name, email, password, role }
            : operation === "reset"
              ? { operation, userId, password }
              : { operation, userId },
        ),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setSaved(operation === "create" ? "Usuario creado." : "Usuario actualizado.");
      setName("");
      setEmail("");
      setPassword("");
      await loadUsers();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No fue posible actualizar.");
    }
  }

  return (
    <main className="mx-auto min-h-[100dvh] max-w-2xl px-4 py-6">
      <header>
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-[var(--brand)]">
          Administración
        </p>
        <h1 className="mt-2 text-3xl font-bold">Usuarios</h1>
      </header>

      <section className="mt-6 rounded-[24px] border border-[var(--line)] bg-white p-5">
        <h2 className="text-lg font-bold">Crear usuario</h2>
        <div className="mt-4 grid gap-3">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Nombre"
            className="min-h-12 rounded-xl border border-[var(--line)] px-4"
          />
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="Correo"
            className="min-h-12 rounded-xl border border-[var(--line)] px-4"
          />
          <input
            type="password"
            value={password}
            minLength={12}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Contraseña de mínimo 12 caracteres"
            className="min-h-12 rounded-xl border border-[var(--line)] px-4"
          />
          <select
            value={role}
            onChange={(event) => setRole(event.target.value as "cocina" | "bar" | "mesero")}
            className="min-h-12 rounded-xl border border-[var(--line)] px-4"
          >
            <option value="cocina">Cocina</option>
            <option value="bar">Bar</option>
            <option value="mesero">Mesero</option>
          </select>
          <button
            type="button"
            onClick={() => void manage("create")}
            className="min-h-12 rounded-xl bg-[var(--brand)] font-bold text-white"
          >
            Crear usuario
          </button>
        </div>
      </section>

      {(error || saved) && (
        <p
          role="status"
          className={`mt-4 rounded-xl p-3 text-sm font-semibold ${
            error ? "bg-red-50 text-[var(--danger)]" : "bg-green-50 text-green-800"
          }`}
        >
          {error || saved}
        </p>
      )}

      <section className="mt-6 space-y-3">
        {users.map((user) => (
          <article key={user.id} className="rounded-2xl border border-[var(--line)] bg-white p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-bold">{user.name}</p>
                <p className="text-sm text-[var(--muted)]">
                  {user.role} · {user.active ? "Activo" : "Inactivo"}
                </p>
              </div>
              {user.role !== "admin" && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        user.active &&
                        !window.confirm(`¿Desactivar a ${user.name}?`)
                      ) {
                        return;
                      }
                      void manage(
                        user.active ? "deactivate" : "activate",
                        user.id,
                      );
                    }}
                    className="min-h-11 rounded-xl border border-[var(--line)] px-3 text-sm font-bold"
                  >
                    {user.active ? "Desactivar" : "Activar"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        !password ||
                        !window.confirm(`¿Restablecer la contraseña de ${user.name}?`)
                      ) {
                        setError(
                          "Escribe primero una contraseña nueva de mínimo 12 caracteres.",
                        );
                        return;
                      }
                      void manage("reset", user.id);
                    }}
                    className="min-h-11 rounded-xl border border-[var(--line)] px-3 text-sm font-bold"
                  >
                    Restablecer
                  </button>
                </div>
              )}
            </div>
          </article>
        ))}
      </section>
    </main>
  );
}
