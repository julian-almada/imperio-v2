import { BOARD } from "../domain.js";
import { islandAccess } from "./island.js";

const limit = (value, max) => Math.min(Math.max(0, value), Math.max(0, max));
export const islandWorkspaceWidth = layout => Math.max(1, Number(layout?.plannerWidth) || 3000);
export const kitchenRoomDepth = layout => Math.max(1, Number(layout.islandRoomDepth) ||
  (layout.mode === "lineal" ? Number(layout.roomDepth) : Number(layout.plannerSideWidth)) || 2400);

export function kitchenRenderScope(layout, modules, requested = "all") {
  const groups = ["principal"];
  if (layout.mode !== "lineal") groups.push("lateral");
  if (modules.some(module => module.wallId === "island")) groups.push("island");
  const scope = groups.includes(requested) ? requested : "all";
  const visible = groups.filter(group => scope === "all" || group === scope);
  return {
    scope, groups, visible,
    walls: visible.filter(group => group !== "island"),
    modules: modules.filter(module => visible.includes(module.wallId || "principal")),
    floor: {
      width: islandWorkspaceWidth(layout),
      depth: kitchenRoomDepth(layout)
    }
  };
}

export function moveBreakfastToIslandSide(modules, id, side, maxWidth) {
  const bar = modules.find(module => module.id === id && module.type === "desayunador");
  const rest = modules.filter(module => module !== bar);
  if (!bar || !rest.some(module => module.type === "isla")) return null;
  const start = Math.min(...rest.map(module => module.x));
  const end = Math.max(...rest.map(module => module.x + module.width));
  const span = end - start + bar.width;
  if (span > maxWidth) return null;
  const origin = Math.min(Math.max(0, Math.min(start, bar.x)), maxWidth - span);
  const baseX = origin + (side === "left" ? bar.width : 0);
  return modules.map(module => ({
    ...module, x: module === bar ? origin + (side === "left" ? 0 : end - start) : baseX + module.x - start
  }));
}

export function islandCounterEdges(modules) {
  const islands = modules.filter(module => module.type === "isla");
  const depth = Math.max(0, ...modules.map(module => Number(module.depth) || 0));
  const front = islands.some(module => islandAccess(module) !== "rear");
  const rear = islands.some(module => islandAccess(module) !== "front");
  const frontEdge = Math.max(depth, ...islands.filter(module => islandAccess(module) !== "rear")
    .map(module => Number(module.depth) + BOARD.thickness + 20));
  const rearEdge = rear ? -(BOARD.thickness + 20) : 0;
  return { front, rear, frontEdge, rearEdge, depth: frontEdge - rearEdge, bodyDepth: depth };
}

export function islandCounterOffset(edges, depth) {
  if (edges.rear && !edges.front) return edges.frontEdge - depth;
  if (edges.front && edges.rear) return (edges.frontEdge + edges.rearEdge - depth) / 2;
  return 0;
}

export function islandCounterDepth(edges, counter) {
  if (counter.depthMode === "auto" || (counter.depthMode == null && Number(counter.depth) === edges.bodyDepth + 30)) return edges.depth;
  return counter.depth;
}

export function islandSinkRuns(modules) {
  const runs = [];
  const sorted = modules.filter(module => module.type === "isla" && Number(module.width) > 0)
    .map(module => [Number(module.x) || 0, (Number(module.x) || 0) + Number(module.width)])
    .sort((a, b) => a[0] - b[0]);
  for (const [start, end] of sorted) {
    const last = runs.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else runs.push([start, end]);
  }
  return runs;
}

export function counterFixtureRect(counter, key, sinkRuns = null) {
  const w = Math.min(Number(counter[`${key}Width`] ?? (key === "sink" ? 500 : 580)), counter.width - 20);
  const d = Math.min(Number(counter[`${key}Depth`] ?? (key === "sink" ? 400 : 500)), counter.depth - 20);
  if (!counter[key] || w < 50 || d < 50) return null;
  const requestedX = counter[`${key}X`] ?? (key === "sink" ? 200 : 650);
  let x = 10 + limit(requestedX - 10, counter.width - w - 20);
  if (key === "sink" && sinkRuns) {
    const origin = Number(counter.x) || 0;
    const candidates = sinkRuns.flatMap(([left, right]) => {
      const min = Math.max(10, left - origin);
      const max = Math.min(counter.width - w - 10, right - origin - w);
      return max >= min ? [Math.min(max, Math.max(min, requestedX))] : [];
    });
    if (!candidates.length) return null;
    x = candidates.sort((a, b) => Math.abs(a - requestedX) - Math.abs(b - requestedX))[0];
  }
  return {
    x,
    z: 10 + limit((counter[`${key}Z`] ?? (counter.depth - d) / 2) - 10, counter.depth - d - 20),
    w, d
  };
}

