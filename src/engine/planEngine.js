import { BOARD } from "../domain.js";

const A4_VERTICAL = { width: 210, height: 297 };

export function generatePiecePlans(form, materials, edits = {}) {
  const placard = form?.placard || {};
  const pieces = ensureDividerPlanPieces(
    mergePlanPiecesByGeometry(expandPlanPieces([...(materials?.pieces || []), ...(materials?.backs || [])], placard)),
    placard
  )
    .filter(piece => isNumeric(piece.length) && isNumeric(piece.width))
    .map((piece, index) => {
      const id = makePlanId(piece, index);
      const base = {
        id,
        number: index + 1,
        title: piece.item,
        project: form?.furniture?.type || "Mueble",
        color: piece.color || "-",
        quantity: piece.quantity || 1,
        length: Number(piece.length),
        width: Number(piece.width),
        thickness: piece.item.toLowerCase().includes("fondo") ? 3 : BOARD.thickness,
        sheet: A4_VERTICAL,
        front: needsFrontMark(piece.item),
        kind: classifyPiece(piece.item),
        sideRole: piece.sideRole || getSideRole(piece.item),
        floorTopRole: piece.floorTopRole || getFloorTopRole(piece.item),
        internalIndex: piece.internalIndex,
        sourceDividerId: piece.sourceDividerId
      };

      return {
        ...base,
        operations: applyOperationEdits(id, createOperations(base, placard), edits[id])
      };
    });

  return [
    createFrontPlan(form, placard),
    ...pieces
  ];
}

function mergePlanPiecesByGeometry(pieces) {
  const map = new Map();
  for (const piece of pieces) {
    const key = [
      piece.item,
      Number(piece.length || 0),
      Number(piece.width || 0),
      piece.sideRole || "",
      piece.floorTopRole || "",
      piece.internalIndex || "",
      piece.sourceDividerId || ""
    ].join("|");
    const existing = map.get(key);
    if (!existing) {
      map.set(key, { ...piece, quantity: Number(piece.quantity || 1) });
      continue;
    }
    existing.quantity += Number(piece.quantity || 1);
    if (existing.color !== piece.color) existing.color = "Varios";
  }
  return Array.from(map.values());
}

function expandPlanPieces(pieces, placard = {}) {
  return pieces.flatMap(piece => {
    const item = String(piece.item || "").toLowerCase();
    const quantity = Number(piece.quantity || 1);
    if (item === "lateral terminal" && quantity >= 2) {
      return [
        { ...piece, item: "Lateral terminal izquierdo", quantity: 1, sideRole: "left" },
        { ...piece, item: "Lateral terminal derecho", quantity: 1, sideRole: "right" }
      ];
    }
    if (item === "lateral interno" && quantity > 1) {
      return Array.from({ length: quantity }, (_, index) => [
        {
          ...piece,
          item: `Lateral interno ${index + 1} - lado A`,
          quantity: 1,
          sideRole: "internal-left",
          internalIndex: index + 1
        },
        {
          ...piece,
          item: `Lateral interno ${index + 1} - lado B`,
          quantity: 1,
          sideRole: "internal-right",
          internalIndex: index + 1
        }
      ]).flat();
    }
    if (item === "lateral interno") {
      const index = Number(piece.internalIndex || 1);
      return [
        { ...piece, item: `${piece.item} - lado A`, sideRole: "internal-left", internalIndex: index },
        { ...piece, item: `${piece.item} - lado B`, sideRole: "internal-right", internalIndex: index }
      ];
    }
    if (item === "lateral interno division celda") {
      const dividers = getDividerPiecesFromPlacard(placard);
      if (!dividers.length) return [piece];
      return dividers.flatMap((divider, index) => [
        { ...piece, item: `Lateral divisor ${index + 1} - lado A`, quantity: 1, sideRole: "divider-left", sourceDividerId: divider.id },
        { ...piece, item: `Lateral divisor ${index + 1} - lado B`, quantity: 1, sideRole: "divider-right", sourceDividerId: divider.id }
      ]);
    }
    if (item === "piso/techo" || item === "piso / techo") {
      return [
        { ...piece, item: "Piso", quantity: 1, floorTopRole: "floor" },
        { ...piece, item: "Techo", quantity: 1, floorTopRole: "top" }
      ];
    }
    return [piece];
  });
}

