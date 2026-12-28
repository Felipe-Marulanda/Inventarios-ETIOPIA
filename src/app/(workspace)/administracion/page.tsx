"use client";

import { useCallback, useEffect, useState } from "react";

type Area = "cocina" | "bar" | "mesero";
type UserRow = {
  id: string;
  name: string;
  email: string;
  role: "admin" | Area;
  active: boolean;
};

const areas: { value: Area; label: string }[] = [
  { value: "cocina", label: "Cocina" },
  { value: "bar", label: "Bar" },
  { value: "mesero", label: "Meseros" },
];

const inputClass =
  "min-h-12 w-full rounded-xl border border-[var(--line)] bg-[var(--control)] px-4";

export default function AdminPage() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Area>("cocina");
  const [editingId, setEditingId] = useState("");
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editRole, setEditRole] = useState<Area>("cocina");
  const [resetUserId, setResetUserId] = useState("");
  const [resetPassword, setResetPassword] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  const fetchUsers = useCallback(async (): Promise<UserRow[]> => {
    const response = await fetch("/api/admin/users");
    const body = await response.json();
    if (!response.ok) throw new Error(body.error);
    return body.users ?? [];
  }, []);

  useEffect(() => {
    let current = true;
    void fetchUsers()
      .then((nextUsers) => {
        if (current) setUsers(nextUsers);
      })
      .catch((caught: unknown) => {
        if (current) {
          setError(
            caught instanceof Error
              ? caught.message
              : "No fue posible cargar los usuarios.",
          );
        }
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [fetchUsers]);

  async function refreshUsers() {
    setLoading(true);
    try {
      setUsers(await fetchUsers());
      setError("");
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No fue posible cargar los usuarios.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function manage(
    payload: Record<string, string>,
    successMessage: string,
  ) {
    setError("");
    setSaved("");
    setPending(true);
    try {
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);

      setSaved(successMessage);
      setPassword("");
      setResetPassword("");
      setResetUserId("");
      setEditingId("");
      await refreshUsers();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "No fue posible actualizar.",
      );
    } finally {
      setPending(false);
    }
  }

  function edit(user: UserRow) {
    if (user.role === "admin") return;
    setEditingId(user.id);
    setEditName(user.name);
    setEditEmail(user.email);
    setEditRole(user.role);
    setError("");
    setSaved("");
  }

  return (
    <main className="mx-auto max-w-[1400px]">
      <div>
      <header>
        <p className="text-sm font-semibold text-[var(--brand)]">Equipo</p>
        <h1 className="mt-1 text-4xl font-semibold">Usuarios</h1>
        <p className="mt-2 text-[var(--muted)]">
          Administra las cuentas y el área de cada persona.
        </p>
      </header>

      {(error || saved) && (
        <p
          role={error ? "alert" : "status"}
          className={`mt-5 rounded-xl p-3 text-sm font-semibold ${
            error
              ? "bg-[#f7e7e3] text-[var(--danger)]"
              : "bg-[#e5eee5] text-[var(--brand-dark)]"
          }`}
        >
          {error || saved}
        </p>
      )}

      <div className="mt-7 grid items-start gap-7 lg:grid-cols-[minmax(300px,0.72fr)_minmax(0,1.28fr)]">
        <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6">
          <h2 className="text-2xl font-semibold">Crear usuario</h2>
          <form
            className="mt-5 grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void manage(
                { operation: "create", name, email, password, role },
                "Usuario creado.",
              );
              setName("");
              setEmail("");
            }}
          >
            <label className="text-sm font-semibold">
              Nombre
              <input
                required
                value={name}
                onChange={(event) => setName(event.target.value)}
                className={`mt-2 ${inputClass}`}
              />
            </label>
            <label className="text-sm font-semibold">
              Correo
              <input
                required
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className={`mt-2 ${inputClass}`}
              />
            </label>
            <label className="text-sm font-semibold">
              Área
              <select
                value={role}
                onChange={(event) => setRole(event.target.value as Area)}
                className={`mt-2 ${inputClass}`}
              >
                {areas.map((area) => (
                  <option key={area.value} value={area.value}>
                    {area.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm font-semibold">
              Contraseña inicial
              <input
                required
                type="password"
                autoComplete="new-password"
                minLength={12}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className={`mt-2 ${inputClass}`}
              />
              <span className="mt-1 block font-normal text-[var(--muted)]">
                Mínimo 12 caracteres.
              </span>
            </label>
            <button
              type="submit"
              disabled={pending}
              className="min-h-12 rounded-xl bg-[var(--brand)] px-4 font-bold text-white hover:bg-[var(--brand-dark)] disabled:opacity-60"
            >
              {pending ? "Guardando…" : "Crear usuario"}
            </button>
          </form>
        </section>

        <section>
          <div className="flex min-h-12 items-center justify-between gap-3">
            <h2 className="text-2xl font-semibold">Equipo actual</h2>
            <span className="text-sm text-[var(--muted)]">
              {users.length} {users.length === 1 ? "cuenta" : "cuentas"}
            </span>
          </div>

          {loading ? (
            <p className="mt-4 rounded-2xl bg-[var(--surface)] p-5 text-[var(--muted)]">
              Cargando usuarios…
            </p>
          ) : users.length === 0 ? (
            <p className="mt-4 rounded-2xl bg-[var(--surface)] p-5 text-[var(--muted)]">
              Aún no hay usuarios para mostrar.
            </p>
          ) : (
            <div className="mt-3 grid gap-3">
              {users.map((user) => {
                const areaLabel =
                  areas.find((area) => area.value === user.role)?.label ??
                  "Administración";
                const isEditing = editingId === user.id;
                const isResetting = resetUserId === user.id;

                return (
                  <article
                    key={user.id}
                    className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-bold">{user.name}</p>
                        <p className="mt-1 break-all text-sm text-[var(--muted)]">
                          {user.email}
                        </p>
                        <p className="mt-2 text-sm">
                          {areaLabel}
                          <span className="px-2 text-[var(--line)]">/</span>
                          <span
                            className={
                              user.active
                                ? "font-semibold text-[var(--brand-dark)]"
                                : "font-semibold text-[var(--danger)]"
                            }
                          >
                            {user.active ? "Activo" : "Inactivo"}
                          </span>
                        </p>
                      </div>
                      {user.role === "admin" ? (
                        <span className="rounded-full bg-[var(--control)] px-3 py-2 text-xs font-semibold text-[var(--muted)]">
                          Cuenta protegida
                        </span>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => edit(user)}
                            className="min-h-10 rounded-lg border border-[var(--line)] px-3 text-sm font-semibold"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            disabled={pending}
                            onClick={() => {
                              const operation = user.active
                                ? "deactivate"
                                : "activate";
                              if (
                                user.active &&
                                !window.confirm(`¿Desactivar a ${user.name}?`)
                              ) {
                                return;
                              }
                              void manage(
                                { operation, userId: user.id },
                                user.active
                                  ? "Usuario desactivado."
                                  : "Usuario activado.",
                              );
                            }}
                            className="min-h-10 rounded-lg border border-[var(--line)] px-3 text-sm font-semibold disabled:opacity-50"
                          >
                            {user.active ? "Desactivar" : "Activar"}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResetUserId(isResetting ? "" : user.id);
                              setResetPassword("");
                              setError("");
                            }}
                            className="min-h-10 rounded-lg border border-[var(--line)] px-3 text-sm font-semibold"
                          >
                            Contraseña
                          </button>
                        </div>
                      )}
                    </div>

                    {isEditing && (
                      <form
                        className="mt-5 grid gap-3 border-t border-[var(--line)] pt-4 sm:grid-cols-2"
                        onSubmit={(event) => {
                          event.preventDefault();
                          void manage(
                            {
                              operation: "update",
                              userId: user.id,
                              name: editName,
                              email: editEmail,
                              role: editRole,
                            },
                            "Cambios guardados.",
                          );
                        }}
                      >
                        <label className="text-sm font-semibold">
                          Nombre
                          <input
                            required
                            value={editName}
                            onChange={(event) => setEditName(event.target.value)}
                            className={`mt-2 ${inputClass}`}
                          />
                        </label>
                        <label className="text-sm font-semibold">
                          Correo
                          <input
                            required
                            type="email"
                            value={editEmail}
                            onChange={(event) => setEditEmail(event.target.value)}
                            className={`mt-2 ${inputClass}`}
                          />
                        </label>
                        <label className="text-sm font-semibold">
                          Área
                          <select
                            value={editRole}
                            onChange={(event) =>
                              setEditRole(event.target.value as Area)
                            }
                            className={`mt-2 ${inputClass}`}
                          >
                            {areas.map((area) => (
                              <option key={area.value} value={area.value}>
                                {area.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <div className="flex items-end gap-2">
                          <button
                            type="submit"
                            disabled={pending}
                            className="min-h-12 flex-1 rounded-xl bg-[var(--brand)] px-3 font-bold text-white disabled:opacity-60"
                          >
                            Guardar
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId("")}
                            className="min-h-12 rounded-xl border border-[var(--line)] px-3 font-semibold"
                          >
                            Cancelar
                          </button>
                        </div>
                      </form>
                    )}

                    {isResetting && (
                      <form
                        className="mt-5 flex flex-col gap-3 border-t border-[var(--line)] pt-4 sm:flex-row"
                        onSubmit={(event) => {
                          event.preventDefault();
                          if (
                            !window.confirm(
                              `¿Restablecer la contraseña de ${user.name}?`,
                            )
                          ) {
                            return;
                          }
                          void manage(
                            {
                              operation: "reset",
                              userId: user.id,
                              password: resetPassword,
                            },
                            "Contraseña restablecida.",
                          );
                        }}
                      >
                        <label className="flex-1 text-sm font-semibold">
                          Nueva contraseña
                          <input
                            required
                            type="password"
                            minLength={12}
                            autoComplete="new-password"
                            value={resetPassword}
                            onChange={(event) =>
                              setResetPassword(event.target.value)
                            }
                            className={`mt-2 ${inputClass}`}
                          />
                        </label>
                        <button
                          type="submit"
                          disabled={pending}
                          className="min-h-12 self-end rounded-xl bg-[var(--brand)] px-4 font-bold text-white disabled:opacity-60"
                        >
                          Restablecer
                        </button>
                      </form>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
      </div>
    </main>
  );
}
