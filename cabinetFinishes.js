export function cabinetSideExposed(module, modules, side, layout = {}) {
  const wall = module.wallId || "principal";
  const edge = Number(module.x) + (side === "right" ? Number(module.width) : 0);
  const left = layout.sideWallPosition === "izquierda";
  if ((wall === "lateral" && Math.abs(edge - (left ? Number(layout.plannerSideWidth) : 0)) <= 2) ||
      (wall === "principal" && ["l", "paredes"].includes(layout.mode) && Math.abs(edge - (left ? 0 : Number(layout.plannerWidth))) <= 2)) return false;
  const top = Number(module.y), bottom = top + Number(module.height);
  const spans = modules.filter(other => other !== module && (other.wallId || "principal") === wall &&
    Number(other.depth) >= Number(module.depth) - 2 &&
    Math.abs(edge - (side === "right" ? Number(other.x) : Number(other.x) + Number(other.width))) <= 2)
    .map(other => [Number(other.y), Number(other.y) + Number(other.height)]).sort((a, b) => a[0] - b[0]);
  let covered = top;
  for (const [start, end] of spans) {
    if (start > covered + 2) break;
    covered = Math.max(covered, end);
  }
  return covered < bottom - 2;
}
