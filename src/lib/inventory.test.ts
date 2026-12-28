import { describe, expect, it } from "vitest";
import {
  orderInventoryProductsByCategory,
  parseInventoryIndex,
  parseQuantity,
  quantityAction,
} from "./inventory";

describe("orderInventoryProductsByCategory", () => {
  it("orders groups before products and leaves uncategorized items last", () => {
    const categories = [
      { id: "prepared", sort_order: 2 },
      { id: "portioning", sort_order: 1 },
      { id: "fruver", sort_order: 3 },
      { id: "packages", sort_order: 4 },
      { id: "cleaning", sort_order: 5 },
    ];
    const products = [
      {
        id: "cleaning-1",
        category_id: "cleaning",
        name: "Guantes",
        sort_order: 1,
      },
      {
        id: "packages-1",
        category_id: "packages",
        name: "Panko",
        sort_order: 1,
      },
      {
        id: "fruver-1",
        category_id: "fruver",
        name: "Tomate",
        sort_order: 1,
      },
      {
        id: "prepared-2",
        category_id: "prepared",
        name: "Ensalada",
        sort_order: 2,
      },
      {
        id: "portioning-2",
        category_id: "portioning",
        name: "Chorizo",
        sort_order: 2,
      },
      {
        id: "unassigned",
        category_id: null,
        name: "Sin categoría",
        sort_order: 1,
      },
      {
        id: "prepared-1",
        category_id: "prepared",
        name: "Guiso",
        sort_order: 1,
      },
      {
        id: "portioning-1",
        category_id: "portioning",
        name: "Baby",
        sort_order: 1,
      },
    ];

    expect(
      orderInventoryProductsByCategory(products, categories).map(
        (product) => product.id,
      ),
    ).toEqual([
      "portioning-1",
      "portioning-2",
      "prepared-1",
      "prepared-2",
      "fruver-1",
      "packages-1",
      "cleaning-1",
      "unassigned",
    ]);
  });
});

describe("parseInventoryIndex", () => {
  it("restores only an in-range integer index", () => {
    expect(parseInventoryIndex("2", 3)).toBe(2);
    expect(parseInventoryIndex(null, 3)).toBe(0);
    expect(parseInventoryIndex("invalid", 3)).toBe(0);
    expect(parseInventoryIndex("-1", 3)).toBe(0);
    expect(parseInventoryIndex("3", 3)).toBe(0);
  });
});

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
