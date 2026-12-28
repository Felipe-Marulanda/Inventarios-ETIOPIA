"use client";

import { jsPDF } from "jspdf";

type Props = {
  title: string;
  lines: string[];
};

export function HistoryDownload({ title, lines }: Props) {
  function download() {
    const document = new jsPDF();
    document.setFont("helvetica", "bold");
    document.setFontSize(16);
    document.text(title, 14, 18);

    document.setFont("helvetica", "normal");
    document.setFontSize(10);
    const wrapped = document.splitTextToSize(lines.join("\n"), 180);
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
    <button
      type="button"
      onClick={download}
      className="min-h-11 rounded-xl border border-[var(--line)] bg-white px-4 text-sm font-bold"
    >
      Descargar PDF
    </button>
  );
}
