import { describe, expect, it } from "vitest";
import { fold, textParts } from "./glossaryText";

describe("fold", () => {
  it("quita mayúsculas y tildes", () => {
    expect(fold("Hándicap Asiático")).toBe("handicap asiatico");
  });
});

describe("textParts", () => {
  it("sin búsqueda, separa solo los superíndices", () => {
    expect(textParts("0,40<sup>8</sup> ≈ 1", "")).toEqual([
      { text: "0,40", sup: false, hit: false },
      { text: "8", sup: true, hit: false },
      { text: " ≈ 1", sup: false, hit: false },
    ]);
  });

  it("marca lo buscado sin mayúsculas ni tildes y conserva el texto original", () => {
    expect(textParts("Hándicap asiático", "HANDICAP")).toEqual([
      { text: "Hándicap", sup: false, hit: true },
      { text: " asiático", sup: false, hit: false },
    ]);
  });

  it("marca todas las veces que sale, también en un superíndice", () => {
    const parts = textParts("racha y otra racha 2<sup>racha</sup>", "racha");
    expect(parts.filter((p) => p.hit).map((p) => [p.text, p.sup])).toEqual([
      ["racha", false],
      ["racha", false],
      ["racha", true],
    ]);
    expect(parts.map((p) => p.text).join("")).toBe("racha y otra racha 2racha");
  });
});
