import { describe, expect, it } from "vitest";
import { parseQuantity, quantityAction } from "./inventory";

describe("parseQuantity", () => {
  it("acepta decimales, fracciones y fracciones con entero", () => {
    expect(parseQuantity("2.5")).toBe(2.5);
    expect(parseQuantity("¼")).toBe(0.25);
    expect(parseQuantity("2 ½")).toBe(2.5);
    expect(parseQuantity("3/4")).toBe(0.75);
  });

  it("rechaza entradas no numéricas como cero", () => {
    expect(parseQuantity("texto")).toBe(0);
  });
});

describe("quantityAction", () => {
  it("pide en cero o por debajo del mínimo", () => {
    expect(quantityAction(0, null)).toBe("Pedir");
    expect(quantityAction(1, 3)).toBe("Pedir");
  });

  it("no pide si no hay mínimo y queda una unidad", () => {
    expect(quantityAction(1, null)).toBe("Igual");
  });
});