function ensureDividerPlanPieces(pieces, placard = {}) {
  const dividers = getDividerPiecesFromPlacard(placard);
  if (!dividers.length) return pieces;

  const existingDividerIds = new Set(
    pieces
      .filter(piece => String(piece.item || "").toLowerCase().includes("lateral divisor"))
      .map(piece => piece.sourceDividerId)
      .filter(Boolean)
  );
  const depth = getPlacardDepthRules(placard);
  const missing = dividers
    .filter(divider => !existingDividerIds.has(divider.id))
    .flatMap((divider, index) => {
      const height = Math.max(1, Math.floor(Number(divider.yBottom || 0) - Number(divider.yTop || 0)));
      const width = depth.organizerSide;
      const color = placard.pieceColors?.[divider.id] || "Blanco - Aglomerado 18mm";
      return [
        { item: `Lateral divisor ${index + 1} - lado A`, quantity: 1, length: height, width, color, sideRole: "divider-left", sourceDividerId: divider.id },
        { item: `Lateral divisor ${index + 1} - lado B`, quantity: 1, length: height, width, color, sideRole: "divider-right", sourceDividerId: divider.id }
      ];
    });

  return [...pieces, ...missing];
}

function createFrontPlan(form, placard) {
  const length = Number(placard.width || 1);
  const width = Number(placard.height || 1);
  return {
    id: "plano-frontal-mueble",
    number: 0,
    title: "Plano frontal del mueble",
    project: form?.furniture?.type || "Mueble",
    color: "-",
    quantity: 1,
    length,
    width,
    thickness: BOARD.thickness,
    sheet: length > width ? { width: 297, height: 210 } : A4_VERTICAL,
    front: false,
    kind: "front-plan",
    cells: (placard.cells || []).map(cell => ({
      id: cell.id,
      width: Number(cell.width || 1),
      shelves: cell.shelves || [],
      drawers: cell.drawers || [],
      percheros: cell.percheros || [],
      organizers: cell.organizers || [],
      shoeShelves: cell.shoeShelves || [],
      pulloutShelves: cell.pulloutShelves || []
    })),
    operations: []
  };
}

function createOperations(plan, placard) {
  if (plan.kind === "side" && isTerminalSide(plan.title)) {
    return createTerminalSideOperations(plan, placard);
  }
  if (plan.kind === "side" && isInternalSide(plan.title)) {
    return createInternalSideOperations(plan, placard);
  }
  if (plan.kind === "side" && isDividerSide(plan.title)) {
    return createDividerSideOperations(plan, placard);
  }
  if (plan.kind === "floor-top") {
    return createFloorTopOperations(plan, placard);
  }
  if (plan.kind === "shelf") {
    return createShelfOperations(plan);
  }
  if (plan.kind === "drawer-side") {
    return createDrawerSideOperations(plan);
  }

  // Las demas reglas se van agregando pieza por pieza, revisadas desde la vista de planos.
  return [];
}

function createTerminalSideOperations(plan, placard) {
  const depth = getPlacardDepthRules(placard);
  const holes = [];
  const cells = terminalSideCells(plan, placard);
  const sideRole = plan.sideRole || getSideRole(plan.title);
  addFifteenMmCornerHoles(holes, plan, "Terminal");

  for (const cell of cells) {
    for (const shelf of cell.shelves || []) {
      if (!pieceTouchesPlanSide(shelf, cell, sideRole)) continue;
      const label = shelf.role === "baulera" ? "Piso baulera" : "Estante";
      addSideShelfHoles(holes, label, shelf.id, shelf.y, depth.internalShelf, placard);
    }

    for (const shelf of cell.shoeShelves || []) {
      if (!pieceTouchesPlanSide(shelf, cell, sideRole)) continue;
      addSideShoeShelfHoles(holes, "Estante botinero", shelf.id, shelf.y, depth.internalShelf, shelf.angle || 15, placard);
    }

    for (const shelf of cell.pulloutShelves || []) {
      if (!pieceTouchesPlanSide(shelf, cell, sideRole)) continue;
      addSideShelfHoles(holes, "Estante extraible", shelf.id, shelf.y, depth.internalShelf, placard);
      addSideGuideLine(holes, `${shelf.id}-guia`, shelf.y, depth.drawer, "Guia extraible", placard);
    }

    for (const drawer of cell.drawers || []) {
      if (!pieceTouchesPlanSide(drawer, cell, sideRole)) continue;
      addSideShelfHoles(holes, "Techo cajonera", `${drawer.id}-techo`, drawer.y, depth.internalShelf, placard);
      if (isFloatingDrawer(drawer, placard)) {
        addSideShelfHoles(holes, "Piso cajonera", `${drawer.id}-piso`, Number(drawer.y || 0) + Number(drawer.height || 0), depth.internalShelf, placard);
      }
      addDrawerGuideLines(holes, drawer, depth.drawer, placard);
    }

    for (const perchero of cell.percheros || []) {
      if (pieceTouchesPlanSide(perchero, cell, sideRole)) {
        addSidePercheroHoles(holes, perchero, depth.internalBase, placard);
      }
    }

    for (const organizer of cell.organizers || []) {
      if (organizer.dividerOnly) continue;
      if (!pieceTouchesPlanSide(organizer, cell, sideRole)) continue;
      const top = Number(organizer.yTop || 0);
      const bottom = Number(organizer.yBottom || 0);
      const rows = Math.max(1, Number(organizer.shelves ?? 1) + 1);
      addSideShelfHoles(holes, "Piso/techo ordenador", `${organizer.id}-top`, top, depth.organizerShelf, placard);
      addSideShelfHoles(holes, "Piso/techo ordenador", `${organizer.id}-bottom`, bottom, depth.organizerShelf, placard);
      for (let row = 1; row < rows; row++) {
        const y = top + ((bottom - top) / rows) * row;
        addSideShelfHoles(holes, "Estante ordenador", `${organizer.id}-estante-${row}`, y, depth.organizerShelf, placard);
      }
    }
  }

  return filterPlanOperations(holes, plan);
}

