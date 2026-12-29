import { describe, expect, it } from "vitest";
import {
  buildInventoryReport,
  type InventoryReportEntry,
  type InventoryReportSession,
} from "./inventory-report";

const session: InventoryReportSession = {
  area: "cocina",
  turnDate: "2026-12-28",
  closedAt: "2026-12-28T20:30:00.000Z",
  ownerName: "Ana",
  summary: null,
  notes: null,
};

function entry(
  id: string,
  options: Partial<InventoryReportEntry> = {},
): InventoryReportEntry {
  return {
    id,
    quantity: null,
    quantitySource: "none",
    action: "Igual",
    entryStatus: "Igual",
    novelty: null,
    productSnapshot: {
      name: id,
      minimum: null,
    },
    ...options,
  };
}

describe("buildInventoryReport classification", () => {
  it("shows capacity levels and applies scale minimum rules", () => {
    const report = buildInventoryReport(session, [
      entry("Miel", {
        quantitySource: "level",
        levelValue: 2,
        productSnapshot: {
          name: "Miel",
          category: "Paquetes",
          measurementType: "scale",
          scaleMinimum: 3,
        },
      }),
      entry("Guiso/ahogado", {
        quantitySource: "level",
        levelValue: 1,
        productSnapshot: {
          name: "Guiso/ahogado",
          category: "Preparados",
          measurementType: "scale",
          scaleMinimum: 2,
        },
      }),
      entry("Jamón", {
        quantitySource: "level",
        levelValue: 0,
        productSnapshot: {
          name: "Jamón",
          category: "Paquetes",
          measurementType: "scale",
          scaleMinimum: null,
        },
      }),
    ]);

    expect(report.message).toContain("• Miel: Medio");
    expect(report.message).toContain("• Guiso/ahogado: Casi medio");
    expect(report.message).toContain("• Jamón: Poquito");
    expect(report.message).not.toContain("*Pedidos*\n• Jamón");
  });
  it("keeps porcionar out of orders even when its count is zero", () => {
    const report = buildInventoryReport(session, [
      entry("Chorizo", {
        quantity: 0,
        quantitySource: "entered",
        action: "Por porcionar",
      }),
    ]);

    expect(report.message).toContain("*Porcionar*\n• Chorizo");
    expect(report.message).not.toContain("*🛒 PEDIDOS*");
  });

  it("routes preparados to Hacer or Reponer and never Pedidos", () => {
    const report = buildInventoryReport(session, [
      entry("Guiso", {
        action: "No hay",
        productSnapshot: { name: "Guiso", category: "Preparados", minimum: 5 },
      }),
      entry("Salsa", {
        action: "Poco",
        quantity: 0,
        quantitySource: "entered",
        productSnapshot: { name: "Salsa", category: "Preparados", minimum: 5 },
      }),
      entry("Arroz", {
        action: "Igual",
        quantity: 0,
        quantitySource: "entered",
        productSnapshot: { name: "Arroz", category: "Preparados", minimum: 5 },
      }),
    ]);

    expect(report.message).toContain("*Hacer*\n• Guiso");
    expect(report.message).toContain("*Reponer*\n• Salsa");
    expect(report.message).toContain("• Arroz: 0");
    expect(report.message).not.toContain("*🛒 PEDIDOS*");
  });

  it("routes explicit order actions and Poco to only one destination", () => {
    const report = buildInventoryReport(session, [
      entry("Leche", { action: "Pedir" }),
      entry("Tomate", { action: "No hay" }),
      entry("Cebolla", {
        action: "Poco",
        quantity: 0,
        quantitySource: "entered",
      }),
    ]);

    expect(report.message).toContain("• Leche");
    expect(report.message).toContain("• Tomate");
    expect(report.message).toContain("*Reponer*\n• Cebolla");
    expect(report.message).toContain("*Reponer*\n• Cebolla");
  });

  it("uses only known written, carried, or nonzero legacy counts for thresholds", () => {
    const report = buildInventoryReport(session, [
      entry("Escrito", {
        quantity: 0,
        quantitySource: "entered",
      }),
      entry("Heredado", {
        quantity: 2,
        quantitySource: "carried",
        productSnapshot: { name: "Heredado", minimum: 3 },
      }),
      entry("Histórico", {
        quantity: 2,
        quantitySource: "legacy",
        productSnapshot: { name: "Histórico", minimum: 3 },
      }),
      entry("Cero antiguo", {
        quantity: 0,
        quantitySource: "legacy_unknown",
      }),
      entry("Sin cantidad", { action: "Hay" }),
    ]);

    expect(report.message).toContain("• Escrito");
    expect(report.message).toContain("• Heredado");
    expect(report.message).toContain("• Histórico");
    expect(report.message).not.toContain("• Cero antiguo");
    expect(report.message).not.toContain("• Sin cantidad");
  });

  it("excludes only the exact Jamón product from orders", () => {
    const report = buildInventoryReport(session, [
      entry("Jamón", { action: "No hay" }),
      entry("Jamón serrano", { action: "Pedir" }),
      entry("JAMON", { action: "Pedir" }),
    ]);

    expect(report.message).not.toContain("• Jamón\n");
    expect(report.message).toContain("• Jamón serrano");
    expect(report.message).not.toContain("• JAMON");
  });
});

