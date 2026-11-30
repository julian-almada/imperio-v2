import { blindCornerFront } from "./kitchenDoors.js";
import { foldingLiftFront } from "./foldingLift.js";
import { baseDrawerLayout } from "./baseDrawers.js";
import { kitchenIslandPlacement } from "./kitchenRoom.js";

const GUIDE_LENGTHS = [300, 350, 400, 450, 500, 550, 600];

export function fittingGuideLength(drawerDepth) {
  return GUIDE_LENGTHS.filter(length => length <= Number(drawerDepth) + 20).at(-1) ?? null;
}

export function findCabinetOpeningConflicts(modules, { roomDepth = Infinity, layout } = {}) {
  const conflicts = [];
  function footprint(wall, x, width, z, depth) {
    if (wall === "lateral") {
      return layout.sideWallPosition === "izquierda"
        ? { x: z, z: layout.plannerSideWidth - x - width, width: depth, depth: width }
        : { x: layout.plannerWidth - z - depth, z: x, width: depth, depth: width };
    }
    if (wall === "island") {
      const roomSpan = layout.mode === "lineal" ? 2400 : layout.plannerSideWidth;
      return { x: x + Math.max(0, (layout.plannerWidth - layout.islandWidth) / 2) + Number(layout.islandOffsetX || 0),
        z: z + roomSpan / 2 + Number(layout.islandOffsetZ || 0), width, depth };
    }
    return { x, z, width, depth };
  }
  for (const module of modules) {
    const wall = module.wallId || "principal";
    if (wall === "island" || module.rear) continue;
    const doors = module.contentMode === "doors" && module.doorOpening !== "lift" &&
      !foldingLiftFront(module.type, module) ? Number(module.doorCount) : 0;
    const drawers = module.contentMode === "drawers" && Number(module.drawerSmall || 0) + Number(module.drawerLarge || 0) > 0;
    const travel = drawers ? fittingGuideLength(module.depth - 50) : null;
    const sweeps = [];
    if (travel) sweeps.push({ x: module.x, width: module.width, reach: travel, label: "Cajones" });
    const blind = blindCornerFront(module);
    if (blind) {
      const x = module.x + blind.doorX;
      sweeps.push({ x, width: blind.doorWidth, reach: blind.doorWidth,
        hinge: blind.side === "right" ? x + blind.doorWidth : x, label: "Puerta del esquinero" });
    } else if (doors === 1 || doors === 2) {
      const width = module.width / doors;
      for (let i = 0; i < doors; i++) {
        const x = module.x + i * width;
        const right = doors === 1 ? module.doorSwing === "right" : i === 1;
        sweeps.push({ x, width, reach: width, hinge: right ? x + width : x, label: `Puerta ${i + 1}` });
      }
    }
    for (const sweep of sweeps) {
      if (wall === "principal" && module.depth + sweep.reach > roomDepth) conflicts.push({ module, label: sweep.label, obstacle: "límite de profundidad del ambiente" });
      for (const other of modules) {
        if (other === module) continue;
        const otherWall = other.wallId || "principal";
        if (otherWall !== wall) {
          if (!layout) continue;
          const floorY = item => (item.wallId === "lateral" ? layout.plannerSideHeight :
            item.wallId === "island" ? layout.islandHeight : layout.plannerHeight) - item.y - item.height;
          const y = floorY(module);
          const otherY = floorY(other);
          if (y >= otherY + other.height || otherY >= y + module.height) continue;
          const a = footprint(wall, sweep.x, sweep.width, module.depth, sweep.reach);
          const b = footprint(otherWall, other.x, other.width, 0, other.depth);
          if (a.x < b.x + b.width && b.x < a.x + a.width && a.z < b.z + b.depth && b.z < a.z + a.depth) {
            conflicts.push({ module, label: sweep.label, obstacle: other.name || "módulo de otra vista" });
          }
          continue;
        }
        if (other.depth <= module.depth || other.y >= module.y + module.height || other.y + other.height <= module.y) continue;
        const start = Math.max(sweep.x, other.x);
        const end = Math.min(sweep.x + sweep.width, other.x + other.width);
        if (start >= end) continue;
        const clearance = sweep.hinge == null ? 0 : Math.max(start - sweep.hinge, sweep.hinge - end, 0);
        if (clearance < sweep.reach) conflicts.push({ module, label: sweep.label, obstacle: other.name || "módulo vecino" });
      }
    }
  }
  if (layout) conflicts.push(...closedHandleConflicts(modules, layout));
  return conflicts;
}