function createInternalSideOperations(plan, placard) {
  const depth = getPlacardDepthRules(placard);
  const holes = [];
  const cells = internalSideCells(plan, placard);
  const sideRole = plan.sideRole || getSideRole(plan.title);
  const sideLabel = sideRole === "internal-left" ? "Lado A lateral interno" : "Lado B lateral interno";
  if (sideRole === "internal-left") addFifteenMmCornerHoles(holes, plan, sideLabel);

  for (const cell of cells) {
    for (const shelf of cell.shelves || []) {
      if (!pieceTouchesPlanSide(shelf, cell, sideRole)) continue;
      const label = shelf.role === "baulera" ? "Piso baulera" : "Estante";
      addSideShelfHoles(holes, label, shelf.id, shelf.y, depth.internalShelf, placard);
    }
    for (const shelf of cell.shoeShelves || []) {
      if (!pieceTouchesPlanSide(shelf, cell, sideRole)) continue;
      addSideShoeShelfHoles(holes, "Estante botinero", shelf.id, shelf.y, depth.internalShelf, shelf.angle || 15, placard);
    }
    for (const shelf of cell.pulloutShelves || []) {
      if (!pieceTouchesPlanSide(shelf, cell, sideRole)) continue;
      addSideShelfHoles(holes, "Estante extraible", shelf.id, shelf.y, depth.internalShelf, placard);
      addSideGuideLine(holes, `${shelf.id}-guia`, shelf.y, depth.drawer, "Guia extraible", placard);
    }
    for (const drawer of cell.drawers || []) {
      if (!pieceTouchesPlanSide(drawer, cell, sideRole)) continue;
      addSideShelfHoles(holes, "Techo cajonera", `${drawer.id}-techo`, drawer.y, depth.internalShelf, placard);
      if (isFloatingDrawer(drawer, placard)) {
        addSideShelfHoles(holes, "Piso cajonera", `${drawer.id}-piso`, Number(drawer.y || 0) + Number(drawer.height || 0), depth.internalShelf, placard);
      }
      addDrawerGuideLines(holes, drawer, depth.drawer, placard);
    }
    for (const perchero of cell.percheros || []) {
      if (pieceTouchesPlanSide(perchero, cell, sideRole)) {
        addSidePercheroHoles(holes, perchero, depth.internalBase, placard);
      }
    }
    for (const organizer of cell.organizers || []) {
      if (organizer.dividerOnly) continue;
      if (!pieceTouchesPlanSide(organizer, cell, sideRole)) continue;
      const top = Number(organizer.yTop || 0);
      const bottom = Number(organizer.yBottom || 0);
      const rows = Math.max(1, Number(organizer.shelves ?? 1) + 1);
      addSideShelfHoles(holes, "Piso/techo ordenador", `${organizer.id}-top`, top, depth.organizerShelf, placard);
      addSideShelfHoles(holes, "Piso/techo ordenador", `${organizer.id}-bottom`, bottom, depth.organizerShelf, placard);
      for (let row = 1; row < rows; row++) {
        addSideShelfHoles(holes, "Estante ordenador", `${organizer.id}-estante-${row}`, top + ((bottom - top) / rows) * row, depth.organizerShelf, placard);
      }
    }
  }

  return filterPlanOperations(holes, plan);
}

