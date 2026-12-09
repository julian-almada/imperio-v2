export function baseDrawerLayout(cabinet, height = Number(cabinet.height)) {
  const count = value => Math.max(0, Math.min(20, Math.floor(Number(value) || 0)));
  const small = cabinet.modelId === "base-hob" ? 0 : count(cabinet.drawerSmall);
  const large = cabinet.modelId === "base-hob" ? 1 : count(cabinet.drawerLarge);
  const total = small * 140 + large * 285;
  if (!total || !Number.isFinite(height)) return [];
  const gap = cabinet.handles === "none" ? 20 : 4;
  const available = Math.floor(height) - 2;
  let top = 1;
  const fronts = Array.from({ length: small + large }, (_, index) => {
    const kind = index < small ? "small" : "large";
    const slot = Math.floor(available * (kind === "small" ? 140 : 285) / total);
    const front = { kind, height: slot - gap, top: top + gap / 2, center: height - top - slot / 2 };
    top += slot;
    return front;
  });
  return fronts.every(front => front.height > (front.kind === "small" ? 100 : 200) +
    (cabinet.handles === "manijon" ? 30 : 0)) ? fronts : [];
}

export function hiddenCutlerySlot(cabinet, fronts = baseDrawerLayout(cabinet), height = Number(cabinet.height)) {
  if (cabinet.modelId === "base-hob" || !cabinet.hiddenCutlery || Number(cabinet.depth) <= 300) return null;
  const index = fronts.findIndex(front => front.kind === "large" && front.height >= 230);
  if (index < 0) return null;
  const front = fronts[index];
  const bottom = height - front.top - front.height;
  const upperBottom = bottom + Math.floor(front.height / 2);
  return { index, front, bottom, upperBottom, guides: [upperBottom + 50, bottom + 50] };
}
