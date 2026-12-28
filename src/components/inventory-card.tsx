"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { parseQuantity } from "@/lib/inventory";

export type InventoryProduct = {
  id: string;
  name: string;
  category: string;
  minimum: number | null;
  supplier: string | null;
  prepared: boolean;
};

type Props = {
  sessionId: string;
  products: InventoryProduct[];
};

export function InventoryCard({ sessionId, products }: Props) {
  const [index, setIndex] = useState(() => {
    if (typeof window === "undefined") return 0;
    return Number(localStorage.getItem(`inventory-index-${sessionId}`) || 0);
  });
  const [quantity, setQuantity] = useState("");
  const [action, setAction] = useState("Igual");
  const [novelty, setNovelty] = useState("");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [summary, setSummary] = useState("");
  const [nextTurnNote, setNextTurnNote] = useState("");
  const [closed, setClosed] = useState(false);

  const product = products[index];
  const progress = useMemo(
    () => (products.length ? `${index + 1} de ${products.length}` : "0 de 0"),
    [index, products.length],
  );

  useEffect(() => {
    localStorage.setItem(`inventory-index-${sessionId}`, String(index));
  }, [index, sessionId]);

  async function save(nextAction = action) {
    if (!product) return;
    setSaved(false);
    setError("");

    const parsed = parseQuantity(quantity);
    try {
      const response = await fetch("/api/inventory/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          productId: product.id,
          quantity: parsed,
          action: nextAction,
          novelty,
          snapshot: product,
        }),
      });
      if (!response.ok) {
        const body = await response.json();
        throw new Error(body.error || "No se pudo guardar.");
      }
      setSaved(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo guardar.");
    }
  }

  async function move(delta: number) {
    await save();
    const next = Math.max(0, Math.min(products.length - 1, index + delta));
    setIndex(next);
    setQuantity("");
    setAction("Igual");
    setNovelty("");
    setSaved(false);
  }

  function chooseAction(nextAction: string) {
    setAction(nextAction);
    void save(nextAction);
  }

  async function closeInventory() {
    setError("");
    try {
      await save();
      const response = await fetch("/api/inventory/close", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          summary,
          notes: nextTurnNote,
        }),
      });
      if (!response.ok) {
        const body = await response.json();
        throw new Error(body.error || "No se pudo cerrar.");
      }
      setClosed(true);
      localStorage.removeItem(`inventory-index-${sessionId}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo cerrar.");
    }
  }

  function finalText() {
    return [
      `Pedido ${product.category}`,
      "Pedido separado por proveedor",
      "Preparacion del siguiente turno",
      "Hacer: revisar preparados",
      "Reponer: revisar pedidos",
      "Porcionar: revisar porcionados",
      `Informe: ${product.category}`,
      `Resumen: ${summary || "Sin resumen"}`,
      `Novedades: ${novelty || "Ninguna"}`,
      `Nota siguiente turno: ${nextTurnNote || "Ninguna"}`,
    ].join("\n");
  }

  if (!product) {
    return (
      <main className="mx-auto max-w-md px-5 py-10">
        <p className="rounded-2xl bg-white p-5 text-[var(--muted)]">
          No hay productos en esta area.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-[100dvh] max-w-md flex-col px-4 py-5">
      <header className="flex items-center justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--brand)]">
            {product.category}
          </p>
          <p className="mt-1 text-sm font-semibold text-[var(--muted)]">
            Porcionado, {progress}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/historial"
            className="rounded-full border border-[var(--line)] bg-white px-3 py-2 text-xs font-bold"
          >
            Historial
          </Link>
          <span
            className={`rounded-full px-3 py-1 text-xs font-bold ${
              saved ? "bg-green-100 text-green-800" : "bg-white text-[var(--muted)]"
            }`}
          >
            {saved ? "Guardado" : "Sin cambios"}
          </span>
        </div>
      </header>

      <section className="mt-5 flex-1 rounded-[28px] border border-[var(--line)] bg-white p-5 shadow-[0_16px_50px_rgba(29,38,31,0.07)]">
        <p className="text-sm text-[var(--muted)]">
          Ultimo dato · Minimo {product.minimum ?? "sin minimo"}
        </p>
        <h1 className="mt-2 text-3xl font-bold leading-tight">{product.name}</h1>

        <div className="mt-6 flex items-center gap-3">
          <button
            type="button"
            onClick={() => setQuantity((current) => {
              const parsed = parseQuantity(current);
              return String(Math.max(0, parsed - 0.5));
            })}
            className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[var(--line)] text-3xl font-bold"
            aria-label="Restar"
          >
            −
          </button>
          <input
            value={quantity}
            inputMode="decimal"
            placeholder="0"
            onChange={(event) => setQuantity(event.target.value)}
            className="h-16 min-w-0 flex-1 rounded-2xl border-2 border-[var(--brand)] bg-[var(--paper)] px-3 text-center text-3xl font-bold"
            aria-label="Cantidad"
          />
          <button
            type="button"
            onClick={() => setQuantity((current) => {
              const parsed = parseQuantity(current);
              return String(parsed + 0.5);
            })}
            className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[var(--line)] text-3xl font-bold"
            aria-label="Sumar"
          >
            +
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3">
          {["Igual", "Hay", "Poco", "No hay", "Pedir"].map((label) => (
            <button
              key={label}
              type="button"
              onClick={() => chooseAction(label)}
              className={`min-h-12 rounded-2xl border px-3 font-bold ${
                action === label
                  ? "border-[var(--brand)] bg-green-50 text-[var(--brand-dark)]"
                  : "border-[var(--line)] bg-white"
              }`}
            >
              {label}
            </button>
          ))}
          {product.prepared ? (
            <button
              type="button"
              onClick={() => chooseAction("Hacer")}
              className="min-h-12 rounded-2xl border border-[var(--line)] font-bold"
            >
              Hacer
            </button>
          ) : (
            <button
              type="button"
              onClick={() => chooseAction("Por porcionar")}
              className="min-h-12 rounded-2xl border border-[var(--line)] font-bold"
            >
              Por porcionar
            </button>
          )}
        </div>

        <label className="mt-5 block text-sm font-semibold">
          Novedad
          <textarea
            value={novelty}
            onChange={(event) => setNovelty(event.target.value)}
            onBlur={() => void save()}
            rows={2}
            className="mt-2 w-full resize-none rounded-2xl border border-[var(--line)] bg-[var(--paper)] px-4 py-3"
            placeholder="Dañado, vencido o novedad"
          />
        </label>

        {error && (
          <p role="alert" className="mt-3 text-sm font-semibold text-[var(--danger)]">
            {error}
          </p>
        )}
      </section>

      {index === products.length - 1 && (
        <section className="mt-4 rounded-[24px] border border-[var(--line)] bg-white p-4">
          <h2 className="font-bold">Resumen y cierre</h2>
          <textarea
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            rows={2}
            placeholder="Resumen editable"
            className="mt-3 w-full resize-none rounded-xl border border-[var(--line)] px-3 py-2"
          />
          <textarea
            value={nextTurnNote}
            onChange={(event) => setNextTurnNote(event.target.value)}
            rows={2}
            placeholder="Nota para el siguiente turno"
            className="mt-3 w-full resize-none rounded-xl border border-[var(--line)] px-3 py-2"
          />
          {closed ? (
            <div className="mt-3 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => void navigator.clipboard.writeText(finalText())}
                className="min-h-12 rounded-xl border border-[var(--line)] font-bold"
              >
                Copiar
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(finalText())}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-12 items-center justify-center rounded-xl bg-[var(--brand)] font-bold text-white"
              >
                WhatsApp
              </a>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void closeInventory()}
              className="mt-3 min-h-12 w-full rounded-xl bg-[var(--brand)] font-bold text-white"
            >
              Confirmar cierre
            </button>
          )}
        </section>
      )}

      <footer className="mt-4 grid grid-cols-[1fr_1fr] gap-3">
        <button
          type="button"
          disabled={index === 0}
          onClick={() => void move(-1)}
          className="min-h-14 rounded-2xl border border-[var(--line)] bg-white font-bold disabled:opacity-40"
        >
          Atrás
        </button>
        <button
          type="button"
          onClick={() => void move(1)}
          disabled={index === products.length - 1}
          className="min-h-14 rounded-2xl bg-[var(--brand)] font-bold text-white disabled:opacity-40"
        >
          Siguiente
        </button>
      </footer>
    </main>
  );
}
