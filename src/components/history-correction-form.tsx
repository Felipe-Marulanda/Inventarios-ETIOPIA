"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const actions = [
  "Igual",
  "Hay",
  "Poco",
  "No hay",
  "Pedir",
  "Hacer",
  "Por porcionar",
] as const;

type Entry = {
  id: string;
  updatedAt: string;
  name: string;
  quantity: number | null;
  quantitySource: string;
  action: string | null;
  entryStatus: string | null;
  novelty: string | null;
};

type Draft = {
  quantity: string;
  quantityDirty: boolean;
  action: (typeof actions)[number];
  novelty: string;
};

type Props = {
  sessionId: string;
  expectedWhatsappMessage: string | null;
  summary: string | null;
  notes: string | null;
  entries: Entry[];
};

const inputClass =
  "min-h-11 w-full rounded-lg border border-[var(--line)] bg-[var(--control)] px-3";

function makeDraft(entry: Entry): Draft {
  const actionValue = entry.action ?? entry.entryStatus ?? "Igual";
  const action =
    actions.find(
      (label) =>
        label.toLocaleLowerCase("es") === actionValue.toLocaleLowerCase("es"),
    ) ?? "Igual";
  const quantity =
    entry.quantitySource === "legacy_unknown" ||
    entry.quantitySource === "none"
      ? ""
      : entry.quantity?.toString() ?? "";

  return {
    quantity,
    quantityDirty: false,
    action,
    novelty: entry.novelty ?? "",
  };
}

export function HistoryCorrectionForm({
  sessionId,
  expectedWhatsappMessage,
  summary: initialSummary,
  notes: initialNotes,
  entries,
}: Props) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() =>
    Object.fromEntries(entries.map((entry) => [entry.id, makeDraft(entry)])),
  );
  const [summary, setSummary] = useState(initialSummary ?? "");
  const [notes, setNotes] = useState(initialNotes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  function updateDraft(id: string, patch: Partial<Draft>) {
    setDrafts((current) => ({
      ...current,
      [id]: { ...current[id], ...patch },
    }));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSaved("");
    try {
      const response = await fetch("/api/inventory/correct", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          expectedWhatsappMessage,
          summary: summary.trim() || null,
          notes: notes.trim() || null,
          entries: entries.map((entry) => {
            const draft = drafts[entry.id] ?? makeDraft(entry);
            const quantityText = draft.quantity.trim();
            const quantity = draft.quantityDirty
              ? quantityText
                ? Number(quantityText.replace(",", "."))
                : null
              : entry.quantity;
            const quantitySource = draft.quantityDirty
              ? quantity === null
                ? "none"
                : "entered"
              : entry.quantitySource;

            return {
              id: entry.id,
              expectedUpdatedAt: entry.updatedAt,
              quantity,
              quantitySource,
              action: draft.action,
              novelty: draft.novelty.trim() || null,
            };
          }),
        }),
      });
      const body = await response.json();
      if (!response.ok) {
        throw new Error(body.error || "No se pudo guardar la corrección.");
      }
      setSaved("Cierre corregido y mensaje actualizado.");
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "No se pudo guardar la corrección.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-4 grid gap-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-semibold">
          Resumen
          <textarea
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            maxLength={2000}
            rows={2}
            className={`mt-2 ${inputClass}`}
          />
        </label>
        <label className="text-sm font-semibold">
          Nota siguiente turno
          <textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={2000}
            rows={2}
            className={`mt-2 ${inputClass}`}
          />
        </label>
      </div>

      <div className="grid gap-3">
        {entries.map((entry) => {
          const draft = drafts[entry.id] ?? makeDraft(entry);
          return (
            <fieldset
              key={entry.id}
              className="grid gap-3 rounded-xl border border-[var(--line)] p-3 sm:grid-cols-[minmax(0,1fr)_140px_160px]"
            >
              <legend className="sr-only">{entry.name}</legend>
              <div className="min-w-0">
                <p className="truncate font-semibold">{entry.name}</p>
                <label className="mt-2 block text-xs font-semibold text-[var(--muted)]">
                  Novedad
                  <input
                    value={draft.novelty}
                    onChange={(event) =>
                      updateDraft(entry.id, { novelty: event.target.value })
                    }
                    maxLength={500}
                    className={`mt-1 ${inputClass}`}
                  />
                </label>
              </div>
              <label className="text-xs font-semibold text-[var(--muted)]">
                Cantidad
                <input
                  value={draft.quantity}
                  inputMode="decimal"
                  onChange={(event) =>
                    updateDraft(entry.id, {
                      quantity: event.target.value,
                      quantityDirty: true,
                    })
                  }
                  className={`mt-1 ${inputClass}`}
                  aria-label={`Cantidad de ${entry.name}`}
                />
              </label>
              <label className="text-xs font-semibold text-[var(--muted)]">
                Estado
                <select
                  value={draft.action}
                  onChange={(event) =>
                    updateDraft(entry.id, {
                      action: event.target.value as (typeof actions)[number],
                    })
                  }
                  className={`mt-1 ${inputClass}`}
                  aria-label={`Estado de ${entry.name}`}
                >
                  {actions.map((action) => (
                    <option key={action} value={action}>
                      {action}
                    </option>
                  ))}
                </select>
              </label>
            </fieldset>
          );
        })}
      </div>

      {(error || saved) && (
        <p
          role={error ? "alert" : "status"}
          className={`text-sm font-semibold ${
            error ? "text-[var(--danger)]" : "text-[var(--brand-dark)]"
          }`}
        >
          {error || saved}
        </p>
      )}
      <button
        type="submit"
        disabled={saving}
        className="min-h-12 rounded-xl bg-[var(--brand)] px-4 font-bold text-white disabled:opacity-60"
      >
        {saving ? "Guardando…" : "Guardar correcciones"}
      </button>
    </form>
  );
}
