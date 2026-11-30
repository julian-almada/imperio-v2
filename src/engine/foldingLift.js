export const FOLDING_LIFT_KIT = "Brazo elevable para dos puertas x 2 un (ALCBP2P)";

export function foldingLiftFront(type, cabinet) {
  if (type !== "alacena" || cabinet.doorOpening !== "folding" ||
      cabinet.contentMode !== "doors" || !Number(cabinet.doorCount)) return null;
  const width = Math.floor(Number(cabinet.width) - 3);
  const height = Math.floor((Number(cabinet.height) - 9) / 2);
  return width > 0 && height > 0 ? { width, height, gap: 3 } : null;
}
