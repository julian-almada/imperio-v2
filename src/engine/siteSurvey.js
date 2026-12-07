export function surveyRect(item, wall) {
  if (item.x === "" || item.y === "" || item.x == null || item.y == null) return null;
  const [x, y, width, height, margin] = [item.x, item.y, item.width, item.height, item.margin ?? 20].map(Number);
  if (![x, y, width, height, margin].every(Number.isFinite) || Math.min(x, y, margin) < 0 || width <= 0 || height <= 0) return null;
  const left = item.fromRight ? wall.width - x - width : x;
  const top = item.fromTop ? y : wall.height - y - height;
  const depth = Math.max(0, Number(item.depth) || 0);
  return { x: left, y: top, width, height, margin, depth };
}

export function surveyPosition(item, rect, wall) {
  const x = Math.min(Math.max(0, Math.round(rect.x)), Math.max(0, wall.width - rect.width));
  const y = Math.min(Math.max(0, Math.round(rect.y)), Math.max(0, wall.height - rect.height));
  return {
    x: item.fromRight ? Math.max(0, wall.width - x - rect.width) : x,
    y: item.fromTop ? y : Math.max(0, wall.height - y - rect.height)
  };
}

export function resizeSurveyRect(rect, field, value, wall) {
  if (!Number.isFinite(value)) return rect;
  if (field === "depth") return { ...rect, depth: Math.max(0, value) };
  if (field === "width") return { ...rect, width: Math.min(Math.max(1, value), Math.max(1, wall.width - rect.x)) };
  if (field !== "height") return rect;
  const bottom = rect.y + rect.height;
  const height = Math.min(Math.max(1, value), Math.max(1, bottom));
  return { ...rect, height, y: bottom - height };
}

export function wallSurveyPoints(form, environmentId, wallId, wall) {
  return ["installations", "obstacles"].flatMap(group =>
    Object.entries(form[group] || {}).flatMap(([key, value]) => value?.active
      ? (value.points || []).filter(point => point.wallId === wallId && point.environmentId === environmentId)
        .map(point => ({ ...point, group, key, rect: surveyRect(point, wall) })).filter(point => point.rect)
      : []));
}

export function overlapsSurveyRect(piece, zone) {
  if (piece.z !== undefined && piece.z > zone.depth + zone.margin) return false;
  return piece.x < zone.x + zone.width + zone.margin &&
    piece.x + piece.width > zone.x - zone.margin &&
    piece.y < zone.y + zone.height + zone.margin &&
    piece.y + piece.height > zone.y - zone.margin;
}

export function cornerNotch(piece, zone) {
  if (!(zone.depth > 0) || !overlapsSurveyRect(piece, zone)) return null;
  const right = piece.x + piece.width;
  const start = zone.x - zone.margin;
  const end = zone.x + zone.width + zone.margin;
  const left = start <= piece.x && end < right;
  if (!left && !(end >= right && start > piece.x)) return null;
  const width = left ? end - piece.x : right - start;
  const depth = zone.depth + zone.margin - (piece.z || 0);
  if (width <= 0 || depth <= 0 || depth >= piece.depth) return null;
  return { side: left ? "izquierda" : "derecha", width, depth };
}

export function cabinetSurveyPieces(module, thickness) {
  const { x, y, width, height } = module;
  const shelves = module.contentMode === "drawers" ? 0 : Math.min(100, Math.max(0, Math.floor(Number(module.shelves) || 0)));
  return [
    { x, y, width: thickness, height },
    { x: x + width - thickness, y, width: thickness, height },
    { x, y, width, height: thickness },
    { x, y: y + height - thickness, width, height: thickness },
    ...Array.from({ length: shelves }, (_, i) => ({
      x, y: y + (shelves === 1 && module.shelfTop != null ? module.shelfTop : height * (i + 1) / (shelves + 1)), width, height: thickness, z: 20
    })),
    ...(module.hasBack ? [{ x, y, width, height }] : [])
  ];
}