function createDividerSideOperations(plan, placard) {
  const depth = getPlacardDepthRules(placard);
  const holes = [];
  const match = findDividerPlanContext(plan, placard);
  if (!match) return holes;
  const { cell, divider, sideRole } = match;
  if (sideRole === "divider-left") {
    addFifteenMmCornerHoles(holes, plan, "Lado A lateral divisor");
  }

  for (const shelf of cell.shelves || []) {
    if (!pieceTouchesPlanSide(shelf, cell, sideRole, divider)) continue;
    const label = shelf.role === "baulera" ? "Piso baulera" : "Estante";
    addSideShelfHoles(holes, label, shelf.id, shelf.y, depth.internalShelf, placard);
  }
  for (const shelf of cell.shoeShelves || []) {
    if (!pieceTouchesPlanSide(shelf, cell, sideRole, divider)) continue;
    addSideShoeShelfHoles(holes, "Estante botinero", shelf.id, shelf.y, depth.internalShelf, shelf.angle || 15, placard);
  }
  for (const shelf of cell.pulloutShelves || []) {
    if (!pieceTouchesPlanSide(shelf, cell, sideRole, divider)) continue;
    addSideShelfHoles(holes, "Estante extraible", shelf.id, shelf.y, depth.internalShelf, placard);
    addSideGuideLine(holes, `${shelf.id}-guia`, shelf.y, depth.drawer, "Guia extraible", placard);
  }
  for (const drawer of cell.drawers || []) {
    if (!pieceTouchesPlanSide(drawer, cell, sideRole, divider)) continue;
    addSideShelfHoles(holes, "Techo cajonera", `${drawer.id}-techo`, drawer.y, depth.internalShelf, placard);
    if (isFloatingDrawer(drawer, placard)) {
      addSideShelfHoles(holes, "Piso cajonera", `${drawer.id}-piso`, Number(drawer.y || 0) + Number(drawer.height || 0), depth.internalShelf, placard);
    }
    addDrawerGuideLines(holes, drawer, depth.drawer, placard);
  }
  for (const perchero of cell.percheros || []) {
    if (pieceTouchesPlanSide(perchero, cell, sideRole, divider)) {
      addSidePercheroHoles(holes, perchero, depth.internalBase, placard);
    }
  }
  for (const organizer of cell.organizers || []) {
    if (organizer.dividerOnly) continue;
    if (!pieceTouchesPlanSide(organizer, cell, sideRole, divider)) continue;
    const top = Number(organizer.yTop || 0);
    const bottom = Number(organizer.yBottom || 0);
    const rows = Math.max(1, Number(organizer.shelves ?? 1) + 1);
    addSideShelfHoles(holes, "Piso/techo ordenador", `${organizer.id}-top`, top, depth.organizerShelf, placard);
    addSideShelfHoles(holes, "Piso/techo ordenador", `${organizer.id}-bottom`, bottom, depth.organizerShelf, placard);
    for (let row = 1; row < rows; row++) {
      addSideShelfHoles(holes, "Estante ordenador", `${organizer.id}-estante-${row}`, top + ((bottom - top) / rows) * row, depth.organizerShelf, placard);
    }
  }

  return filterPlanOperations(holes, plan);
}

function terminalSideCells(plan, placard = {}) {
  const cells = placard.cells || [];
  if (!cells.length) return [];
  const role = plan.sideRole || getSideRole(plan.title);
  if (role === "left") return [cells[0]];
  if (role === "right") return [cells[cells.length - 1]];
  return cells;
}

function internalSideCells(plan, placard = {}) {
  const cells = placard.cells || [];
  if (!cells.length) return [];
  const index = Number(plan.internalIndex || extractInternalIndex(plan.title) || 1);
  const cellIndex = (plan.sideRole || "").includes("left") ? index - 1 : index;
  return [cells[Math.min(cells.length - 1, Math.max(0, cellIndex))]].filter(Boolean);
}

function addFifteenMmCornerHoles(holes, plan, label) {
  const depth = Number(plan.width || 0);
  const height = Number(plan.length || 0);
  if (depth <= 100 || height <= 70) return;
  holes.push(makeHole(`${label}-sup-fondo`, 50, height - 35, 15, label));
  holes.push(makeHole(`${label}-sup-frente`, Math.max(50, depth - 50), height - 35, 15, label));
  holes.push(makeHole(`${label}-inf-fondo`, 50, 35, 15, label));
  holes.push(makeHole(`${label}-inf-frente`, Math.max(50, depth - 50), 35, 15, label));
}

function addSideShelfHoles(holes, label, id, yFromTop, pieceDepth, placard) {
  if (!isNumeric(yFromTop)) return;
  const height = getHeightFromFloor(yFromTop, placard) + 7;
  const depth = Math.max(56, Number(pieceDepth || 1));
  holes.push(makeHole(`${id}-fondo`, 28, height, 5, label));
  holes.push(makeHole(`${id}-frente`, Math.max(28, depth - 28), height, 5, label));
}

