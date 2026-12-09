export function calculateInventoryNeeds(project, pieces, hardware) {
  const needs = new Map();

  pieces.forEach(piece => {
    if (!piece.color || piece.role === "back") return;
    const current = needs.get(piece.color) || { item: piece.color, required: 0, unit: "placa" };
    current.required += (piece.length * piece.width * piece.quantity) / (2700 * 1800);
    needs.set(piece.color, current);
  });

  hardware.forEach(item => {
    needs.set(item.item, { item: item.item, required: item.quantity, unit: "unidad" });
  });

  return [...needs.values()].map(need => {
    const stock = project.inventory.find(row => row.item.toLowerCase() === need.item.toLowerCase());
    const available = stock ? Number(stock.stock) : 0;
    const minimum = stock ? Number(stock.min) : 0;
    const missing = Math.max(0, Math.ceil(need.required - available));

    return {
      ...need,
      required: round(need.required),
      available,
      minimum,
      missing,
      status: missing > 0 ? "comprar" : available <= minimum ? "stock bajo" : "ok"
    };
  });
}

function round(value) {
  return Math.round(value * 100) / 100;
}
