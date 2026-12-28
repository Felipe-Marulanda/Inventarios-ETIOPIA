import { describe, expect, it } from "vitest";
import {
  inventoryCategoryKey,
  resolveInventoryQuantity,
  resolveSnapshotCategory,
} from "./inventory-data";

describe("resolveInventoryQuantity", () => {
  it("preserves an explicitly entered zero", () => {
    expect(resolveInventoryQuantity(0, "Igual", 4)).toEqual({
      quantity: 0,
      quantitySource: "entered",
    });
  });

  it("carries the latest count when Igual is left blank", () => {
    expect(resolveInventoryQuantity(null, "Igual", 0)).toEqual({
      quantity: 0,
      quantitySource: "carried",
    });
  });

  describe("resolveSnapshotCategory", () => {
    it("uses the current category for an old snapshot without category data", () => {
      const categoryOrder = new Map([
        [inventoryCategoryKey("cocina", "Fruver"), 3],
      ]);

      expect(
        resolveSnapshotCategory(
          "cocina",
          { name: "Tomate rojo" },
          { name: "Fruver", sortOrder: 3 },
          categoryOrder,
        ),
      ).toEqual({ category: "Fruver", categorySortOrder: 3 });
    });

    it("keeps a captured category when the product has moved", () => {
      expect(
        resolveSnapshotCategory(
          "cocina",
          {
            category: "Porcionado",
            categorySortOrder: 1,
            categoryCaptured: true,
          },
          { name: "Fruver", sortOrder: 3 },
          new Map([[inventoryCategoryKey("cocina", "Fruver"), 3]]),
        ),
      ).toEqual({ category: "Porcionado", categorySortOrder: 1 });
    });

    it("keeps an explicitly uncategorized product in Otros", () => {
      expect(
        resolveSnapshotCategory(
          "cocina",
          { category: null, categoryCaptured: true },
          { name: "Fruver", sortOrder: 3 },
          new Map([[inventoryCategoryKey("cocina", "Fruver"), 3]]),
        ),
      ).toEqual({ category: null, categorySortOrder: null });
    });
  });

  it("does not carry a count for another blank status", () => {
    expect(resolveInventoryQuantity(null, "Poco", 4)).toEqual({
      quantity: null,
      quantitySource: "none",
    });
  });
});
