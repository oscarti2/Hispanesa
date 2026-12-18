import { describe, it, expect } from "vitest";

function normalizeDealership(name: string): string {
  if (!name || typeof name !== "string") return name;
  const clean = name.trim().replace(/\s+/g, " ");
  if (!clean) return "";

  return clean
    .split(" ")
    .map(word => {
      const lower = word.toLowerCase();
      if (lower === "ald") return "ALD";
      if (lower === "sl" || lower === "s.l." || lower === "s.l") return "S.L.";
      if (lower === "sa" || lower === "s.a." || lower === "s.a") return "S.A.";
      if (
        lower === "de" ||
        lower === "del" ||
        lower === "la" ||
        lower === "las" ||
        lower === "los" ||
        lower === "en" ||
        lower === "y"
      ) {
        return lower;
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(" ");
}

describe("Dealership and Stock Backfill Normalization Logic", () => {
  it("correctly normalizes dealership strings with proper title casing and special tokens", () => {
    expect(normalizeDealership("delotser barcelona")).toBe("Delotser Barcelona");
    expect(normalizeDealership("lexus leon")).toBe("Lexus Leon");
    expect(normalizeDealership("ARGAUTO 2ND")).toBe("Argauto 2nd");
    expect(normalizeDealership("ald automotive s.a.")).toBe("ALD Automotive S.A.");
    expect(normalizeDealership("taller de las rozas")).toBe("Taller de las Rozas");
  });

  it("handles empty or falsy values gracefully without throwing", () => {
    expect(normalizeDealership("")).toBe("");
    expect(normalizeDealership("   ")).toBe("");
    // @ts-ignore
    expect(normalizeDealership(null)).toBe(null);
    // @ts-ignore
    expect(normalizeDealership(undefined)).toBe(undefined);
  });

  it("evaluates stock vehicle update rules consistently", () => {
    const stockVehicle = {
      car_type: "ALD",
      status: "tasado",
      bought: false,
      estado_venta: "pendiente",
      portal_status: "pendiente"
    };

    const isStockVehicle =
      stockVehicle.car_type === "ALD" ||
      stockVehicle.car_type === "COMPRA" ||
      stockVehicle.bought === true ||
      stockVehicle.status === "comprado";

    expect(isStockVehicle).toBe(true);

    const updates: Record<string, any> = {};
    if (isStockVehicle) {
      if (stockVehicle.status !== "comprado") updates.status = "comprado";
      if (stockVehicle.bought !== true) updates.bought = true;
      if (
        !stockVehicle.estado_venta ||
        stockVehicle.estado_venta.toLowerCase() === "pendiente" ||
        stockVehicle.estado_venta === "Tasado" ||
        stockVehicle.estado_venta === "tasado" ||
        stockVehicle.estado_venta === "Visible" ||
        stockVehicle.estado_venta === "visible"
      ) {
        updates.estado_venta = "En venta";
      }
      if (!stockVehicle.portal_status || stockVehicle.portal_status.toLowerCase() === "pendiente") {
        updates.portal_status = "Visible";
      }
    }

    expect(updates.status).toBe("comprado");
    expect(updates.bought).toBe(true);
    expect(updates.estado_venta).toBe("En venta");
    expect(updates.portal_status).toBe("Visible");
  });
});
