import { calculateMaterialsFromForm } from "./materialEngine.js";
import { calculateBoardOptimization } from "./optimizationEngine.js";

const key = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const unitKey = value => {
  const unit = key(value);
  return ["u", "unidad", "unidades", "ud"].includes(unit) ? "u" : unit;
};

export function suggestManufacturingStock(form, items) {
  const materials = calculateMaterialsFromForm(form);
  const optimization = calculateBoardOptimization(materials, form.productionSettings?.orientation);
  const requirements = [
    ...optimization.pieces.groups.map(group => ({ name: group.color, unit: "u", quantity: group.boards.length })),
    ...optimization.backs.groups.map(group => ({ name: `Fondo ${group.color}`, unit: "u", quantity: group.boards.length })),
    ...materials.hardware.map(row => ({
      name: [row.item, row.length].filter(value => value && value !== "-").join(" "), unit: row.unit || "u", quantity: Number(row.quantity)
    })),
    ...materials.edgeBanding.map(row => ({ name: `Filo ${row.color || ""}`.trim(), unit: "mm", quantity: Number(row.quantity) }))
  ].filter(row => Number.isFinite(row.quantity) && row.quantity > 0);
  const quantities = {};
  const unmatched = [];
  for (const row of requirements) {
    const candidates = items.filter(item => key(item.name) === key(row.name) &&
      (unitKey(item.unit) === row.unit || (row.unit === "mm" && unitKey(item.unit) === "m")));
    if (candidates.length !== 1) { unmatched.push(row); continue; }
    const item = candidates[0];
    const amount = row.unit === "mm" && unitKey(item.unit) === "m" ? row.quantity / 1000 : row.quantity;
    quantities[item.id] = Number(((quantities[item.id] || 0) + amount).toFixed(3));
  }
  return { quantities, unmatched, oversized: [...optimization.pieces.oversized, ...optimization.backs.oversized] };
}