function addSideShoeShelfHoles(holes, label, id, yFromTop, pieceDepth, angle, placard) {
  if (!isNumeric(yFromTop)) return;
  const degrees = Number(angle || 15);
  const depth = Math.max(56, Number(pieceDepth || 1));
  const bevelOffset = Math.tan((degrees * Math.PI) / 180) * BOARD.thickness;
  const backX = Math.max(1, 28 - bevelOffset);
  const frontX = Math.min(depth - 1, Math.max(28, depth - 28 + bevelOffset));
  const run = Math.max(1, frontX - backX);
  const drop = Math.tan((degrees * Math.PI) / 180) * run;
  const backHeight = getHeightFromFloor(yFromTop, placard) + 7;
  const frontHeight = Math.max(0, backHeight - drop);
  holes.push(makeHole(`${id}-botinero-fondo`, backX, backHeight, 5, label));
  holes.push(makeHole(`${id}-botinero-frente`, frontX, frontHeight, 5, label));
}

function addSidePercheroHoles(holes, perchero, usefulDepth, placard) {
  const x = Math.round(Math.max(1, Number(usefulDepth || 1)) / 2);
  const yFromTop = Number(perchero.y || 0);
  holes.push(makeHole(`${perchero.id}-perchero-1`, x, getHeightFromFloor(yFromTop + 10, placard), 2, "Perchero"));
  holes.push(makeHole(`${perchero.id}-perchero-2`, x, getHeightFromFloor(yFromTop + 20, placard), 2, "Perchero", { hideDiameterLabel: true }));
}

function addSideGuideLine(holes, id, yFromTop, pieceDepth, label, placard) {
  const y = getHeightFromFloor(yFromTop, placard) + Math.round(BOARD.thickness / 2);
  const depth = Math.max(1, Number(pieceDepth || 1));
  const guideLength = chooseGuideLength(depth);
  cabinetGuideFrontOffsets(guideLength).forEach((frontOffset, index) => {
    const x = depth - frontOffset;
    if (x <= 0 || x > depth) return;
    holes.push(makeHole(`${id}-perforacion-${index + 1}`, x, y, 2, label, {
      hideDiameterLabel: index > 0
    }));
  });
}

function addDrawerGuideLines(holes, drawer, pieceDepth, placard) {
  const fronts = drawer.fronts?.length ? drawer.fronts : makeDrawerFronts(Number(drawer.small || 0), Number(drawer.large || 0));
  let cursor = Number(drawer.y || 0);
  for (const front of fronts) {
    const centerFromTop = cursor + Number(front.height || 0) / 2;
    addSideGuideLine(holes, `${drawer.id}-${front.id}-guia`, centerFromTop, pieceDepth, "Guia cajon", placard);
    cursor += Number(front.height || 0) + 3;
  }
}

function pieceTouchesPlanSide(piece, cell, sideRole, divider = null) {
  const cellWidth = Number(cell.width || 0);
  const start = piece.xStart === undefined ? 0 : Number(piece.xStart || 0);
  const width = piece.xWidth === undefined ? cellWidth : Number(piece.xWidth || 0);
  const end = start + width;
  if (sideRole === "left" || sideRole === "internal-right") return start <= 2;
  if (sideRole === "right" || sideRole === "internal-left") return end >= cellWidth - 2;
  if (sideRole === "divider-left" || sideRole === "divider-right") {
    if (piece.xStart === undefined && piece.xWidth === undefined) return false;
    const dividerX = getDividerX(divider, cell);
    const center = start + width / 2;
    if (sideRole === "divider-left") return center < dividerX;
    return center > dividerX;
  }
  return true;
}

function findDividerPlanContext(plan, placard = {}) {
  const id = String(plan.sourceDividerId || "");
  for (const cell of placard.cells || []) {
    const divider = (cell.organizers || []).find(item => item.dividerOnly && item.id === id);
    if (divider) return { cell, divider, sideRole: plan.sideRole };
  }
  return null;
}

function getDividerX(divider, cell) {
  const cellWidth = Number(cell.width || 0);
  const xStart = Number(divider?.xStart || 0);
  const xWidth = divider?.xWidth === undefined ? cellWidth : Number(divider.xWidth || 0);
  const splitRatio = Math.max(.18, Math.min(.82, Number(divider?.splitRatio || .5)));
  return xStart + xWidth * splitRatio;
}