describe("buildInventoryReport formatting", () => {
  it("formats the WhatsApp message as the approved kitchen handoff", () => {
    const report = buildInventoryReport(
      { ...session, summary: "Revisar nevera", notes: "Dejar salsa lista" },
      [
        entry("Chorizos", {
          action: "Pedir",
          productSnapshot: {
            name: "Chorizos",
            category: "Porcionado",
            categorySortOrder: 1,
          },
        }),
        entry("Tomate rojo", {
          action: "Pedir",
          novelty: "Maduro",
          productSnapshot: {
            name: "Tomate rojo",
            category: "Fruver",
            categorySortOrder: 3,
          },
        }),
        entry("Guiso/ahogado", {
          action: "No hay",
          productSnapshot: {
            name: "Guiso/ahogado",
            category: "Preparados",
            categorySortOrder: 2,
          },
        }),
        entry("Papa amarilla", {
          action: "Poco",
          productSnapshot: {
            name: "Papa amarilla",
            category: "Fruver",
            categorySortOrder: 3,
          },
        }),
        entry("Churrasco", {
          action: "Por porcionar",
          productSnapshot: {
            name: "Churrasco",
            category: "Porcionado",
            categorySortOrder: 1,
          },
        }),
      ],
    );

    expect(report.message).toBe(
      [
        "*INVENTARIO COCINA – 28/12/2026*",
        "_Ana · 15:30_",
        "",
        "*INVENTARIO*",
        "",
        "*Preparados*",
        "• Guiso/ahogado: 0",
        "",
        "*🛒 PEDIDOS*",
        "",
        "*Porcionado*",
        "• Chorizos",
        "",
        "*Fruver*",
        "• Tomate rojo",
        "",
        "*📋 SIGUIENTE TURNO*",
        "",
        "*Hacer*",
        "• Guiso/ahogado",
        "",
        "*Reponer*",
        "• Papa amarilla",
        "",
        "*Porcionar*",
        "• Churrasco",
        "",
        "*⚠️ NOVEDADES*",
        "• Tomate rojo: Maduro",
        "",
        "*Resumen:* Revisar nevera",
        "*Nota:* Dejar salsa lista",
      ].join("\n"),
    );
  });

  it("groups orders by category order, uses Otros, and prefers the order name", () => {
    const report = buildInventoryReport(session, [
      entry("Leche", {
        action: "Pedir",
        productSnapshot: {
          name: "Leche entera",
          orderName: "Leche",
          category: "Paquetes",
          categorySortOrder: 4,
        },
      }),
      entry("Huevos", {
        action: "No hay",
        productSnapshot: {
          name: "Huevos",
          category: "Porcionado",
          categorySortOrder: 1,
        },
      }),
      entry("Arveja", { action: "Pedir" }),
    ]);

    expect(report.message).toContain("*Porcionado*\n• Huevos");
    expect(report.message).toContain("*Paquetes*\n• Leche");
    expect(report.message).toContain("*Otros*\n• Arveja");
    expect(report.message).not.toContain("• Leche entera");
    expect(report.message.indexOf("*Porcionado*")).toBeLessThan(
      report.message.indexOf("*Paquetes*"),
    );
    expect(report.plainText).not.toContain("*");
  });

  it("omits empty sections and includes each novelty with its product", () => {
    const report = buildInventoryReport(session, [
      entry("Tomate", {
        novelty: "   Maduro   ",
        action: "Igual",
      }),
      entry("Cebolla", {
        novelty: "Caja abierta",
        action: "Igual",
      }),
    ]);

    expect(report.message).toContain(
      "*⚠️ NOVEDADES*\n• Cebolla: Caja abierta\n• Tomate: Maduro",
    );
    expect(report.message).not.toContain("*🛒 PEDIDOS*");
    expect(report.message).not.toContain("*📋 SIGUIENTE TURNO*");
    expect(report.message).not.toContain("Novedades: Ninguna");
  });

  it("includes optional summary and note only when present", () => {
    const report = buildInventoryReport(
      { ...session, summary: "Revisar nevera", notes: "Dejar lista la salsa" },
      [],
    );

    expect(report.message).toContain("*Resumen:* Revisar nevera");
    expect(report.message).toContain(
      "*Nota:* Dejar lista la salsa",
    );
    expect(report.message).not.toContain("Sin pendientes");
  });

  it("shows only the header and Sin pendientes for an empty close", () => {
    const report = buildInventoryReport(session, []);

    expect(report.message).toContain("*INVENTARIO COCINA – 28/12/2026*");
    expect(report.message).toContain("Sin pendientes");
    expect(report.message).not.toContain("*🛒 PEDIDOS*");
    expect(report.message).not.toContain("*📋 SIGUIENTE TURNO*");
    expect(report.message).not.toContain("*⚠️ NOVEDADES*");
  });

  it("includes date, owner, closing hour, and report text without WhatsApp markers", () => {
    const report = buildInventoryReport(session, [
      entry("Ajo", { action: "Pedir" }),
    ]);

    expect(report.message).toContain("*INVENTARIO COCINA – 28/12/2026*");
    expect(report.message).toContain("_Ana · 15:30_");
    expect(report.plainText).not.toContain("*");
    expect(report.plainText).not.toContain("_");
  });
});
