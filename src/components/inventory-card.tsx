"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { copyTextToClipboard } from "@/lib/copy-text-to-clipboard";
import { parseInventoryIndex, parseQuantity } from "@/lib/inventory";

const subscribeToHydration = () => () => {};
const getHydratedSnapshot = () => true;
const getServerHydratedSnapshot = () => false;

export type InventoryProduct = {
  id: string;
  name: string;
  category: string;
  minimum: number | null;
  unit: string;
  supplier: string | null;
  orderName: string | null;
  previousQuantity: number | null;
  prepared: boolean;
};

export type SavedInventoryEntry = {
  quantity: number | null;
  quantitySource: string;
  entryStatus: string;
  action: string | null;
  novelty: string | null;
};

type InventoryDraft = {
  quantity: string;
  action: string;
  novelty: string;
};

type Props = {
  sessionId: string;
  products: InventoryProduct[];
  initialEntries: Record<string, SavedInventoryEntry>;
  groupedByCategory?: boolean;
};

const actionLabels = [
  "Igual",
  "Hay",
  "Poco",
  "No hay",
  "Pedir",
  "Hacer",
  "Por porcionar",
];
const emptyDraft: InventoryDraft = {
  quantity: "",
  action: "Igual",
  novelty: "",
};

function draftFromEntry(entry?: SavedInventoryEntry): InventoryDraft {
  const actionValue = (entry?.action ?? entry?.entryStatus ?? "Igual").trim();
  const action =
    actionLabels.find(
      (label) =>
        label.toLocaleLowerCase("es") === actionValue.toLocaleLowerCase("es"),
    ) ?? "Igual";
  const hasVisibleQuantity =
    entry?.quantity !== null &&
    entry?.quantity !== undefined &&
    entry.quantitySource !== "carried" &&
    entry.quantitySource !== "legacy_unknown" &&
    entry.quantitySource !== "none";

  return {
    quantity: hasVisibleQuantity ? String(entry.quantity) : "",
    action,
    novelty: entry?.novelty ?? "",
  };
}

