export const isIslandModule = module => module?.type === "isla" || (module?.wallId === "island" && module?.type === "bajoMesada");

export function islandAccess(module) {
  return ["front", "rear", "both"].includes(module.islandAccess)
    ? module.islandAccess : module.rear ? "both" : "front";
}

export function islandDoorSwing(config, bay, bayCount, fromRear) {
  if (bayCount < 2) return config.doorSwing || "left";
  return Boolean(bay.index) !== Boolean(fromRear) ? "right" : "left";
}

export function islandBays(module, thickness = 18.5) {
  const width = Number(module.width);
  const divided = width >= 900;
  const internal = (width - thickness * (divided ? 3 : 2)) / (divided ? 2 : 1);
  return Array.from({ length: divided ? 2 : 1 }, (_, index) => ({
    index, x: thickness + index * (internal + thickness), width: internal,
    start: index * width / (divided ? 2 : 1), span: width / (divided ? 2 : 1)
  }));
}
