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
  measurementType: "units" | "scale";
  scaleMinimum: number | null;
  supplier: string | null;
  orderName: string | null;
  previousQuantity: number | null;
  prepared: boolean;
};

export type SavedInventoryEntry = {
  quantity: number | null;
  levelValue?: number | null;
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
const scaleLabels = ["Poquito", "Casi medio", "Medio", "Más de medio", "Lleno"];
const emptyDraft: InventoryDraft = {
  quantity: "",
  action: "",
  novelty: "",
};

function draftFromEntry(entry?: SavedInventoryEntry): InventoryDraft {
  const actionValue = (entry?.action ?? entry?.entryStatus ?? "").trim();
  const action =
    actionLabels.find(
      (label) =>
        label.toLocaleLowerCase("es") === actionValue.toLocaleLowerCase("es"),
    ) ?? "";
  const hasVisibleQuantity =
    entry?.quantity !== null &&
    entry?.quantity !== undefined &&
    entry.quantitySource !== "carried" &&
    entry.quantitySource !== "legacy_unknown" &&
    entry.quantitySource !== "none";

  return {
    quantity: entry?.quantitySource === "level" && entry.levelValue != null
      ? String(entry.levelValue)
      : hasVisibleQuantity
        ? String(entry.quantity)
        : "",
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
  const [saveFailed, setSaveFailed] = useState(false);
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

  async function save(
    nextAction = action,
    nextQuantity = quantity,
    nextNovelty = novelty,
  ): Promise<boolean> {
    if (!product) return false;
    setSaved(false);
    setSaveFailed(false);
    setError("");

    const parsed = nextQuantity.trim() ? parseQuantity(nextQuantity) : null;
    let failure = "No se pudo guardar.";
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const response = await fetch("/api/inventory/save", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId,
            productId: product.id,
            quantity: product.measurementType === "scale" ? null : parsed,
            levelValue:
              product.measurementType === "scale" && nextQuantity.trim()
                ? Number(nextQuantity)
                : null,
            action: nextAction,
            novelty: nextNovelty,
          }),
        });
        if (!response.ok) {
          const body = await response.json();
          throw new Error(body.error || "No se pudo guardar.");
        }
        setSaved(true);
        return true;
      } catch (caught) {
        failure = caught instanceof Error ? caught.message : "No se pudo guardar.";
        if (attempt < 3) await new Promise((resolve) => window.setTimeout(resolve, 1000));
      }
    }
    setError(failure);
    setSaveFailed(true);
    return false;
  }

  async function move(delta: number) {
    void save();
    const next = Math.max(0, Math.min(products.length - 1, index + delta));
    setIndexState(next);
    localStorage.setItem(indexKey, String(next));
    setSaved(false);
  }

  function chooseAction(nextAction: string) {
    if (nextAction === "Igual") {
      if (product.measurementType === "scale") {
        if (product.previousQuantity === null) return;
        const nextQuantity = String(product.previousQuantity);
        updateDraft({
          quantity: nextQuantity,
          action: "Igual",
        });
        void save("Igual", nextQuantity);
      } else if (product.previousQuantity !== null) {
        const nextQuantity = String(product.previousQuantity);
        updateDraft({
          quantity: nextQuantity,
          action: "Igual",
        });
        void save("Igual", nextQuantity);
      }
      return;
    }
    if (nextAction === "No hay") {
      const nextQuantity = product.measurementType === "scale" ? "" : "0";
      updateDraft({ quantity: nextQuantity, action: nextAction });
      void save(nextAction, nextQuantity);
    } else if (nextAction === "Poco" || nextAction === "Pedir" || nextAction === "Hacer" || nextAction === "Por porcionar") {
      updateDraft({ action: nextAction });
      void save(nextAction);
    } else {
      updateDraft({ action: nextAction });
      void save(nextAction);
    }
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

      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[var(--control)]" aria-label="Progreso del inventario">
        <div
          className="h-full rounded-full bg-[var(--brand)] transition-[width] duration-150"
          style={{ width: `${products.length ? ((index + 1) / products.length) * 100 : 0}%` }}
        />
      </div>

      <section className="mt-5 grid min-w-0 flex-1 gap-7 rounded-[24px] border border-[var(--line)] bg-[var(--surface)] p-5 shadow-[0_2px_12px_rgba(41,41,35,0.05)] md:grid-cols-[minmax(0,1.1fr)_minmax(280px,0.9fr)] md:gap-10 md:p-8">
        <div className="min-w-0">
          <p className="text-sm text-[var(--muted)]">
            {product.measurementType === "scale"
              ? `Mínimo de turno · ${
                  product.scaleMinimum == null
                    ? "sin mínimo"
                    : scaleLabels[product.scaleMinimum]
                }`
                : `Mínimo de turno · ${product.minimum ?? "sin mínimo"} ${
                  product.minimum == null
                    ? ""
                    : product.unit === "unidad" && product.minimum !== 1
                      ? "unidades"
                      : product.unit
                }`}
          </p>
          <h1 className="mt-2 text-4xl font-semibold leading-tight">{product.name}</h1>
          {product.measurementType === "scale" ? (
            <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-5" aria-label="Niveles de capacidad">
              {scaleLabels.map((label, index) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => {
                    updateDraft({ quantity: String(index), action: "" });
                    void save("", String(index));
                  }}
                  className={`min-h-14 rounded-xl border px-2 text-sm font-bold ${
                    quantity === String(index)
                      ? "border-[var(--brand)] bg-[#e5eee5] text-[var(--brand-dark)]"
                      : "border-[var(--line)] bg-[var(--surface)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : (
            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  const next = String(Math.max(0, parseQuantity(quantity) - 0.5));
                  updateDraft({ quantity: next });
                  const parsed = parseQuantity(next);
                  const nextAction =
                    parsed === 0
                      ? "No hay"
                      : product.prepared && product.minimum != null && parsed < product.minimum
                        ? "Hacer"
                        : product.minimum != null && parsed < product.minimum
                          ? "Pedir"
                          : "Hay";
                  updateDraft({ quantity: next, action: nextAction });
                  void save(nextAction, next);
                }}
                className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[var(--line)] text-3xl font-bold"
                aria-label="Restar"
              >
                −
              </button>
              <input
                value={quantity}
                inputMode="decimal"
                placeholder="Cantidad"
                onChange={(event) => {
                  const next = event.target.value;
                  const parsed = parseQuantity(next);
                  const nextAction =
                    next.trim() === ""
                      ? ""
                      : parsed === 0
                        ? "No hay"
                        : product.prepared && product.minimum != null && parsed < product.minimum
                          ? "Hacer"
                          : product.minimum != null && parsed < product.minimum
                            ? "Pedir"
                            : "Hay";
                  updateDraft({ quantity: next, action: nextAction });
                }}
                onBlur={() => void save()}
                className="h-16 min-w-0 flex-1 rounded-2xl border-2 border-[var(--brand)] bg-[var(--control)] px-3 text-center text-3xl font-bold"
                aria-label="Cantidad"
                aria-describedby="previous-quantity"
              />
              <button
                type="button"
                onClick={() => {
                  const next = String(parseQuantity(quantity) + 0.5);
                  const parsed = parseQuantity(next);
                  const nextAction =
                    parsed === 0
                      ? "No hay"
                      : product.prepared && product.minimum != null && parsed < product.minimum
                        ? "Hacer"
                        : product.minimum != null && parsed < product.minimum
                          ? "Pedir"
                          : "Hay";
                  updateDraft({ quantity: next, action: nextAction });
                  void save(nextAction, next);
                }}
                className="flex h-16 w-16 items-center justify-center rounded-2xl border border-[var(--line)] text-3xl font-bold"
                aria-label="Sumar"
              >
                +
              </button>
            </div>
          )}

          <p
            id="previous-quantity"
            className="mt-2 text-sm text-[var(--muted)]"
          >
            {product.previousQuantity === null
              ? "Sin dato anterior"
              : product.measurementType === "scale"
                ? `Último: ${scaleLabels[product.previousQuantity]}`
                : `Último: ${product.previousQuantity} ${product.unit === "unidad" && product.previousQuantity !== 1 ? "unidades" : product.unit}`}
          </p>

          <div className="mt-5 grid grid-cols-2 gap-3">
            {[
              "Igual",
              ...(product.measurementType === "units" ? ["Hay", "Poco"] : []),
              "No hay",
              "Pedir",
              ...(product.measurementType === "units" && product.prepared
                ? ["Hacer"]
                : product.measurementType === "units"
                  ? ["Por porcionar"]
                  : product.prepared
                    ? ["Hacer"]
                    : []),
            ].filter((label) =>
              !(product.name === "Jamón" && label === "Pedir"),
            ).map((label) => (
              <button
                key={label}
                type="button"
                disabled={label === "Igual" && product.previousQuantity === null}
                onClick={() => chooseAction(label)}
                title={
                  label === "Igual" && product.previousQuantity === null
                    ? "No hay dato anterior"
                    : undefined
                }
                className={`min-h-12 rounded-xl border px-3 font-bold disabled:cursor-not-allowed disabled:opacity-40 ${
                  action === label
                    ? "border-[var(--brand)] bg-[#e5eee5] text-[var(--brand-dark)]"
                    : "border-[var(--line)] bg-[var(--surface)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex min-w-0 flex-col justify-between gap-4">
          <details className="rounded-xl border border-[var(--line)] bg-[var(--surface)]">
            <summary className="min-h-12 cursor-pointer px-4 py-3 font-bold">
              Agregar novedad
            </summary>
            <label className="block px-4 pb-4 text-sm font-semibold">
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
          </details>
          {error && (
            <div>
              <p role="alert" className="text-sm font-semibold text-[var(--danger)]">
                {error}
              </p>
              {saveFailed && (
                <button
                  type="button"
                  onClick={() => void save()}
                  className="mt-2 min-h-11 rounded-xl border border-[var(--line)] px-4 font-bold"
                >
                  Reintentar
                </button>
              )}
            </div>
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

      <footer className="sticky bottom-0 z-10 mt-4 grid grid-cols-[1fr_1fr] gap-3 border-t border-[var(--line)] bg-[var(--surface)] py-3">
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