export function InventoryCard({
  sessionId,
  products,
  initialEntries,
  groupedByCategory = false,
}: Props) {
  const hydrated = useSyncExternalStore(
    subscribeToHydration,
    getHydratedSnapshot,
    getServerHydratedSnapshot,
  );
  const [indexState, setIndexState] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, InventoryDraft>>(() =>
    Object.fromEntries(
      products.map((item) => [item.id, draftFromEntry(initialEntries[item.id])]),
    ),
  );
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [summary, setSummary] = useState("");
  const [nextTurnNote, setNextTurnNote] = useState("");
  const [closed, setClosed] = useState(false);
  const [reportMessage, setReportMessage] = useState("");
  const [copyStatus, setCopyStatus] = useState("");

  const indexKey = `inventory-index-${sessionId}`;
  const index =
    hydrated && !closed
      ? parseInventoryIndex(localStorage.getItem(indexKey), products.length)
      : indexState;
  const product = products[index];
  const draft = product ? drafts[product.id] ?? emptyDraft : emptyDraft;
  const { quantity, action, novelty } = draft;
  const progress = useMemo(
    () => (products.length ? `${index + 1} de ${products.length}` : "0 de 0"),
    [index, products.length],
  );
  const groupProgress = useMemo(() => {
    if (!groupedByCategory || !product) return null;
    const groups = [...new Set(products.map((item) => item.category))];
    const productsInGroup = products.filter(
      (item) => item.category === product.category,
    );
    const productInGroup = productsInGroup.findIndex(
      (item) => item.id === product.id,
    );

    return `Grupo ${groups.indexOf(product.category) + 1} de ${groups.length} · ${productInGroup + 1} de ${productsInGroup.length} productos`;
  }, [groupedByCategory, product, products]);

  function updateDraft(patch: Partial<InventoryDraft>) {
    if (!product) return;
    setDrafts((current) => ({
      ...current,
      [product.id]: { ...(current[product.id] ?? emptyDraft), ...patch },
    }));
  }

  async function save(nextAction = action): Promise<boolean> {
    if (!product) return false;
    setSaved(false);
    setError("");

    const parsed = quantity.trim() ? parseQuantity(quantity) : null;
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
        }),
      });
      if (!response.ok) {
        const body = await response.json();
        throw new Error(body.error || "No se pudo guardar.");
      }
      setSaved(true);
      return true;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo guardar.");
      return false;
    }
  }

  async function move(delta: number) {
    if (!(await save())) return;
    const next = Math.max(0, Math.min(products.length - 1, index + delta));
    setIndexState(next);
    localStorage.setItem(indexKey, String(next));
    setSaved(false);
  }

  function chooseAction(nextAction: string) {
    updateDraft({ action: nextAction });
    void save(nextAction);
  }

  async function copyReport() {
    try {
      await copyTextToClipboard(reportMessage);
      setCopyStatus("Copiado");
      setError("");
    } catch {
      setCopyStatus("");
      setError("No se pudo copiar. Selecciona el mensaje y cópialo manualmente.");
    }
  }

  async function closeInventory() {
    setError("");
    try {
      if (!(await save())) return;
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
      const body = (await response.json()) as { message?: unknown };
      if (typeof body.message !== "string") {
        throw new Error("El inventario cerró, pero no se recibió el mensaje final.");
      }
      setReportMessage(body.message);
      setIndexState(index);
      setClosed(true);
      localStorage.removeItem(indexKey);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo cerrar.");
    }
  }

  if (!hydrated) {
    return (
      <main className="mx-auto max-w-3xl px-5 py-10 text-[var(--muted)]">
        Retomando inventario…
      </main>
    );
  }

  if (!product) {
    return (
      <main className="mx-auto max-w-3xl px-5 py-10">
        <p className="rounded-2xl bg-[var(--surface)] p-5 text-[var(--muted)]">
          No hay productos activos para contar. Agrega el primero desde
          {" "}
          <Link className="font-semibold text-[var(--brand-dark)] underline" href="/productos">
            Productos
          </Link>
          .
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-[calc(100dvh-4rem)] max-w-5xl flex-col px-1 py-3 sm:px-2">
      <header className="flex items-center justify-between">
        <div>
          <p
            className={`font-bold text-[var(--brand)] ${
              groupedByCategory
                ? "text-sm"
                : "text-xs uppercase tracking-[0.16em]"
            }`}
          >
            {product.category}
          </p>
          <p className="mt-1 text-sm font-semibold text-[var(--muted)]">
            {groupProgress ?? `Producto ${progress}`}
          </p>
          {groupedByCategory && (
            <p className="mt-1 text-xs text-[var(--muted)]">
              Producto {progress} del inventario
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`rounded-full px-3 py-1 text-xs font-bold ${
              saved
                ? "bg-[#e5eee5] text-[var(--brand-dark)]"
                : "bg-[var(--surface)] text-[var(--muted)]"
            }`}
          >
            {saved ? "Guardado" : "Sin cambios"}
          </span>
        </div>
      </header>

      <section className="mt-5 grid min-w-0 flex-1 gap-7 rounded-[24px] border border-[var(--line)] bg-[var(--surface)] p-5 shadow-[0_2px_12px_rgba(41,41,35,0.05)] md:grid-cols-[minmax(0,1.1fr)_minmax(280px,0.9fr)] md:gap-10 md:p-8">
        <div className="min-w-0">
          <p className="text-sm text-[var(--muted)]">
            Mínimo de turno · {product.minimum ?? "sin mínimo"}{" "}
            {product.minimum == null ? "" : product.unit}
          </p>
          <h1 className="mt-2 text-4xl font-semibold leading-tight">{product.name}</h1>

          <div className="mt-6 flex items-center gap-3">
            <button
              type="button"
              onClick={() =>
                updateDraft({
                  quantity: String(Math.max(0, parseQuantity(quantity) - 0.5)),
                })
              }
              className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[var(--line)] text-3xl font-bold"
              aria-label="Restar"
            >
              −
            </button>
            <input
              value={quantity}
              inputMode="decimal"
              placeholder="Cantidad"
              onChange={(event) =>
                updateDraft({ quantity: event.target.value })
              }
              className="h-16 min-w-0 flex-1 rounded-2xl border-2 border-[var(--brand)] bg-[var(--control)] px-3 text-center text-3xl font-bold"
              aria-label="Cantidad"
              aria-describedby="previous-quantity"
            />
            <button
              type="button"
              onClick={() =>
                updateDraft({
                  quantity: String(parseQuantity(quantity) + 0.5),
                })
              }
              className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[var(--line)] text-3xl font-bold"
              aria-label="Sumar"
            >
              +
            </button>
          </div>

          <p
            id="previous-quantity"
            className="mt-2 text-sm text-[var(--muted)]"
          >
            {product.previousQuantity === null
              ? "Sin cantidad previa. Si dejas el campo vacío y marcas Igual, quedará sin cantidad."
              : `Último cierre: ${product.previousQuantity} ${product.unit}. Si dejas el campo vacío y marcas Igual, se conservará esta cantidad.`}
          </p>

          <div className="mt-5 grid grid-cols-2 gap-3">
            {["Igual", "Hay", "Poco", "No hay", "Pedir"].map((label) => (
              <button
                key={label}
                type="button"
                onClick={() => chooseAction(label)}
                className={`min-h-12 rounded-xl border px-3 font-bold ${
                  action === label
                    ? "border-[var(--brand)] bg-[#e5eee5] text-[var(--brand-dark)]"
                    : "border-[var(--line)] bg-[var(--surface)]"
                }`}
              >
                {label}
              </button>
            ))}
            {product.prepared ? (
              <button
                type="button"
                onClick={() => chooseAction("Hacer")}
                className="min-h-12 rounded-xl border border-[var(--line)] font-bold"
              >
                Hacer
              </button>
            ) : (
              <button
                type="button"
                onClick={() => chooseAction("Por porcionar")}
                className="min-h-12 rounded-xl border border-[var(--line)] font-bold"
              >
                Por porcionar
              </button>
            )}
          </div>
        </div>

        <div className="flex min-w-0 flex-col justify-between gap-4">
          <label className="block text-sm font-semibold">
            Novedad
            <textarea
              value={novelty}
              onChange={(event) =>
                updateDraft({ novelty: event.target.value })
              }
              onBlur={() => void save()}
              rows={4}
              className="mt-2 w-full resize-none rounded-xl border border-[var(--line)] bg-[var(--control)] px-4 py-3"
              placeholder="Dañado, vencido o novedad"
            />
          </label>
          {error && (
            <p role="alert" className="text-sm font-semibold text-[var(--danger)]">
              {error}
            </p>
          )}
          <p className="text-sm text-[var(--muted)]">
            Los cambios se guardan al elegir un estado o al salir del campo de novedad.
          </p>
        </div>
      </section>

      {index === products.length - 1 && (
        <section className="mt-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5">
          <h2 className="font-bold">Resumen y cierre</h2>
          {closed ? (
            <div className="mt-3">
              <pre className="whitespace-pre-wrap rounded-xl bg-[var(--control)] p-4 font-sans text-sm leading-6">
                {reportMessage}
              </pre>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => void copyReport()}
                  className="min-h-12 rounded-xl border border-[var(--line)] font-bold"
                >
                  {copyStatus || "Copiar"}
                </button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(reportMessage)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-12 items-center justify-center rounded-xl bg-[var(--brand)] font-bold text-white"
                >
                  WhatsApp
                </a>
              </div>
            </div>
          ) : (
            <>
              <textarea
                value={summary}
                onChange={(event) => setSummary(event.target.value)}
                rows={2}
                placeholder="Resumen editable"
                className="mt-3 w-full resize-none rounded-xl border border-[var(--line)] px-3 py-2"
                aria-label="Resumen"
              />
              <textarea
                value={nextTurnNote}
                onChange={(event) => setNextTurnNote(event.target.value)}
                rows={2}
                placeholder="Nota para el siguiente turno"
                className="mt-3 w-full resize-none rounded-xl border border-[var(--line)] px-3 py-2"
                aria-label="Nota para el siguiente turno"
              />
              <button
                type="button"
                onClick={() => void closeInventory()}
                className="mt-3 min-h-12 w-full rounded-xl bg-[var(--brand)] font-bold text-white"
              >
                Confirmar cierre
              </button>
            </>
          )}
        </section>
      )}

      <footer className="mt-4 grid grid-cols-[1fr_1fr] gap-3">
        <button
          type="button"
          disabled={index === 0}
          onClick={() => void move(-1)}
          className="min-h-14 rounded-xl border border-[var(--line)] bg-[var(--surface)] font-bold disabled:opacity-40"
        >
          Atrás
        </button>
        <button
          type="button"
          onClick={() => void move(1)}
          disabled={index === products.length - 1}
          className="min-h-14 rounded-xl bg-[var(--brand)] font-bold text-white disabled:opacity-40"
        >
          Siguiente
        </button>
      </footer>
    </main>
  );
}
