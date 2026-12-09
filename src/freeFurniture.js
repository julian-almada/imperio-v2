export const FREE_AXES = ["horizontal", "lateral", "frontal"];

export function freePanel(raw, index = 0) {
  const measure = (value, fallback) => Number.isFinite(Number(value)) && Number(value) > 0 ? Math.floor(Number(value)) : fallback;
  const position = value => Number.isFinite(Number(value)) ? Math.round(Number(value)) : 0;
  return { id: String(raw.id || index), name: String(raw.name || "Placa"),
    axis: FREE_AXES.includes(raw.axis) ? raw.axis : "horizontal", length: measure(raw.length, 600), width: measure(raw.width, 400),
    thickness: measure(raw.thickness, 18), color: String(raw.color || "Blanco - Aglomerado 18mm"),
    x: position(raw.x), y: position(raw.y), z: position(raw.z) };
}

export function freePanelBox(panel) {
  const { x, y, z, length, width, thickness } = panel;
  const [w, h, d] = panel.axis === "lateral" ? [thickness, length, width] :
    panel.axis === "frontal" ? [length, width, thickness] : [length, thickness, width];
  return { x, y, z, w, h, d, moduleId: panel.id };
}

export function alignFreePanel(panel, others, axis, target, tolerance = 18) {
  const size = { x: "w", y: "h", z: "d" };
  const box = freePanelBox(panel);
  const constrained = Object.keys(size).filter(key => key !== axis);
  let best = Math.round(target);
  let distance = tolerance + .001;
  for (const other of others) {
    if (other.id === panel.id) continue;
    const neighbor = freePanelBox(other);
    if (!constrained.every(key => box[key] <= neighbor[key] + neighbor[size[key]] + tolerance &&
      neighbor[key] <= box[key] + box[size[key]] + tolerance)) continue;
    for (const edge of [neighbor[axis], neighbor[axis] + neighbor[size[axis]]]) {
      for (const candidate of [edge, edge - box[size[axis]]]) {
        if (Math.abs(candidate - target) >= distance) continue;
        best = candidate;
        distance = Math.abs(candidate - target);
      }
    }
  }
  return best;
}