function closedHandleConflicts(modules, layout) {
  const island = kitchenIslandPlacement(layout, modules);
  const leaves = modules.flatMap(module => {
    if (foldingLiftFront(module.type, module)) return [];
    const count = module.contentMode === "doors" ? Number(module.doorCount) : 0;
    const wall = module.wallId || "principal";
    if (module.rear) return [];
    const lift = ["sobreArmario", "sobreDespensero"].includes(module.type) ||
      (module.type === "alacena" && module.doorOpening === "lift");
    const height = wall === "lateral" ? layout.plannerSideHeight : wall === "island" ? layout.islandHeight : layout.plannerHeight;
    const floor = height - module.y - module.height;
    const project = (x, z) => {
      if (wall === "island") return [
        x + island.x - island.start, z + island.z
      ];
      return wall !== "lateral" ? [x, z] : layout.sideWallPosition === "izquierda"
        ? [z, layout.plannerSideWidth - x] : [layout.plannerWidth - z, x];
    };
    const handle = (x, y, span) => {
      if (module.handles !== "manija") return null;
      const half = Math.min(48, span / 3);
      const z = module.depth + 18.5;
      return { floor: y - 8, height: 16,
        points: [project(x - half, z), project(x + half, z), project(x + half, z + 4), project(x - half, z + 4)] };
    };
    if (module.contentMode === "drawers") {
      const fitted = module.type === "bajoMesada" && wall !== "island" ? baseDrawerLayout(module) : null;
      const heights = fitted ?? [...Array(Math.max(0, Math.min(20, Math.floor(Number(module.drawerSmall) || 0)))).fill(140),
        ...Array(Math.max(0, Math.min(20, Math.floor(Number(module.drawerLarge) || 0)))).fill(285)];
      let top = module.type === "portaHorno" ? 720 : module.height;
      return heights.flatMap((requested, index) => {
        const slot = fitted ? requested.height + 4 : Math.min(top, requested);
        top = fitted ? module.height - requested.top - requested.height - 2 : top - slot;
        if (slot <= 4) return [];
        const travel = module.depth * .68 * (heights.length === 1 ? 1 : .45 + .55 * index / (heights.length - 1));
        return [{
          module, wall, floor: floor + top + 2, height: slot - 4, label: `Cajon ${index + 1}`,
          handle: handle(module.x + module.width / 2, floor + top + slot / 2, module.width),
          edges: progress => {
            const x1 = module.x + 2, x2 = module.x + module.width - 2;
            const z1 = module.depth + travel * progress, z2 = z1 + 18.5;
            const points = [project(x1,z1), project(x2,z1), project(x2,z2), project(x1,z2)];
            return points.map((point, i) => [point, points[(i + 1) % points.length]]);
          }
        }];
      });
    }
    if (![1, 2].includes(count)) return [];
    const blind = blindCornerFront(module);
    const specs = blind ? [{ x: blind.doorX, width: blind.doorWidth, right: blind.side === "right" }] :
      Array.from({ length: count }, (_, index) => ({
        x: index * module.width / count + 2, width: module.width / count - 4,
        right: count === 1 ? module.doorSwing === "right" : index === 1
      }));
    return specs.map(({ x, width, right }, index) => {
      const hinge = module.x + x + (right ? width : 0);
      const height = module.type === "portaHorno" ? 720 : module.height;
      return { module, wall, floor, height, label: blind ? "Puerta del esquinero" : `Puerta ${index + 1}`,
        handle: handle(module.x + x + (lift ? width / 2 : right ? Math.min(45, width / 2) : width - Math.min(45, width / 2)), floor + (lift ? 45 : height / 2), width),
        atHeight: lift ? (progress, y) => {
          const angle = progress * Math.PI / 2;
          if (y < floor + height * (1 - Math.cos(angle)) || y > floor + height || Math.cos(angle) < .0001) return [];
          const z = module.depth + (floor + height - y) * Math.tan(angle);
          return [[project(module.x + x, z), project(module.x + x + width, z)]];
        } : null,
        edges: progress => {
          const angle = progress * Math.PI / 2;
          return [[
          project(hinge, module.depth),
          project(hinge + (right ? -1 : 1) * width * Math.cos(angle), module.depth + width * Math.sin(angle))
          ]];
        } };
    });
  });
  const intersects = ([a, b], points) => {
    let start = 0, end = 1;
    for (let axis = 0; axis < 2; axis++) {
      const min = Math.min(...points.map(point => point[axis]));
      const max = Math.max(...points.map(point => point[axis]));
      const delta = b[axis] - a[axis];
      if (!delta) { if (a[axis] < min || a[axis] > max) return false; continue; }
      const t1 = (min - a[axis]) / delta, t2 = (max - a[axis]) / delta;
      start = Math.max(start, Math.min(t1, t2)); end = Math.min(end, Math.max(t1, t2));
      if (start > end) return false;
    }
    return true;
  };
  const conflicts = [];
  for (const a of leaves) for (const b of leaves) {
    const handle = b.handle;
    if (a.module === b.module || !handle || a.floor >= handle.floor + handle.height || handle.floor >= a.floor + a.height) continue;
    for (let step = 1; step <= 180; step++) {
      const progress = step / 180;
      const edges = a.atHeight ? a.atHeight(progress, handle.floor + handle.height / 2) : a.edges(progress);
      if (!edges.some(edge => intersects(edge, handle.points))) continue;
      conflicts.push({ module: a.module, label: a.label, obstacle: `manija de ${b.label.toLowerCase()} en ${b.module.name || "el mueble vecino"} (cerrado)` });
      break;
    }
  }
  return conflicts;
}

