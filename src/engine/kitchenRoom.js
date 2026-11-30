const limit = (value, max) => Math.min(Math.max(0, value), Math.max(0, max));

export function kitchenIslandPlacement(layout, modules = []) {
  const width = Number(layout.plannerWidth) || 3000;
  const depth = layout.mode === "lineal" ? Number(layout.roomDepth) || 2400 : Number(layout.plannerSideWidth) || 2400;
  const island = modules.filter(module => module.wallId === "island");
  const start = island.length ? Math.min(...island.map(module => Number(module.x) || 0)) : 0;
  const span = island.length ? Math.max(...island.map(module => (Number(module.x) || 0) + Number(module.width))) - start : Number(layout.islandWidth) || 1200;
  const thickness = island.length ? Math.max(...island.map(module => Number(module.depth))) : Number(layout.islandDepth) || 560;
  const bases = modules.filter(module => (!module.wallId || module.wallId === "principal") && (module.zone === "base" || module.type === "bajoMesada"));
  const baseDepth = Math.max(0, ...bases.map(module => Number(module.depth) || 0));
  const reference = layout.islandFrom === "wall" ? 0 : baseDepth;
  const right = layout.islandSide === "right";
  const availableX = Math.max(0, width - span);
  const availableZ = Math.max(0, depth - thickness);
  const sideGap = limit(layout.islandSideGap ?? (availableX / 2 + Number(layout.islandOffsetX || 0)), availableX);
  const gap = limit(layout.islandFrontGap ?? (layout.islandOffsetZ ? depth / 2 + layout.islandOffsetZ - reference : 900), availableZ - reference);
  const x = right ? availableX - sideGap : sideGap;
  const z = Math.min(availableZ, reference + gap);
  return { width, depth, span, thickness, start, x, z, reference, baseDepth, right, sideGap, gap,
    fits: span <= width && reference + thickness <= depth };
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
