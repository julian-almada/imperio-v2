export const BASE_LEG_HEIGHT = 100;
export const BREAKFAST_GLIDE_HEIGHT = 20;
export const HOB_SHELF_DROP = 160;

export function baseFrontHeight(cabinet, height = Number(cabinet.height)) {
  return cabinet.modelId === "base-hob" && cabinet.contentMode === "drawers" ? height - HOB_SHELF_DROP - BOARD.thickness : height;
}

export function breakfastGeometry(cabinet, thickness = BOARD.thickness) {
  const height = Math.max(1, cabinet.height - BREAKFAST_GLIDE_HEIGHT);
  const span = Math.max(1, cabinet.width - thickness * 2);
  const backZ = Math.max(0, cabinet.depth - 120 - thickness);
  const rails = [
    { z: 0, depth: Math.min(80, backZ) },
    { z: Math.max(backZ + thickness, cabinet.depth - 80), depth: Math.min(80, cabinet.depth - backZ - thickness) }
  ].filter(rail => rail.depth > 0);
  return { height, span, backZ, rails };
}
export function kitchenSupportHeight(type) {
  if (type === "cubreHeladera") return 20;
  return ["bajoMesada", "isla", "despensero", "portaHorno"].includes(type) ? BASE_LEG_HEIGHT : 0;
}

export function pulloutAccessory(cabinet) {
  if (cabinet.contentMode !== "drawers") return null;
  if (cabinet.modelId === "base-bin") return "bin";
  if (cabinet.modelId === "base-spice") return "spice";
  return null;
}

export function fridgeRailLevels(height) {
  return [0, 1, 2, 3].map(index => Math.round(index * Math.max(0, height - 80) / 3));
}

export function baseLegPositions(width, depth) {
  const xs = width >= 900 ? [45, width / 2, width - 45] : [45, width - 45];
  return xs.flatMap(x => [45, depth - 45].map(z => ({ x, z })));
}

export function kitchenPlinths(modules) {
  const bases = modules.filter(module => kitchenSupportHeight(module.type) === BASE_LEG_HEIGHT && module.wallId !== "island" && module.type !== "isla");
  const runs = [];
  for (const module of [...bases].sort((a, b) => a.x - b.x)) {
    const wallId = module.wallId || "principal";
    const bottom = Number(module.y) + Number(module.height);
    const depth = Number(module.depth);
    const color = module.exteriorColor || module.frontColor;
    const run = runs.find(item => item.wallId === wallId && item.color === color && Math.abs(item.end - module.x) <= 2 && item.depth === depth && Math.abs(item.bottom - bottom) <= 2);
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
  if (![1, 2, 3].includes(count) || Number(furniture.depth) <= 300 || furniture.contentMode !== "doors") return [];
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

