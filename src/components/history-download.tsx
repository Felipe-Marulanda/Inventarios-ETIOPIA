"use client";

import { useState } from "react";
import { jsPDF } from "jspdf";
import { copyTextToClipboard } from "@/lib/copy-text-to-clipboard";

type Props = {
  title: string;
  message: string;
  plainText: string;
};

export function HistoryDownload({ title, message, plainText }: Props) {
  const [copyStatus, setCopyStatus] = useState("Copiar");
  const [error, setError] = useState("");

  function download() {
    const document = new jsPDF();
    document.setFont("helvetica", "bold");
    document.setFontSize(16);
    document.text(title, 14, 18);

    document.setFont("helvetica", "normal");
    document.setFontSize(10);
    const wrapped = document.splitTextToSize(plainText, 180);
    document.text(wrapped, 14, 28);
    document.save(
      `${title
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zA-Z0-9]+/g, "-")
        .toLowerCase()}.pdf`,
    );
  }

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={async () => {
            try {
              await copyTextToClipboard(message);
              setCopyStatus("Copiado");
              setError("");
            } catch {
              setCopyStatus("Copiar");
              setError("No se pudo copiar el mensaje.");
            }
          }}
          className="min-h-11 rounded-xl border border-[var(--line)] bg-white px-4 text-sm font-bold"
        >
          {copyStatus}
        </button>
        <a
          href={`https://wa.me/?text=${encodeURIComponent(message)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-11 items-center rounded-xl bg-[var(--brand)] px-4 text-sm font-bold text-white"
        >
          WhatsApp
        </a>
        <button
          type="button"
          onClick={download}
          className="min-h-11 rounded-xl border border-[var(--line)] bg-white px-4 text-sm font-bold"
        >
          Descargar PDF
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-[var(--danger)]">
          {error}
        </p>
      )}
    </div>
  );
}
