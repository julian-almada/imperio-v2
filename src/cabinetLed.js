export const LED_GROOVE = { width: 12, depth: 8 };

export function ledRuns(modules) {
  const sorted = modules.filter(m => m.type === "alacena" && m.ledUnder && m.wallId !== "island" && m.depth >= 126)
    .sort((a, b) => Number(a.x) - Number(b.x));
  const runs = [];
  for (const module of sorted) {
    const wall = module.wallId || "principal";
    const x = Number(module.x) || 0;
    const bottom = (Number(module.y) || 0) + Number(module.height);
    const join = runs.find(run => run.wall === wall && run.bottom === bottom && run.end === x);
    const run = join || { wall, bottom, x, end: x, modules: [] };
    run.end += Number(module.width);
    run.modules.push(module);
    if (!join) runs.push(run);
  }
  return runs;
}

export function ledPosition(mode, depth, placardDoors, internal = false) {
  const frontOffset = placardDoors === "batientes" ? 100 : placardDoors === "corredizas" && !internal ? 180 : 80;
  const center = mode === "front" ? depth - frontOffset : mode === "rear" ? 120 : -1;
  return center >= 6 && center <= depth - 6 ? center : null;
}

export function ledInteriorGrooves(piece, mode, placardDoors) {
  if (!/^lateral/i.test(piece.item) || /cajon/i.test(piece.item)) return [];
  const internal = /interno|divisor|ordenador/i.test(piece.item);
  const center = ledPosition(mode, Number(piece.width), placardDoors, internal);
  if (center === null) return [];
  return [{ ...LED_GROOVE, center, face: internal ? "ambas caras" : "cara interior" }];
}