export function checkCabinetMountingSpace(plan, sizes, thickness = 18.5) {
  const mount = plan.cabinetMount;
  if (!mount) return null;
  if (mount.mounts) {
    const faces = mount.mounts.map(face => {
      const side = face.fromRear ? "trasera" : "delantera";
      const suffix = ` ${side}`;
      const operations = (plan.operations || []).filter(op => op.label?.endsWith(suffix))
        .map(op => ({ ...op, label: op.label.slice(0, -suffix.length) }));
      return { side, ...checkCabinetMountingSpace({ ...plan, cabinetMount: face, operations }, sizes, thickness) };
    });
    return {
      missing: faces.some(face => face.missing),
      issues: faces.flatMap(face => face.issues.map(issue => `Cara ${face.side}: ${issue}`))
    };
  }
  const issues = [];
  const guide = Boolean(mount.guideLength);
  const height = Number(guide ? sizes.guideHeight : sizes.hingeHeight);
  const missing = !(height > 0 && Number.isFinite(height));

  const label = guide ? /^gu[ií]a caj[oó]n$/i : /^base bisagra$/i;
  const centers = [...new Set((plan.operations || [])
    .filter(operation => operation.type === "hole" && label.test(operation.label || ""))
    .map(operation => Number(operation.y)))].sort((a, b) => a - b);
  const expected = guide ? mount.guideLevels.length : mount.hingeCount;
  if (centers.length !== expected) issues.push("Los niveles de montaje no coinciden con los herrajes previstos.");
  const edge = missing ? 0 : height / 2;
  for (const [index, center] of (missing ? [] : centers).entries()) {
    if (center - edge < 0 || center + edge > plan.length) issues.push(`Nivel ${index + 1}: el herraje sobresale del lateral.`);
    if (index && center - centers[index - 1] < height) issues.push(`Niveles ${index} y ${index + 1}: los herrajes se superponen.`);
    for (const top of mount.shelfTops || []) {
      const bottom = plan.length - top - thickness;
      if (center + edge > bottom && center - edge < bottom + thickness) {
        issues.push(`Nivel ${index + 1}: el espacio reservado se cruza con un estante.`);
      }
    }
  }
  if (guide && mount.guideLength > plan.width) issues.push("La guía supera la profundidad del lateral.");
  return { missing, issues };
}
