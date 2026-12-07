function visibleExteriorColor(project) {
  return project.colorPlan.exterior || project.colorPlan.front;
}

function interiorColor(project) {
  return project.colorPlan.interior;
}

function frontColor(project) {
  return project.colorPlan.front || project.colorPlan.exterior;
}

export function getSideVisibility(group, moduleIndex, side) {
  const first = moduleIndex === 0;
  const last = moduleIndex === group.modules.length - 1;

  if (side === "left") {
    if (!first) return { visible: false, reason: "pegado a otro modulo" };
    if (group.leftAgainstWall) return { visible: false, reason: "contra pared" };
    return { visible: true, reason: "lateral exterior visible" };
  }

  if (!last) return { visible: false, reason: "pegado a otro modulo" };
  if (group.rightAgainstWall) return { visible: false, reason: "contra pared" };
  return { visible: true, reason: "lateral exterior visible" };
}

export function resolvePieceColor(project, group, moduleIndex, piece) {
  if (piece.manualColor) return { color: piece.manualColor, reason: "manual" };

  if (piece.role === "front") return { color: frontColor(project), reason: "frente de color" };
  if (piece.role === "back") return { color: project.colorPlan.back, reason: "fondo" };

  if (piece.role === "left-side" || piece.role === "right-side") {
    const side = piece.role === "left-side" ? "left" : "right";
    const visibility = getSideVisibility(group, moduleIndex, side);
    if (visibility.visible) return { color: visibleExteriorColor(project), reason: visibility.reason };
    return { color: interiorColor(project), reason: visibility.reason };
  }

  if (piece.role === "front-edge") return { color: frontColor(project), reason: "tapacanto frontal" };

  return { color: interiorColor(project), reason: "interior" };
}