export function kitchenIslandPlacement(layout, modules = []) {
  const width = islandWorkspaceWidth(layout);
  const depth = kitchenRoomDepth(layout);
  const island = modules.filter(module => module.wallId === "island");
  const start = island.length ? Math.min(...island.map(module => Number(module.x) || 0)) : 0;
  const span = island.length ? Math.max(...island.map(module => (Number(module.x) || 0) + Number(module.width))) - start : Number(layout.islandWidth) || 1200;
  const thickness = island.length ? Math.max(...island.map(module => Number(module.depth))) : Number(layout.islandDepth) || 560;
  const bases = modules.filter(module => (!module.wallId || module.wallId === "principal") && module.zone !== "upper" &&
    !["alacena", "campana", "portaMicroondas", "sobreArmario", "sobreDespensero"].includes(module.type));
  const principalCounter = layout.counters?.principal;
  const baseDepth = Math.max(Number(principalCounter?.depth) || 0,
    ...bases.map(module => (Number(module.depth) || 0) + (["doors", "drawers"].includes(module.contentMode) ? BOARD.thickness : 0)));
  const reference = layout.islandFrom === "wall" ? 0 : baseDepth;
  const right = layout.islandSide === "right";
  const availableX = Math.max(0, width - span);
  const minZ = baseDepth;
  const maxZ = Math.max(minZ, depth - thickness);
  const sideGap = limit(layout.islandSideGap ?? (availableX / 2 + Number(layout.islandOffsetX || 0)), availableX);
  const x = right ? availableX - sideGap : sideGap;
  const desiredZ = reference + (layout.islandFrontGap ?? (layout.islandOffsetZ ? depth / 2 + layout.islandOffsetZ - reference : 900));
  const z = Math.min(maxZ, Math.max(minZ, desiredZ));
  const reachesSide = layout.mode !== "lineal" && modules.some(module => {
    if (module.wallId !== "lateral" || module.zone === "upper") return false;
    const left = layout.sideWallPosition === "izquierda";
    const z0 = left ? Number(layout.plannerSideWidth || depth) - module.x - module.width : module.x;
    const x0 = left ? 0 : width - module.depth;
    return x < x0 + module.depth && x + span > x0 && z < z0 + module.width && z + thickness > z0;
  });
  return { width, depth, span, thickness, start, x, z, reference, baseDepth, right, sideGap, gap: z - reference,
    minGap: minZ - reference, maxGap: maxZ - reference, leftGap: x, rightGap: width - x - span,
    minDepth: minZ + thickness, reachesSide, fits: span <= width && minZ + thickness <= depth };
}

export function kitchenFloorRect(layout, module, island) {
  const side = module.wallId === "lateral";
  const left = layout.sideWallPosition === "izquierda";
  const x = Number(module.x) || 0, w = Number(module.width), d = Number(module.depth);
  const origin = module.wallId === "island" ? { x: island.x + x - island.start, z: island.z }
    : side ? { x: left ? 0 : island.width - d, z: left ? (Number(layout.plannerSideWidth) || island.depth) - x - w : x }
      : { x, z: 0 };
  return { ...(module.floorPosition || origin), width: side ? d : w, depth: side ? w : d };
}

export function moveKitchenFloorRect(rect, x, z, room) {
  return { x: limit(Math.round(x), room.width - rect.width), z: limit(Math.round(z), room.depth - rect.depth) };
}

export function islandFloorBounds(layout, modules, placement) {
  const parts = modules.filter(module => module.wallId === "island").map(module => kitchenFloorRect(layout, module, placement));
  if (!parts.length) return { x: placement.x, z: placement.z, width: placement.span, depth: placement.thickness };
  const x = Math.min(...parts.map(part => part.x)), z = Math.min(...parts.map(part => part.z));
  return { x, z, width: Math.max(...parts.map(part => part.x + part.width)) - x,
    depth: Math.max(...parts.map(part => part.z + part.depth)) - z };
}

export function surveyFixtureParts(kind, width, height, depth) {
  const p = (x, y, w, h, d, color, z = 0) => [x * width, y * height, w * width, h * height, d, color, z];
  if (/ventana|tragaluz/i.test(kind)) return [
    p(0, 0, 1, 1, 18, "#4a5458"), p(.05, .08, .9, .84, 17, "#a9cdd7", 4),
    p(.48, .06, .04, .88, 7, "#ecedeb", 21), p(.04, .47, .92, .06, 7, "#ecedeb", 21)
  ];
  if (/puerta|abertura/i.test(kind)) return [
    p(0, 0, 1, 1, 14, "#5a524a"), p(.04, .01, .92, .95, 16, "#b9a48a", 2),
    p(.78, .48, .12, .025, 10, "#555b58", 18)
  ];
  if (/gas/i.test(kind)) {
    const size = Math.min(width, height, 120);
    const x = (width - size) / 2, y = (height - size) / 2;
    const projection = Math.max(10, depth);
    return [
      [x + size * .38, y, size * .24, size, projection * .65, "#a88649", 0],
      [x + size * .18, y + size * .35, size * .64, size * .3, projection * .7, "#d8aa4e", 0],
      [x + size * .08, y + size * .44, size * .84, size * .12, projection * .3, "#a95732", projection * .7]
    ];
  }
  if (/llave|corriente/i.test(kind)) {
    const outlet = /corriente/i.test(kind);
    return [p(0, 0, 1, 1, 7, "#eeeae1"), p(.2, .18, .6, .64, 4, outlet ? "#bfc5c4" : "#faf8f3", 7),
      ...(outlet ? [.35, .60].map(x => p(x, .37, .05, .26, 2, "#414849", 11)) : [])];
  }
  if (/extractor|rejilla/i.test(kind)) return [
    p(0, 0, 1, 1, Math.max(16, depth), "#a6afae"),
    ...[.2, .35, .5, .65, .8].map(y => p(.12, y, .76, .06, 4, "#515e61", Math.max(16, depth)))
  ];
  if (/foco|luminaria/i.test(kind)) return [
    p(0, 0, 1, 1, 15, "#626b68"), p(.12, .12, .76, .76, Math.max(22, depth), "#fff1c9", 12)
  ];
  if (/agua|grifer|gas|desag|caño/i.test(kind)) return [
    p(.25, .1, .5, .8, Math.max(16, depth), /gas/i.test(kind) ? "#ac8641" : "#9da7a8"),
    p(.35, .25, .3, .5, 5, "#40494b", Math.max(16, depth))
  ];
  return [p(0, 0, 1, 1, Math.max(8, depth), "#a58a71")];
}
