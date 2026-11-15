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
      return { x: x + Math.max(0, (layout.plannerWidth - layout.islandWidth) / 2), z: z + roomSpan / 2, width, depth };
    }
    return { x, z, width, depth };
  }
  for (const module of modules) {
    const wall = module.wallId || "principal";
    if (wall === "island" || module.rear) continue;
    const doors = module.contentMode === "doors" ? Number(module.doorCount) : 0;
    const drawers = module.contentMode === "drawers" && Number(module.drawerSmall || 0) + Number(module.drawerLarge || 0) > 0;
    const travel = drawers ? fittingGuideLength(module.depth - 50) : null;
    const sweeps = [];
    if (travel) sweeps.push({ x: module.x, width: module.width, reach: travel, label: "Cajones" });
    if (doors === 1 || doors === 2) {
      const width = module.width / doors;
      for (let i = 0; i < doors; i++) {
        const x = module.x + i * width;
        sweeps.push({ x, width, reach: width, hinge: i === 0 ? x : x + width, label: `Puerta ${i + 1}` });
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