export function suggestShelfPosition(module, zones, thickness) {
  if (module.rear || module.shelves !== 1 || module.contentMode === "drawers") return null;
  const shelf = cabinetSurveyPieces(module, thickness)[4];
  const target = suggestVerticalClearance(shelf, zones, module.y + thickness, module.y + module.height - thickness);
  return target === null ? null : target - module.y;
}

export function suggestVerticalClearance(shelf, zones, minY, maxBottom, blocked = [], validate = () => true) {
  const conflicts = zones.filter(zone => overlapsSurveyRect(shelf, zone));
  if (!conflicts.length) return null;
  const downOnly = conflicts.some(zone => zone.downOnly);
  const candidates = [...zones, ...blocked].flatMap(zone => [
    Math.floor(zone.y - zone.margin - shelf.height),
    Math.ceil(zone.y + zone.height + zone.margin)
  ]).sort((a, b) => Math.abs(a - shelf.y) - Math.abs(b - shelf.y));
  const target = candidates.find(y =>
    (!downOnly || y > shelf.y) && y >= minY &&
    y + shelf.height <= maxBottom &&
    ![...zones, ...blocked].some(zone => overlapsSurveyRect({ ...shelf, y }, zone)) && validate(y)
  );
  return target ?? null;
}

export function suggestSurveyResize(selected, neighbors, zones, wallWidth, thickness, minWidth = 200, validate = () => true) {
  const hits = module => cabinetSurveyPieces(module, thickness).some(piece => zones.some(zone => overlapsSurveyRect(piece, zone)));
  const supported = module => ["bajoMesada", "alacena"].includes(module.type) &&
    ["doors", "open"].includes(module.contentMode) && !module.rear && module.modelId !== "sink";
  if (!supported(selected) || !hits(selected)) return null;
  for (const neighbor of neighbors) {
    if (!supported(neighbor) || neighbor.type !== selected.type || neighbor.y !== selected.y || neighbor.height !== selected.height) continue;
    const [left, right] = selected.x < neighbor.x ? [selected, neighbor] : [neighbor, selected];
    if (Math.abs(left.x + left.width - right.x) > .01) continue;
    const end = right.x + right.width;
    if (left.x < 0 || end > wallWidth) continue;
    const max = Math.max(left.width, right.width) - minWidth;
    for (let distance = 1; distance <= max; distance++) {
      for (const delta of [-distance, distance]) {
        const boundary = right.x + delta;
        if (boundary - left.x < minWidth || end - boundary < minWidth) continue;
        const a = { ...left, width: boundary - left.x };
        const b = { ...right, x: boundary, width: end - boundary };
        if (!hits(a) && !hits(b) && validate(left, a) && validate(right, b)) return [a, b];
      }
    }
  }
  return null;
}

export function suggestSurveyShift(module, neighbors, zones, wallWidth, thickness) {
  const pieces = cabinetSurveyPieces(module, thickness);
  const hits = (items) => items.some(piece => zones.some(zone => overlapsSurveyRect(piece, zone)));
  if (!hits(pieces)) return null;
  const offsets = new Set();
  for (const piece of pieces) {
    for (const zone of zones) {
      offsets.add(Math.floor(zone.x - zone.margin - piece.x - piece.width));
      offsets.add(Math.ceil(zone.x + zone.width + zone.margin - piece.x));
    }
  }
  const candidates = [...offsets].filter(Boolean).sort((a, b) => Math.abs(a) - Math.abs(b));
  for (const offset of candidates) {
    const next = { ...module, x: module.x + offset };
    if (next.x < 0 || next.x + next.width > wallWidth) continue;
    if (neighbors.some(neighbor => overlapsSurveyRect(next, { ...neighbor, margin: 0 }))) continue;
    if (!hits(cabinetSurveyPieces(next, thickness))) return next.x;
  }
  return null;
}
