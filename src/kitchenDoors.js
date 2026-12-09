import { foldingLiftFront } from "./foldingLift.js";

const MAX_DOOR_WIDTH = 600;

export function widestKitchenRun(total, widths) {
  const options = [...new Set(widths.map(Number).filter(n => Number.isFinite(n) && n >= 150 && n <= 1200))].sort((a, b) => b - a);
  const result = [];
  let remaining = Math.floor(total);
  while (remaining >= 150) {
    const next = options.find(width => width <= remaining && (remaining === width || remaining - width >= 150));
    const width = next ?? Math.min(remaining, 1200);
    result.push(width);
    remaining -= width;
  }
  return result;
}

export function kitchenCornerOverlap(layout, modules) {
  if (!["l", "paredes"].includes(layout.mode)) return false;
  const left = layout.sideWallPosition === "izquierda";
  const main = modules.filter(module => (module.wallId || "principal") === "principal");
  return modules.filter(module => module.wallId === "lateral").some(side => {
    const x = left ? 0 : layout.plannerWidth - side.depth;
    const z = left ? layout.plannerSideWidth - side.x - side.width : side.x;
    const bottom = layout.plannerSideHeight - side.y - side.height;
    return main.some(module => {
      const base = layout.plannerHeight - module.y - module.height;
      return x < module.x + module.width && x + side.depth > module.x &&
        z < module.depth && z + side.width > 0 && bottom < base + module.height && bottom + side.height > base;
    });
  });
}

export function blindCornerRun(layout, wallId, zone, depth) {
  const left = layout.sideWallPosition === "izquierda";
  const width = Number(layout.plannerWidth);
  const lateralWidth = Number(layout.plannerSideWidth);
  const cornerWidth = 2 * depth + 25;
  const enabled = Boolean(layout[zone === "upper" ? "plannerUpper" : "plannerBase"]);
  const fits = enabled && width >= depth && lateralWidth >= cornerWidth &&
    (zone !== "upper" || Math.min(Number(layout.plannerHeight), Number(layout.plannerSideHeight)) >= 2100);
  if (wallId === "principal") {
    const reserve = fits ? depth : 0;
    return { start: left ? reserve : 0, end: width - (left ? 0 : reserve), corner: null };
  }
  const reserve = fits ? cornerWidth : enabled ? depth : 0;
  return {
    start: left ? 0 : reserve, end: lateralWidth - (left ? reserve : 0),
    corner: fits ? { x: left ? lateralWidth - cornerWidth : 0, width: cornerWidth, depth,
      modelId: `blind-${zone}-${left ? "left" : "right"}` } : null
  };
}

export function blindCornerFront(module) {
  const match = /^blind-(base|upper)-(right|left)$/.exec(module.modelId || "");
  if (!match) return null;
  const [, group, side] = match;
  const depth = Number(module.depth);
  const width = Number(module.width);
  const nominalLeaf = width - depth - 25;
  if (!(depth > 0 && nominalLeaf > 3)) return null;
  return { group, side, fixedWidth: depth, doorWidth: nominalLeaf - 3, fixedX: side === "right" ? 0 : width - depth,
    doorX: side === "right" ? depth + 26.5 : 1.5 };
}

export function splitKitchenDoorModule(module) {
  if (module.keepManualWidth) return [module];
  if (module.type === "isla") return [module];
  if (blindCornerFront(module)) return [module];
  if (foldingLiftFront(module.type, module)) return [module];
  const width = Number(module.width);
  if (!Number.isFinite(width) || width <= 0) return [module];
  const doorCount = face => {
    if (!face || (face.contentMode && face.contentMode !== "doors")) return 0;
    const count = Math.floor(Number(face.doorCount) || 0);
    return face.contentMode === "doors" || count > 0 ? Math.max(1, Math.min(2, count)) : 0;
  };
  const frontDoors = doorCount(module);
  const rearDoors = doorCount(module.rear);
  const counts = [frontDoors, rearDoors].filter(Boolean);
  if (!counts.length) return [module];
  // The existing door formula subtracts 3 mm from each leaf.
  const maxWidth = Math.min(...counts) * (MAX_DOOR_WIDTH + 3);
  const parts = Math.ceil(width / maxWidth);
  return Array.from({ length: parts }, (_, index) => {
    const start = Math.round(width * index / parts);
    const end = index === parts - 1 ? width : Math.round(width * (index + 1) / parts);
    return {
      ...module,
      ...(parts > 1 ? {
        id: index === 0 ? module.id : `${module.id}-puertas-${index + 1}`,
        name: index === 0 ? module.name : `${module.name || "Modulo"} (${index + 1})`,
        x: (Number(module.x) || 0) + start,
        width: end - start,
        visibleLeft: index === 0 && module.visibleLeft,
        visibleRight: index === parts - 1 && module.visibleRight
      } : {}),
      doorCount: frontDoors,
      rear: module.rear ? { ...module.rear, doorCount: rearDoors } : module.rear
    };
  });
}
