const MAX_DOOR_WIDTH = 600;

export function splitKitchenDoorModule(module) {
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