function getPlacardDepthRules(placard = {}) {
  const totalDepth = Number(placard.depth || 600);
  const internalBase = Math.max(1, totalDepth - (placard.doors === "corredizas" ? 100 : 0));
  return {
    internalBase,
    internalShelf: Math.max(1, internalBase - 2),
    drawer: Math.max(1, internalBase - 50),
    drawerBack: Math.max(1, internalBase - 74),
    organizerSide: Math.max(1, internalBase - 2),
    organizerShelf: Math.max(1, internalBase - 4)
  };
}

function getBauleraHeightFromFloor(placard = {}) {
  return getHeightFromFloor(findBauleraYFromTop(placard), placard);
}

function getHeightFromFloor(yFromTop, placard = {}) {
  const usefulHeight = getUsefulPlacardHeight(placard);
  const floorTop = BOARD.thickness;
  return Math.max(0, Math.round(usefulHeight - floorTop - Number(yFromTop || 0)));
}

function isFloatingDrawer(drawer, placard = {}) {
  return Number(drawer.y || 0) + Number(drawer.height || 0) < getUsefulPlacardHeight(placard) - BOARD.thickness - 2;
}

function dedupeHoles(holes) {
  const seen = new Set();
  return holes.filter(hole => {
    if (hole.type !== "hole") {
      const key = `${hole.type}-${hole.id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }
    const key = `${hole.x}-${hole.y}-${hole.diameter}-${hole.label}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function filterPlanOperations(operations, plan) {
  return dedupeHoles(operations).filter(operation => {
    if (operation.type !== "hole") return true;
    return (
      operation.x >= 0 &&
      operation.x <= Number(plan.width || 0) &&
      operation.y >= 0 &&
      operation.y <= Number(plan.length || 0)
    );
  });
}

function findBauleraYFromTop(placard = {}) {
  for (const cell of placard.cells || []) {
    const shelf = (cell.shelves || []).find(item => item.role === "baulera");
    if (shelf && isNumeric(shelf.y)) return Number(shelf.y);
  }
  return 400;
}

function getUsefulPlacardHeight(placard = {}) {
  return Math.max(1, Number(placard.height || 1) - (placard.ajuste ? 80 : 0) - (placard.banquina ? 100 : 0));
}

function isTerminalSide(title) {
  return String(title || "").toLowerCase().includes("lateral terminal");
}

function isInternalSide(title) {
  return String(title || "").toLowerCase().includes("lateral interno");
}

function isDividerSide(title) {
  return String(title || "").toLowerCase().includes("lateral divisor");
}

function getSideRole(title) {
  const name = String(title || "").toLowerCase();
  if (name.includes("izquierdo")) return "left";
  if (name.includes("derecho")) return "right";
  return "";
}

function extractInternalIndex(title) {
  const match = String(title || "").match(/lateral interno\s+(\d+)/i);
  return match ? Number(match[1]) : 1;
}

function createSideOperations(plan) {
  const levels = proportionalLevels(plan.length, [0.22, 0.42, 0.62, 0.82]);
  const holes = [];

  ["A", "B"].forEach(side => {
    levels.forEach(level => {
      holes.push(makeHole(`lado-${side}-${level}-fondo`, 28, level + 7, 5, `Lado ${side}`));
      holes.push(makeHole(`lado-${side}-${level}-frente`, Math.max(28, plan.width - 28), level + 7, 5, `Lado ${side}`));
    });
  });

  const percheroY = Math.max(90, Math.min(plan.length - 80, 460));
  holes.push(makeHole("perchero-1", Math.round(plan.width / 2), percheroY, 2, "Perchero"));
  holes.push(makeHole("perchero-2", Math.round(plan.width / 2), percheroY + 25, 2, "Perchero"));

  return holes;
}

function createFloorTopOperations(plan, placard) {
  const isTop = plan.floorTopRole === "top" || String(plan.title || "").toLowerCase() === "techo";
  const linePositions = getFloorTopLateralLines(plan, placard, { includeDividers: !isTop });
  const corrimientoFrente = placard?.doors === "corredizas" ? 100 : 0;

  function depthPositionsForLine(line) {
    const frontOffset = line.internal ? corrimientoFrente : 0;
    return [
      { x: 50 + frontOffset, diameter: 5, label: "Minifix lateral" },
      { x: Math.max(1, plan.width - 50), diameter: 5, label: "Minifix lateral" },
      { x: 20 + frontOffset, diameter: 8, label: "Tarugo lateral" },
      { x: 150 + frontOffset, diameter: 8, label: "Tarugo lateral" },
      { x: Math.max(1, plan.width - 100), diameter: 8, label: "Tarugo lateral" }
    ];
  }

  return linePositions.flatMap((line, lineIndex) => depthPositionsForLine(line).map((point, pointIndex) => {
    const x = isTop ? Math.max(1, Number(plan.width || 1) - point.x) : point.x;
    const y = isTop ? Math.max(1, Number(plan.length || 1) - line.y) : line.y;
    return makeHole(`linea-${lineIndex}-${pointIndex}`, x, y, point.diameter, point.label, {
      hideDiameterLabel: lineIndex > 0
    });
  }));
}

function getFloorTopLateralLines(plan, placard = {}, options = {}) {
  const cells = placard.cells || [];
  const thickness = BOARD.thickness;
  const includeDividers = options.includeDividers !== false;
  const lines = [{ y: Math.round(thickness / 2), internal: false }];
  let innerCellStart = thickness;

  cells.forEach((cell, index) => {
    const cellWidth = Number(cell.width || 0);
    if (includeDividers) {
      for (const divider of cell.organizers || []) {
        if (!divider.dividerOnly) continue;
        const xStart = Number(divider.xStart || 0);
        const xWidth = divider.xWidth === undefined ? cellWidth : Number(divider.xWidth || 0);
        const splitRatio = Math.max(.18, Math.min(.82, Number(divider.splitRatio || .5)));
        lines.push({ y: Math.round(innerCellStart + xStart + xWidth * splitRatio), internal: true, divider: true });
      }
    }

    innerCellStart += cellWidth;
    if (index < cells.length - 1) {
      lines.push({ y: Math.round(innerCellStart + thickness / 2), internal: true });
      innerCellStart += thickness;
    }
  });

  lines.push({ y: Math.max(1, Math.round(Number(plan.length || 1) - thickness / 2)), internal: false });
  return lines
    .filter(line => line.y >= 0 && line.y <= Number(plan.length || 0))
    .sort((a, b) => a.y - b.y);
}

function createShelfOperations(plan) {
  const name = String(plan.title || "").toLowerCase();
  if (name.includes("frente estante extraible") || name.includes("trasera estante extraible") || name.includes("frente estante botinero")) {
    return createSpecialShelfFrontOperations(plan);
  }
  if (name.includes("estante extraible")) return createPulloutShelfOperations(plan);
  if (name.includes("estante botinero")) return createShoeShelfOperations(plan);
  return [
    makeHole("izq-fondo", 9, 28, 20, "Estante"),
    makeHole("izq-frente", 9, Math.max(28, plan.width - 28), 20, "Estante"),
    makeHole("der-fondo", Math.max(9, plan.length - 9), 28, 20, "Estante"),
    makeHole("der-frente", Math.max(9, plan.length - 9), Math.max(28, plan.width - 28), 20, "Estante")
  ];
}

function createShoeShelfOperations(plan) {
  const center = Math.round(Number(plan.length || 1) / 2);
  const right = Math.max(50, Number(plan.length || 1) - 50);
  const front = Math.max(35, Number(plan.width || 1) - 35);
  return [
    ...createShelfOperations({ ...plan, title: "Estante" }),
    makeHole("botinero-izq-frente", 50, front, 15, "Botinero"),
    makeHole("botinero-centro-frente", center, front, 15, "Botinero"),
    makeHole("botinero-der-frente", right, front, 15, "Botinero")
  ];
}

function createPulloutShelfOperations(plan) {
  const center = Math.round(Number(plan.length || 1) / 2);
  const right = Math.max(50, Number(plan.length || 1) - 50);
  const front = Math.max(35, Number(plan.width || 1) - 35);
  return [
    makeHole("izq-fondo", 35, 35, 15, "Estante extraible"),
    makeHole("centro-fondo", center, 35, 15, "Estante extraible"),
    makeHole("der-fondo", right, 35, 15, "Estante extraible"),
    makeHole("izq-frente", 35, front, 15, "Estante extraible"),
    makeHole("centro-frente", center, front, 15, "Estante extraible"),
    makeHole("der-frente", right, front, 15, "Estante extraible")
  ];
}

function createSpecialShelfFrontOperations(plan) {
  const center = Math.round(Number(plan.length || 1) / 2);
  const right = Math.max(50, Number(plan.length || 1) - 50);
  const y = Math.min(9, Number(plan.width || 1));
  return [
    makeHole("izq-abajo", 50, y, 5, "Frente/trasera estante"),
    makeHole("centro-abajo", center, y, 5, "Frente/trasera estante"),
    makeHole("der-abajo", right, y, 5, "Frente/trasera estante")
  ];
}

function createDrawerSideOperations(plan) {
  const depth = Math.max(1, Number(plan.width || 1));
  const height = Math.max(1, Number(plan.length || 1));
  const y = Math.round(height / 2);
  const guideLength = chooseGuideLength(depth);
  return drawerGuideFrontOffsets(guideLength)
    .map((frontOffset, index) => makeHole(`guia-cajon-${index + 1}`, depth - frontOffset, y, 2, "Guia lateral cajon", {
      hideDiameterLabel: index > 0
    }))
    .filter(operation => operation.x > 0 && operation.x <= depth);
}

function applyOperationEdits(planId, operations, editMap = {}) {
  const deletedOperations = Array.isArray(editMap.__deletedOperations) ? editMap.__deletedOperations : [];
  const editedOperations = operations
    .filter(operation => !deletedOperations.includes(operation.id))
    .map(operation => {
      const edited = editMap[operation.id];
      if (!edited) return operation;
      return { ...operation, ...edited };
    });
  const manualOperations = Array.isArray(editMap.__manualOperations)
    ? editMap.__manualOperations
      .filter(operation => !deletedOperations.includes(operation.id))
      .map(operation => ({ ...operation, ...(editMap[operation.id] || {}) }))
    : [];
  return [...editedOperations, ...manualOperations];
}

function makeHole(id, x, y, diameter, label, extra = {}) {
  return { id, type: "hole", x: Math.round(x), y: Math.round(y), diameter, label, ...extra };
}

function chooseGuideLength(depth) {
  const sizes = [300, 350, 400, 450, 500, 550, 600];
  const useful = Number(depth || 0);
  return sizes.filter(size => size <= useful + 20).pop() || sizes[0];
}

function cabinetGuideFrontOffsets(guideLength) {
  const all = [55, 183, 245, 279, 343, 375, 407, 471];
  const map = {
    300: [0, 1],
    350: [0, 1, 2],
    400: [0, 1, 3],
    450: [0, 1, 3, 4],
    500: [0, 1, 3, 5],
    550: [0, 1, 3, 6],
    600: [0, 1, 3, 6]
  };
  return keepFirstAndLast((map[guideLength] || map[300]).map(index => all[index]));
}

function drawerGuideFrontOffsets(guideLength) {
  const all = [28, 124, 220, 252, 284, 316, 380, 412];
  if (guideLength === 300 || guideLength === 350) return keepFirstAndLast([all[0], all[1], all[3]]);
  return keepFirstAndLast(all.filter(offset => offset <= guideLength - 18));
}

function keepFirstAndLast(values) {
  const clean = [...new Set(values.filter(value => Number.isFinite(Number(value))))];
  if (clean.length <= 2) return clean;
  return [clean[0], clean[clean.length - 1]];
}

function makeDrawerFronts(small, large) {
  return [
    ...Array.from({ length: Number(small || 0) }).map((_, index) => ({ id: `frente-chico-${index}`, type: "small", height: 150 })),
    ...Array.from({ length: Number(large || 0) }).map((_, index) => ({ id: `frente-grande-${index}`, type: "large", height: 300 }))
  ];
}

function getDividerPiecesFromPlacard(placard = {}) {
  return (placard.cells || []).flatMap(cell => (
    (cell.organizers || [])
      .filter(piece => piece.dividerOnly)
      .map(piece => ({ ...piece, cellId: cell.id }))
  ));
}

function proportionalLevels(length, factors) {
  return factors.map(factor => Math.round(Number(length || 1) * factor));
}

function classifyPiece(item) {
  const name = String(item || "").toLowerCase();
  if (name.includes("lateral cajon")) return "drawer-side";
  if (name.includes("lateral") && !name.includes("cajon")) return "side";
  if (name.includes("piso/techo") || name.includes("piso / techo") || name === "piso" || name === "techo") return "floor-top";
  if (name.includes("estante")) return "shelf";
  if (name.includes("caño") || name.includes("cano")) return "perchero";
  return "piece";
}

function getFloorTopRole(item) {
  const name = String(item || "").toLowerCase();
  if (name === "techo") return "top";
  if (name === "piso") return "floor";
  return "";
}

function needsFrontMark(item) {
  const name = String(item || "").toLowerCase();
  return name.includes("puerta") || name.includes("frente") || name.includes("estante") || name.includes("lateral") || name.includes("piso") || name.includes("techo");
}

function isNumeric(value) {
  return Number.isFinite(Number(value));
}

function makePlanId(piece, index) {
  return `${index}-${piece.key || `${piece.item}-${piece.length}-${piece.width}`}`.replace(/[^a-z0-9_-]+/gi, "-");
}
