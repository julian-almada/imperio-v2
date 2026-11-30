export const BASE_LEG_HEIGHT = 100;

export function baseLegPositions(width, depth) {
  const xs = width >= 900 ? [45, width / 2, width - 45] : [45, width - 45];
  return xs.flatMap(x => [45, depth - 45].map(z => ({ x, z })));
}

export function kitchenPlinths(modules) {
  const bases = modules.filter(module => module.type === "bajoMesada" && module.wallId !== "island");
  const runs = [];
  for (const module of [...bases].sort((a, b) => a.x - b.x)) {
    const wallId = module.wallId || "principal";
    const bottom = Number(module.y) + Number(module.height);
    const depth = Number(module.depth);
    const run = runs.find(item => item.wallId === wallId && Math.abs(item.end - module.x) <= 2 && item.depth === depth && Math.abs(item.bottom - bottom) <= 2);
    if (run) run.end = Number(module.x) + Number(module.width);
    else runs.push({ wallId, x: Number(module.x), end: Number(module.x) + Number(module.width), bottom, depth, color: module.exteriorColor || module.frontColor });
  }
  return runs.flatMap(run => {
    const pieces = [];
    for (let start = run.x; start < run.end; start += 2500) pieces.push({ ...run, x: start, length: Math.min(2500, run.end - start) });
    return pieces;
  });
}
import { BOARD } from "../domain.js";

export const OVEN_LOWER_TOP = 720;
export const OVEN_UPPER_TOP = 1270;
export const MICROWAVE_FLOOR_DEPTH = 400;

export function pantryDrawerLayout(furniture) {
  const count = Number(furniture.internalDrawerCount);
  if (![2, 3].includes(count) || Number(furniture.depth) <= 300 || furniture.contentMode !== "doors") return [];
  const height = Number(furniture.height);
  const shelves = Math.max(0, Math.floor(Number(furniture.shelves ?? 4)));
  const bay = height / (shelves + 1);
  const between = furniture.internalDrawerPosition === "between";
  if (between && shelves < 2) return [];
  const bottom = between ? bay : BOARD.thickness;
  const top = between ? 2 * bay - BOARD.thickness : shelves ? bay - BOARD.thickness : height - BOARD.thickness;
  const front = Math.min(140, Math.floor((top - bottom) / count));
  if (front < 104) return [];
  return Array.from({ length: count }, (_, index) => ({ bottom: bottom + index * front, height: front }));
}

