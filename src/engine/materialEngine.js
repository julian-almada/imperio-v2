import { BOARD } from "../domain.js";
import { fittingGuideLength } from "./mountingHardware.js";
import { splitKitchenDoorModule } from "./kitchenDoors.js";
import { wardrobeMemberForm, wardrobeMembers } from "./wardrobeAssembly.js";

const DEFAULT_COLOR = "Blanco - Aglomerado 18mm";
const FRONT_HEIGHT_SPECIAL = 50;

// Calcula materiales desde el formulario actual de la app.
export function calculateMaterialsFromForm(form) {
  const groups = createMaterialGroups();
  const type = form?.selectedFurnitureType || "";

  if (type === "placard") {
    calculatePlacardMaterials(form.placard, groups);
  } else if (type) {
    calculateCabinetMaterials(form, groups);
  }

  addEdgeBanding(groups);
  for (const member of wardrobeMembers(form)) {
    const materials = calculateMaterialsFromForm(wardrobeMemberForm(form, member));
    for (const key of Object.keys(groups)) {
      for (const row of materials[key]) {
        const previous = groups[key].find(item => item.key === row.key);
        if (previous) previous.quantity += row.quantity;
        else groups[key].push({ ...row });
      }
    }
  }

  return {
    ...groups,
    totals: {
      pieces: sumQuantities(groups.pieces),
      backs: sumQuantities(groups.backs),
      hardware: sumQuantities(groups.hardware),
      edgeBandingMm: groups.edgeBanding.reduce((sum, item) => sum + Number(item.quantity || 0), 0)
    }
  };
}

function createMaterialGroups() {
  return {
    pieces: [],
    backs: [],
    hardware: [],
    edgeBanding: []
  };
}

function calculatePlacardMaterials(rawPlacard = {}, groups) {
  const placard = normalizePlacardForMaterials(rawPlacard);
  const depth = placardDepthRules(placard);
  const usefulHeight = getUsefulPlacardHeight(placard);
  const lateralHeight = Math.max(1, Math.floor(usefulHeight - (BOARD.thickness * 2)));
  const structuralLaterals = placard.cells.length + 1;
  let lateralsWithMinifix = structuralLaterals;
  let shelfCountForRafix = 0;
  let totalPercheroLength = 0;

  addPairByColor(
    groups.pieces,
    "Lateral terminal",
    "Lateral terminal izquierdo",
    "Lateral terminal derecho",
    lateralHeight,
    placard.depth,
    pieceColor(placard, "lateral-terminal-izq"),
    pieceColor(placard, "lateral-terminal-der")
  );
  for (let index = 1; index < placard.cells.length; index++) {
    addPiece(groups.pieces, "Lateral interno", lateralHeight, depth.internalBase, 1, pieceColor(placard, `lateral-interno-${index}`));
  }
  addPairByColor(
    groups.pieces,
    "Piso / Techo",
    "Piso",
    "Techo",
    placard.width,
    placard.depth,
    pieceColor(placard, "piso"),
    pieceColor(placard, "techo")
  );

  placard.cells.forEach((cell, cellIndex) => {
    const cellWidth = Number(cell.width || 0);
    const hasTerminal = cellIndex === 0 || cellIndex === placard.cells.length - 1;

    cell.shelves.forEach(shelf => {
      const isBaulera = shelf.role === "baulera";
      addPiece(groups.pieces, isBaulera ? "Piso baulera" : "Estante", scopedWidth(cell, shelf), depth.internalShelf, 1, pieceColor(placard, shelf.id), {
        sourceCellId: cell.id,
        sourceCellIndex: cellIndex,
        sourceShelfId: shelf.id,
        sourceRole: shelf.role || "shelf"
      });
      shelfCountForRafix += 1;
    });

    cell.shoeShelves.forEach(shelf => {
      addPiece(groups.pieces, "Estante botinero", cellWidth, Math.max(1, depth.internalShelf - FRONT_HEIGHT_SPECIAL), 1, pieceColor(placard, shelf.id));
      addPiece(groups.pieces, "Frente estante botinero", cellWidth, FRONT_HEIGHT_SPECIAL, 1, pieceColor(placard, shelf.id));
      shelfCountForRafix += 1;
    });

    cell.pulloutShelves.forEach(shelf => {
      const pulloutWidth = Math.max(1, scopedWidth(cell, shelf) - 62);
      addPiece(groups.pieces, "Estante extraible", pulloutWidth, Math.max(1, depth.drawer - FRONT_HEIGHT_SPECIAL), 1, pieceColor(placard, shelf.id));
      addPiece(groups.pieces, "Frente estante extraible", scopedWidth(cell, shelf), FRONT_HEIGHT_SPECIAL, 1, pieceColor(placard, shelf.id));
      addPiece(groups.pieces, "Trasera estante extraible", pulloutWidth, FRONT_HEIGHT_SPECIAL, 1, pieceColor(placard, shelf.id));
      addHardware(groups, "Guias telescopicas / cierre suave", 1, fittingGuideLength(depth.drawer - FRONT_HEIGHT_SPECIAL) || "-");
      shelfCountForRafix += 1;
    });

    cell.organizers.forEach(organizer => {
      const organizerWidth = scopedWidth(cell, organizer);
      const organizerHeight = Math.max(1, Math.floor(Number(organizer.yBottom || 0) - Number(organizer.yTop || 0)));
      const columns = organizer.dividerOnly ? 2 : Math.max(2, Number(organizer.columns || (organizerWidth > 830 ? 3 : 2)));
      const verticals = organizer.dividerOnly ? 1 : Math.max(1, columns - 1);
      const rows = organizer.dividerOnly ? 0 : Math.max(1, Number(organizer.shelves ?? 1) + 1);
      const shelfWidth = Math.max(1, Math.floor((organizerWidth - (verticals * BOARD.thickness)) / columns));

      addPiece(groups.pieces, organizer.dividerOnly ? "Lateral interno division celda" : "Lateral ordenador", organizerHeight, depth.organizerSide, verticals, pieceColor(placard, organizer.id));
      lateralsWithMinifix += verticals;

      if (!organizer.dividerOnly) {
        addPiece(groups.pieces, "Estante ordenador", shelfWidth, depth.organizerShelf, rows * columns, pieceColor(placard, organizer.id));
        shelfCountForRafix += rows * columns;
      }
    });

    cell.drawers.forEach(drawer => {
      const drawerWidth = scopedWidth(cell, drawer);
      const fronts = drawer.fronts?.length ? drawer.fronts : makeDrawerFronts(drawer.small, drawer.large);
      const drawerTotal = fronts.length;
      const isFloating = Number(drawer.y || 0) + Number(drawer.height || 0) < usefulHeight - BOARD.thickness - 2;

      addPiece(groups.pieces, "Estante", drawerWidth, depth.internalShelf, 1, pieceColor(placard, drawer.id));
      shelfCountForRafix += 1;

      if (isFloating) {
        addPiece(groups.pieces, "Estante", drawerWidth, depth.internalShelf, 1, pieceColor(placard, drawer.id));
        shelfCountForRafix += 1;
      }

      fronts.forEach(front => {
        const isLarge = front.type === "large";
        const drawerBackWidth = Math.max(1, drawerWidth - 62);
        addPiece(groups.pieces, isLarge ? "Frente cajon grande" : "Frente cajon chico", Math.max(1, drawerWidth - 8), Number(front.height || (isLarge ? 300 : 150)), 1, pieceColor(placard, front.id || drawer.id));
        addPiece(groups.pieces, isLarge ? "Lateral cajon grande" : "Lateral cajon chico", isLarge ? 200 : 100, depth.drawer, 2, pieceColor(placard, drawer.id));
        addPiece(groups.pieces, "Trasera cajon", drawerBackWidth, isLarge ? 200 : 100, 2, pieceColor(placard, drawer.id));
        addPiece(groups.backs, "Fondo cajon 3mm", drawerBackWidth + 12, Math.max(1, depth.drawer - 25), 1, "Fondo 3mm");
      });

      addHardware(groups, "Guias telescopicas / cierre suave", drawerTotal, fittingGuideLength(depth.drawer) || "-");
    });

    cell.percheros.forEach(perchero => {
      const length = Math.max(1, scopedWidth(cell, perchero) - 10);
      addPiece(groups.pieces, "Caño oval perchero", length, "-", 1, "-");
      totalPercheroLength += length;
    });

    addPiece(groups.backs, "Fondo mueble 3mm", cellWidth + (hasTerminal ? 24 : 16), lateralHeight + 34, 1, "Fondo 3mm");
  });

  if (placard.banquina) {
    const plinthInset = 30;
    addPiece(groups.pieces, "Frente banquina", Math.max(1, placard.width - plinthInset), 80, 2, pieceColor(placard, "banquina"));
    addPiece(groups.pieces, "Lateral banquina", Math.max(1, placard.depth - plinthInset - 2 * BOARD.thickness), 80, structuralLaterals, pieceColor(placard, "banquina"));
  }

  if (placard.ajuste) {
    addPiece(groups.pieces, "Ajuste frontal", placard.width + 100, 100, 1, pieceColor(placard, "ajuste"));
    addPiece(groups.pieces, "Ajuste lateral", placard.depth + 100, 100, 1, pieceColor(placard, "ajuste"));
  }

  calculatePlacardDoors(placard, groups);

  addHardware(groups, "Minifix", lateralsWithMinifix * 4);
  addHardware(groups, "Rafix", shelfCountForRafix * 4);
  addHardware(groups, "Patin regulable", Math.max(1, Math.ceil(structuralLaterals / 5)));
  addHardware(groups, "Paquete tornillos 45mm", 1);
  addHardware(groups, "Paquete tornillos 30mm", 1);
  addHardware(groups, "Paquete tornillos 15mm", 1);
  addHardware(groups, "Cola 500gr", 1);
  addHardware(groups, "Paquetes de tarugos", 5);

  if (totalPercheroLength > 0) {
    addHardware(groups, "Caño oval 3mts", Math.ceil(totalPercheroLength / 3000));
  }
}

function calculatePlacardDoors(placard, groups) {
  if (placard.doors === "sin") return;

  if (placard.doors === "corredizas") {
    const doorCount = Math.max(1, Number(placard.doorCount || recommendSlidingDoors(placard.width)));
    const openingWidth = Math.max(1, Number(placard.width || 0) - BOARD.thickness * 2);
    const doorWidth = Math.floor((openingWidth / doorCount) - 26);
    const doorHeight = Math.floor(getUsefulPlacardHeight(placard) - (BOARD.thickness * 2) - 30);

    addPiece(groups.pieces, "Puerta corrediza", doorWidth, doorHeight, doorCount, pieceColor(placard, "puertas"));

    if (placard.width <= 2000) addHardware(groups, "Kit puertas corredizas 2mts", 1);
    else if (placard.width <= 3000) addHardware(groups, "Kit puertas corredizas 3mts", 1);
    else {
      addHardware(groups, "Kit puertas corredizas 2mts", 1);
      addHardware(groups, "Kit puertas corredizas 3mts", 1);
    }

    if (doorCount > 2) addHardware(groups, "Kit puerta corrediza adicional", doorCount - 2);
    return;
  }

  const usefulHeight = getUsefulPlacardHeight(placard);
  const doorHeight = Math.floor(usefulHeight - 8);
  const subtractHandle = placard.batienteHardware === "manijon" ? 30 : 0;

  placard.cells.forEach((cell, index) => {
    const hasTerminal = index === 0 || index === placard.cells.length - 1;
    const twoDoors = Number(cell.width || 0) > 563;

    if (!twoDoors) {
      const extra = hasTerminal ? 24 : 15;
      const swing = index === placard.cells.length - 1 ? "right" : "left";
      addPiece(groups.pieces, swing === "left" ? "Puerta batiente izquierda" : "Puerta batiente derecha", Math.floor(Number(cell.width || 0) + extra - subtractHandle - 1), doorHeight, 1, pieceColor(placard, "puertas"), {
        doorSwing: swing,
        sourceCellIndex: index,
        hingeSide: swing
      });
      addHardware(groups, hasTerminal ? "Bisagras codo 0" : "Bisagras codo 9", 5);
      addOpeningHardware(groups, placard.batienteHardware, doorHeight, 1);
      return;
    }

    const base = Number(cell.width || 0) / 2;
    addPiece(groups.pieces, "Puerta batiente izquierda", Math.floor(base + (hasTerminal ? 15 : 7) - subtractHandle - 1), doorHeight, 1, pieceColor(placard, "puertas"), {
      doorSwing: "left",
      sourceCellIndex: index,
      hingeSide: "left"
    });
    addPiece(groups.pieces, "Puerta batiente derecha", Math.floor(base + 7 - subtractHandle - 1), doorHeight, 1, pieceColor(placard, "puertas"), {
      doorSwing: "right",
      sourceCellIndex: index,
      hingeSide: "right"
    });
    addHardware(groups, hasTerminal ? "Bisagras codo 0" : "Bisagras codo 9", 5);
    addHardware(groups, "Bisagras codo 9", 5);
    addOpeningHardware(groups, placard.batienteHardware, doorHeight, 2);
  });
}

function addOpeningHardware(groups, type, measure, quantity) {
  if (type === "push") {
    addHardware(groups, "Sistema push", quantity);
    return;
  }
  if (type === "manijon") {
    addHardware(groups, "Manijon", quantity, measure);
    return;
  }
  addHardware(groups, "Manija", quantity);
}

function addEdgeBanding(groups) {
  const totals = new Map();

  groups.pieces.forEach(piece => {
    const amount = edgeBandingForPiece(piece);
    if (!amount) return;
    const color = piece.color && piece.color !== "-" ? piece.color : DEFAULT_COLOR;
    totals.set(color, (totals.get(color) || 0) + amount * Number(piece.quantity || 0));
  });

  totals.forEach((quantity, color) => {
    addRaw(groups.edgeBanding, { item: "Filo", length: "-", width: "-", quantity: Math.ceil(quantity), color, unit: "mm" });
  });
}

function edgeBandingForPiece(piece) {
  const item = String(piece.item || "").toLowerCase();
  const length = Number(piece.length);
  const width = Number(piece.width);
  if (!Number.isFinite(length) || !Number.isFinite(width)) return 0;
  if (item.includes("fondo") || item === "filo") return 0;

  if (item.includes("estante botinero") || item.includes("estante extraible")) return length * 2 + width * 2;
  if (item.includes("piso / techo") || item === "piso" || item === "techo") return length * 2 + width * 2;
  if (item.includes("lateral terminal")) return length * 2;
  if (item.includes("puerta") || item.includes("frente cajon") || item.includes("frente estante")) return length * 2 + width * 2;
  if (item.includes("trasera cajon") || item.includes("trasera estante extraible")) return length * 2;
  if (item.includes("lateral cajon")) return length * 2 + width;
  if (item.includes("banquina") || item.includes("ajuste")) return width * 2;
  if (item.includes("estante") || item.includes("lateral interno") || item.includes("lateral ordenador")) return length;
  return length;
}

function normalizePlacardForMaterials(placard = {}) {
  return {
    ...placard,
    width: Number(placard.width || 1),
    height: Number(placard.height || 1),
    depth: Number(placard.depth || 600),
    doors: placard.doors || "sin",
    batienteHardware: placard.batienteHardware || "manija",
    cells: (placard.cells || []).map(cell => ({
      ...cell,
      width: Number(cell.width || 1),
      shelves: cell.shelves || [],
      drawers: cell.drawers || [],
      percheros: cell.percheros || [],
      organizers: cell.organizers || [],
      shoeShelves: cell.shoeShelves || [],
      pulloutShelves: cell.pulloutShelves || []
    }))
  };
}

function placardDepthRules(placard) {
  const total = Number(placard.depth || 600);
  const internalBase = Math.max(1, total - (placard.doors === "corredizas" ? 100 : 0));
  const componentBase = Math.max(1, internalBase - (placard.doors === "batientes" ? 20 : 0));
  return {
    internalBase,
    internalShelf: Math.max(1, componentBase - 2),
    organizerSide: Math.max(1, componentBase - 2),
    organizerShelf: Math.max(1, componentBase - 4),
    drawer: Math.max(1, componentBase - 50),
    drawerBack: Math.max(1, componentBase - 74)
  };
}

function calculateCabinetMaterials(form = {}, groups) {
  const type = form.selectedFurnitureType || "libre";
  const modules = Array.isArray(form.kitchenLayout?.modules) ? form.kitchenLayout.modules : [];
  if (modules.length) {
    modules.flatMap(splitKitchenDoorModule).forEach((module, index) => {
      const moduleType = module.type || type;
      const moduleGroups = createMaterialGroups();
      const furniture = normalizeCabinetFurniture({
        ...module,
        details: buildModuleDetails(module),
        sourceModuleName: module.name || `Modulo ${index + 1}`
      }, moduleType);
      if (module.wallId === "island" && moduleType === "bajoMesada") {
        const rear = module.rear ? normalizeCabinetFurniture({
          ...furniture,
          ...module.rear
        }, moduleType) : null;
        calculateBaseCabinetMaterials(furniture, moduleGroups, {
          rear,
          back: rear ? "none" : module.islandBack || "none"
        });
      } else {
        calculateCabinetModuleMaterials(moduleType, furniture, moduleGroups);
      }
      appendCabinetModuleGroups(groups, moduleGroups, {
        sourceModuleId: module.id || `modulo-${index + 1}`,
        sourceModuleName: module.name || `Modulo ${index + 1}`,
        sourceModuleType: moduleType,
        sourceModuleIndex: index,
        sourceWallId: module.wallId || "principal"
      });
    });
    return;
  }
  if (type === "cocina") return;

  const furniture = normalizeCabinetFurniture(form.furniture, type);
  if (!furniture.width || !furniture.height || !furniture.depth) return;

  calculateCabinetModuleMaterials(type, furniture, groups);
}

function appendCabinetModuleGroups(target, source, moduleSource) {
  ["pieces", "backs", "hardware"].forEach(groupName => {
    source[groupName].forEach(material => {
      addRaw(target[groupName], {
        ...material,
        ...moduleSource
      });
    });
  });
}

function calculateCabinetModuleMaterials(type, furniture, groups) {
  if (!furniture.width || !furniture.height || !furniture.depth) return;

  if (type === "bajoMesada") {
    calculateBaseCabinetMaterials(furniture, groups);
    return;
  }
  if (type === "alacena") {
    calculateWallCabinetMaterials(furniture, groups);
    return;
  }
  if (type === "despensero" || type === "escobero" || type === "armario") {
    calculatePantryMaterials(furniture, groups, type);
    return;
  }
  if (type === "portaMicroondas" || type === "portaHorno") {
    calculateApplianceCabinetMaterials(furniture, groups, type);
    return;
  }
  if (type === "esquinero") {
    calculateCornerCabinetMaterials(furniture, groups);
    return;
  }
  if (type === "escritorio") {
    calculateDeskMaterials(furniture, groups);
    return;
  }
  calculateSimpleFurnitureMaterials(furniture, groups, type);
}

function calculateBaseCabinetMaterials(furniture, groups, island = null) {
  const internalWidth = Math.max(1, furniture.width - BOARD.thickness * 2);
  const rear = island?.rear;
  const plateBack = island?.back === "board";
  const caseDepth = Math.max(1, furniture.depth - (plateBack ? BOARD.thickness : 0));
  const frontDepth = rear ? Math.floor(caseDepth / 2) : caseDepth;
  const splitWidth = !rear && cabinetContentMode(furniture) !== "drawers" && furniture.modelId !== "sink" && furniture.width >= 1000;
  const shallow = caseDepth <= 300;

  if (rear) {
    for (const [side, visible, frontSwing, rearSwing] of [
      ["izquierdo", furniture.visibleLeft, "left", "right"],
      ["derecho", furniture.visibleRight, "right", "left"]
    ]) {
      const mounts = [[furniture, frontSwing, false], [rear, rearSwing, true]].flatMap(([face, swing, fromRear]) => {
        if (cabinetContentMode(face) === "drawers") {
          const depth = fromRear ? caseDepth - frontDepth : frontDepth;
          const guideLength = fittingGuideLength(depth - 50);
          const guideLevels = cabinetDrawerGuideLevels(face, furniture.height, 285);
          return guideLength && guideLevels.length ? [{ fromRear, guideLength, guideLevels }] : [];
        }
        const count = Math.max(1, face.doorCount || (face.width >= 700 ? 2 : 1));
        if (cabinetContentMode(face) !== "doors" || count > 2 || (count === 1 && swing === "right")) return [];
        return [{ swing, fromRear, hingeCount: 2, doorHeight: face.height - 6 }];
      });
      addPiece(groups.pieces, `Lateral bajo mesada ${side}`, furniture.height, caseDepth, 1,
        visible ? furniture.exteriorColor : furniture.interiorColor,
        mounts.length ? { cabinetMount: { mounts, shelfTops: [] } } : {});
    }
  } else {
    addCabinetLaterals(groups, "Lateral bajo mesada", furniture.height, caseDepth, furniture, 2);
  }
  addPiece(groups.pieces, "Piso", internalWidth, caseDepth, 1, furniture.visibleTop ? furniture.exteriorColor : furniture.interiorColor);
  if (furniture.modelId !== "sink" && (shallow || furniture.width < 600)) {
    addPiece(groups.pieces, "Techo", internalWidth, caseDepth, 1, furniture.interiorColor);
  } else {
    addPiece(groups.pieces, "Refuerzo superior", internalWidth, 80, 2, furniture.interiorColor);
  }
  if (splitWidth) {
    addPiece(groups.pieces, "Lateral interno", furniture.height - BOARD.thickness * 2, Math.max(1, caseDepth - 20), 1, furniture.interiorColor);
  }

  addBaseCabinetFace(furniture, groups, internalWidth, frontDepth, splitWidth, Boolean(rear));
  if (rear) addBaseCabinetFace(rear, groups, internalWidth, caseDepth - frontDepth, false, true);
  if (plateBack) {
    addPiece(groups.pieces, "Fondo de placa isla", furniture.width, furniture.height, 1, furniture.exteriorColor);
  } else if (!island && furniture.modelId !== "sink") {
    addPiece(groups.backs, "Fondo mueble 3mm", Math.max(1, furniture.width - 2), Math.max(1, furniture.height - 2), 1, "Fondo 3mm");
  }
  addHardware(groups, "Paquete patas regulables", Math.max(1, Math.ceil((furniture.width >= 1000 ? 6 : 4) / 4)));
}

function addBaseCabinetFace(furniture, groups, internalWidth, depth, splitWidth, doubleFront) {
  const contentMode = cabinetContentMode(furniture);
  const doorCount = contentMode === "doors" ? Math.max(1, furniture.doorCount || (furniture.width >= 700 ? 2 : 1)) : 0;
  const hasDrawers = contentMode === "drawers";
  const shelvesPerSpan = hasDrawers ? 0 : Math.max(0, Number(furniture.shelves ?? 1));
  const shelfQuantity = shelvesPerSpan * (splitWidth ? 2 : 1);
  const shelfWidth = splitWidth ? Math.max(1, (internalWidth - BOARD.thickness) / 2) : internalWidth;
  addPiece(groups.pieces, "Estante", shelfWidth, Math.max(1, depth - 20), shelfQuantity, furniture.interiorColor);

  if (hasDrawers && depth >= (doubleFront ? 200 : 301)) {
    addGenericDrawerSet(groups, internalWidth, depth, furniture.frontColor, furniture.interiorColor, {
      largeFrontHeight: 285,
      smallCount: furniture.drawerSmall,
      largeCount: furniture.drawerLarge
    });
  } else if (doorCount) {
    const doorWidth = Math.max(1, furniture.width / doorCount - 3);
    addCabinetDoors(groups, furniture, doorCount, 2);
    addOpeningHardware(groups, furniture.handles, doorWidth, doorCount);
  }

  if (shelfQuantity) addHardware(groups, "Posa estante", shelfQuantity * 4);
}

function calculateWallCabinetMaterials(furniture, groups) {
  const internalWidth = Math.max(1, furniture.width - BOARD.thickness * 2);
  const internalHeight = Math.max(1, furniture.height - BOARD.thickness * 2);
  const hasInternal = furniture.width >= 900;
  const contentMode = cabinetContentMode(furniture);
  const doorCount = contentMode === "doors" ? Math.max(1, furniture.doorCount || (furniture.width >= 700 ? 2 : 1)) : 0;
  const shelvesPerSpan = Math.max(0, Number(furniture.shelves ?? (furniture.height >= 900 ? 2 : 1)));
  const spans = hasInternal ? 2 : 1;
  const shelfWidth = spans === 2 ? Math.max(1, (internalWidth - BOARD.thickness) / 2) : internalWidth;

  addCabinetLaterals(groups, "Lateral alacena", furniture.height, furniture.depth, furniture, 2);
  addPiece(groups.pieces, "Piso / Techo", internalWidth, furniture.depth, 2, furniture.visibleTop ? furniture.exteriorColor : furniture.interiorColor);
  if (hasInternal) addPiece(groups.pieces, "Lateral interno", internalHeight, furniture.depth, 1, furniture.interiorColor);
  addPiece(groups.pieces, "Estante", shelfWidth, Math.max(1, furniture.depth - 20), shelvesPerSpan * spans, furniture.interiorColor);

  if (doorCount) addCabinetDoors(groups, furniture, doorCount, 2);
  addPiece(groups.backs, "Fondo mueble 3mm", Math.max(1, furniture.width - 2), Math.max(1, furniture.height - 2), 1, "Fondo 3mm");
  addHardware(groups, "Colgador alacena", 2);
  addHardware(groups, "Posa estante", shelvesPerSpan * spans * 4);
  if (doorCount) addOpeningHardware(groups, furniture.handles, furniture.width, doorCount);
}

function calculatePantryMaterials(furniture, groups, type) {
  const internalWidth = Math.max(1, furniture.width - BOARD.thickness * 2);
  const internalHeight = Math.max(1, furniture.height - BOARD.thickness * 2);
  const contentMode = cabinetContentMode(furniture);
  const doorCount = contentMode === "doors" ? Math.max(1, furniture.doorCount || (furniture.width >= 800 ? 2 : 1)) : 0;
  const hasDrawers = (type === "despensero" || type === "armario") && furniture.depth > 300 && contentMode === "drawers";
  const defaultShelves = type === "escobero" ? 2 : type === "armario" ? 3 : 4;
  const shelfCount = Math.max(0, Number(furniture.shelves ?? defaultShelves));
  const typeLabel = type === "escobero" ? "escobero" : type === "armario" ? "armario" : "despensero";

  addCabinetLaterals(groups, `Lateral ${typeLabel}`, furniture.height, furniture.depth, furniture, 4);
  addPiece(groups.pieces, "Piso / Techo", internalWidth, furniture.depth, 2, furniture.visibleTop ? furniture.exteriorColor : furniture.interiorColor);
  const effectiveShelves = hasDrawers ? Math.max(0, shelfCount - 1) : shelfCount;
  const hasDivider = type === "escobero" && furniture.internalDivider;
  const shelfWidth = hasDivider ? Math.max(1, (internalWidth - BOARD.thickness) / 2) : internalWidth;
  if (hasDivider) addPiece(groups.pieces, "Lateral interno escobero", internalHeight, furniture.depth, 1, furniture.interiorColor);
  if (effectiveShelves) addPiece(groups.pieces, "Estante", shelfWidth, Math.max(1, furniture.depth - 20), effectiveShelves, furniture.interiorColor);

  if (hasDrawers) {
    addGenericDrawerSet(groups, internalWidth, furniture.depth, furniture.frontColor, furniture.interiorColor, {
      largeFrontHeight: 300,
      smallCount: furniture.drawerSmall || 1,
      largeCount: furniture.drawerLarge || 1
    });
  }

  if (doorCount) addCabinetDoors(groups, furniture, doorCount, 4);
  addPiece(groups.backs, "Fondo mueble 3mm", Math.max(1, furniture.width - 2), Math.max(1, furniture.height - 2), 1, "Fondo 3mm");
  addHardware(groups, "Paquete patas regulables", 1);
  addHardware(groups, "Posa estante", shelfCount * 4);
  if (doorCount) addOpeningHardware(groups, furniture.handles, furniture.height, doorCount);
}

function calculateCornerCabinetMaterials(furniture, groups) {
  const internalWidth = Math.max(1, furniture.width - BOARD.thickness * 2);
  const shelfDepth = Math.max(1, furniture.depth - 20);
  const contentMode = cabinetContentMode(furniture);
  const doorCount = contentMode === "doors" ? Math.max(1, Number(furniture.doorCount || 1)) : 0;

  addCabinetLaterals(groups, "Lateral esquinero", furniture.height, furniture.depth, { ...furniture, doorCount }, 2);
  addPiece(groups.pieces, "Piso / Techo esquinero", internalWidth, furniture.depth, 2, furniture.visibleTop ? furniture.exteriorColor : furniture.interiorColor);
  addPiece(groups.pieces, "Estante esquinero", internalWidth, shelfDepth, Math.max(1, Number(furniture.shelves || 1)), furniture.interiorColor);
  if (doorCount) addCabinetDoors(groups, furniture, doorCount, 2);
  addPiece(groups.backs, "Fondo mueble 3mm", Math.max(1, furniture.width - 2), Math.max(1, furniture.height - 2), 1, "Fondo 3mm");
  addHardware(groups, "Paquete patas regulables", 1);
  addHardware(groups, "Posa estante", Math.max(1, Number(furniture.shelves || 1)) * 4);
  if (doorCount) addOpeningHardware(groups, furniture.handles, furniture.width, doorCount);
}

function calculateApplianceCabinetMaterials(furniture, groups, type) {
  const isMicrowave = type === "portaMicroondas";
  const label = isMicrowave ? "porta microondas" : "porta horno";
  const internalWidth = Math.max(1, furniture.width - BOARD.thickness * 2);
  const shelfCount = Math.max(0, Number(furniture.shelves ?? (isMicrowave ? 1 : 2)));

  addCabinetLaterals(groups, `Lateral ${label}`, furniture.height, furniture.depth, furniture);
  addPiece(groups.pieces, `Piso / Techo ${label}`, internalWidth, furniture.depth, 2, furniture.visibleTop ? furniture.exteriorColor : furniture.interiorColor);
  addPiece(groups.pieces, `Estante ${label}`, internalWidth, Math.max(1, furniture.depth - 20), shelfCount, furniture.interiorColor);
  if (isMicrowave) addPiece(groups.backs, "Fondo mueble 3mm", Math.max(1, furniture.width - 2), Math.max(1, furniture.height - 2), 1, "Fondo 3mm");
  addHardware(groups, isMicrowave ? "Colgador alacena" : "Paquete patas regulables", isMicrowave ? 2 : 1);
  addHardware(groups, "Posa estante", shelfCount * 4);
}

function cabinetContentMode(furniture = {}) {
  if (["doors", "drawers", "open"].includes(furniture.contentMode)) return furniture.contentMode;
  if (furniture.hasDrawers || Number(furniture.drawerSmall || 0) + Number(furniture.drawerLarge || 0) > 0) return "drawers";
  if (Number(furniture.doorCount || 0) > 0) return "doors";
  return "open";
}

function calculateDeskMaterials(furniture, groups) {
  addPiece(groups.pieces, "Tapa escritorio", furniture.width, furniture.depth, 1, furniture.frontColor);
  addPiece(groups.pieces, "Lateral escritorio", furniture.height, furniture.depth, 2, furniture.interiorColor);
  addPiece(groups.pieces, "Faldon escritorio", Math.max(1, furniture.width - BOARD.thickness * 2), 120, 1, furniture.interiorColor);
  addHardware(groups, "Minifix", 12);
}

function calculateSimpleFurnitureMaterials(furniture, groups, type) {
  const title = type === "repisa" ? "Repisa" : "Mueble libre";
  const internalWidth = Math.max(1, furniture.width - BOARD.thickness * 2);
  addPiece(groups.pieces, `Lateral ${title.toLowerCase()}`, furniture.height, furniture.depth, 2, furniture.interiorColor);
  addPiece(groups.pieces, "Piso / Techo", internalWidth, furniture.depth, 2, furniture.interiorColor);
  addPiece(groups.pieces, "Estante", internalWidth, Math.max(1, furniture.depth - 20), 2, furniture.interiorColor);
  addPiece(groups.backs, "Fondo mueble 3mm", Math.max(1, furniture.width - 2), Math.max(1, furniture.height - 2), 1, "Fondo 3mm");
  addHardware(groups, "Minifix", 12);
  addHardware(groups, "Rafix", 8);
}

function buildModuleDetails(module = {}) {
  const drawers = Number(module.drawerSmall || 0) + Number(module.drawerLarge || 0);
  return [
    module.notes || "",
    drawers ? "cajones" : "",
    module.visibleLeft ? "lateral izquierdo visto" : "",
    module.visibleRight ? "lateral derecho visto" : ""
  ].filter(Boolean).join(", ");
}

function addCabinetDoors(groups, furniture, count, hingeCount) {
  const width = Math.max(1, furniture.width / count - 3);
  const height = Math.max(1, furniture.height - 6);
  for (const [swing, quantity] of [["left", Math.ceil(count / 2)], ["right", Math.floor(count / 2)]]) {
    addPiece(groups.pieces, "Puerta batiente", width, height, quantity, furniture.frontColor, { doorSwing: swing, hingeCount });
  }
  addHardware(groups, "Bisagra", count * hingeCount);
}

function cabinetDrawerGuideLevels(furniture, height, largeFrontHeight) {
  const small = Math.max(0, Math.min(100, Math.floor(Number(furniture.drawerSmall) || 0)));
  const large = Math.max(0, Math.min(100, Math.floor(Number(furniture.drawerLarge) || 0)));
  const fronts = [...Array(small).fill(140), ...Array(large).fill(largeFrontHeight)];
  let top = 0;
  const levels = fronts.map(front => {
    const center = height - top - front / 2;
    top += front;
    return center;
  });
  return top <= height - BOARD.thickness ? levels : [];
}

function addCabinetLaterals(groups, item, height, depth, furniture, hingeCount = 0) {
  const count = Number(furniture.doorCount);
  const doorHeight = height - 6;
  const doorWidth = furniture.width / count - 3;
  const guideLength = fittingGuideLength(depth - 50);
  if (hingeCount && guideLength && depth > 300 && cabinetContentMode(furniture) === "drawers") {
    const guideLevels = cabinetDrawerGuideLevels(furniture, height, hingeCount === 2 ? 285 : 300);
    if (guideLevels.length) {
      for (const [swing, side, visible] of [["left", "izquierdo", furniture.visibleLeft], ["right", "derecho", furniture.visibleRight]]) {
        addPiece(groups.pieces, `${item} ${side}`, height, depth, 1,
          visible ? furniture.exteriorColor : furniture.interiorColor,
          { cabinetMount: { swing, guideLength, guideLevels, shelfTops: [] } });
      }
      return;
    }
  }
  if (hingeCount && cabinetContentMode(furniture) === "doors" && (count === 1 || count === 2) &&
      doorHeight >= 220 && doorWidth >= 41 && depth > 53) {
    const shelfCount = Math.max(0, Math.floor(Number(furniture.shelves ?? 1)));
    const shelfTops = Array.from({ length: Math.min(100, shelfCount) }, (_, index) =>
      shelfCount === 1 && furniture.shelfTop != null ? Number(furniture.shelfTop) : height * (index + 1) / (shelfCount + 1)
    );
    addPiece(groups.pieces, `${item} izquierdo`, height, depth, 1,
      furniture.visibleLeft ? furniture.exteriorColor : furniture.interiorColor,
      { cabinetMount: { swing: "left", hingeCount, doorHeight, shelfTops } });
    addPiece(groups.pieces, `${item} derecho`, height, depth, 1,
      furniture.visibleRight ? furniture.exteriorColor : furniture.interiorColor,
      count === 2 ? { cabinetMount: { swing: "right", hingeCount, doorHeight, shelfTops } } : {});
    return;
  }
  addPairByColor(
    groups.pieces,
    item,
    `${item} izquierdo`,
    `${item} derecho`,
    height,
    depth,
    furniture.visibleLeft ? furniture.exteriorColor : furniture.interiorColor,
    furniture.visibleRight ? furniture.exteriorColor : furniture.interiorColor
  );
}

function addGenericDrawerSet(groups, drawerWidth, depth, frontColor, insideColor, options = {}) {
  const drawerDepth = Math.max(1, depth - 50);
  const backWidth = Math.max(1, drawerWidth - 62);
  const smallCount = Math.max(0, Number(options.smallCount ?? 1));
  const largeCount = Math.max(0, Number(options.largeCount ?? 1));
  if (smallCount) {
    addPiece(groups.pieces, "Frente cajon chico", Math.max(1, drawerWidth - 8), 140, smallCount, frontColor);
    addPiece(groups.pieces, "Lateral cajon chico", 100, drawerDepth, smallCount * 2, insideColor);
    addPiece(groups.pieces, "Trasera cajon", backWidth, 100, smallCount * 2, insideColor);
  }
  if (largeCount) {
    addPiece(groups.pieces, "Frente cajon grande", Math.max(1, drawerWidth - 8), options.largeFrontHeight || 300, largeCount, frontColor);
    addPiece(groups.pieces, "Lateral cajon grande", 200, drawerDepth, largeCount * 2, insideColor);
    addPiece(groups.pieces, "Trasera cajon", backWidth, 200, largeCount * 2, insideColor);
  }
  const totalDrawers = smallCount + largeCount;
  addPiece(groups.backs, "Fondo cajon 3mm", backWidth + 12, Math.max(1, drawerDepth - 25), totalDrawers, "Fondo 3mm");
  addHardware(groups, "Guias telescopicas / cierre suave", totalDrawers, fittingGuideLength(drawerDepth) || "-");
}

function normalizeCabinetFurniture(raw = {}, type = "libre") {
  const defaults = cabinetDefaults(type);
  const width = Number(raw.width || defaults.width || 600);
  const height = Number(raw.height || defaults.height || 720);
  const depth = Number(raw.depth || defaults.depth || 560);
  const requestedColor = raw.frontColor?.trim?.() || raw.color?.trim?.();
  const interior = raw.interiorColor?.trim?.() || raw.interior?.trim?.();
  return {
    ...raw,
    width,
    height,
    depth,
    frontColor: requestedColor || DEFAULT_COLOR,
    exteriorColor: raw.exteriorColor?.trim?.() || requestedColor || DEFAULT_COLOR,
    interiorColor: interior || DEFAULT_COLOR,
    handles: normalizeHandle(raw.handles),
    details: raw.details || "",
    doorCount: Number(raw.doorCount || 0),
    shelves: raw.shelves == null ? undefined : Number(raw.shelves),
    drawerSmall: Number(raw.drawerSmall || 0),
    drawerLarge: Number(raw.drawerLarge || 0),
    contentMode: raw.contentMode || "",
    hasDrawers: Boolean(raw.contentMode === "drawers" || raw.hasDrawers || Number(raw.drawerSmall || 0) + Number(raw.drawerLarge || 0)),
    visibleLeft: Boolean(raw.visibleLeft),
    visibleRight: Boolean(raw.visibleRight),
    visibleTop: Boolean(raw.visibleTop)
  };
}

function cabinetDefaults(type) {
  if (type === "alacena") return { width: 600, height: 600, depth: 330 };
  if (type === "despensero" || type === "escobero") return { width: 600, height: 1900, depth: 560 };
  if (type === "armario") return { width: 600, height: 1400, depth: 560 };
  if (type === "portaMicroondas") return { width: 600, height: 400, depth: 330 };
  if (type === "portaHorno") return { width: 600, height: 1400, depth: 560 };
  if (type === "esquinero") return { width: 900, height: 720, depth: 900 };
  if (type === "escritorio") return { width: 1200, height: 750, depth: 550 };
  if (type === "repisa") return { width: 800, height: 700, depth: 300 };
  if (type === "libre") return { width: 600, height: 600, depth: 400 };
  return { width: 600, height: 720, depth: 560 };
}

function normalizeHandle(value) {
  const text = String(value || "").toLowerCase();
  if (text.includes("manijon")) return "manijon";
  if (text.includes("push")) return "push";
  return "manija";
}

function getUsefulPlacardHeight(placard) {
  return Math.max(1, Number(placard.height || 1) - (placard.ajuste ? 80 : 0) - (placard.banquina ? 100 : 0));
}

function scopedWidth(cell, piece) {
  return Number(piece.xWidth === undefined ? cell.width : piece.xWidth) || 1;
}

function recommendSlidingDoors(width) {
  return Math.max(2, Math.ceil(Number(width || 1) / 774));
}

function makeDrawerFronts(small, large) {
  return [
    ...Array.from({ length: Number(small || 0) }).map((_, index) => ({ id: `frente-chico-${index}`, type: "small", height: 150 })),
    ...Array.from({ length: Number(large || 0) }).map((_, index) => ({ id: `frente-grande-${index}`, type: "large", height: 300 }))
  ];
}

function pieceColor(placard, key) {
  return placard.pieceColors?.[key] || DEFAULT_COLOR;
}

function addPiece(list, item, length, width, quantity = 1, color = DEFAULT_COLOR, extra = {}) {
  addRaw(list, { item, length, width, quantity, color, unit: "u", ...extra });
}

function addPairByColor(list, groupedName, firstName, secondName, length, width, firstColor, secondColor) {
  if (firstColor === secondColor) {
    addPiece(list, groupedName, length, width, 2, firstColor);
    return;
  }
  addPiece(list, firstName, length, width, 1, firstColor);
  addPiece(list, secondName, length, width, 1, secondColor);
}

function addHardware(groups, item, quantity = 1, measure = "-") {
  addRaw(groups.hardware, { item, length: measure, width: "-", quantity, color: "-", unit: "u" });
}

function addRaw(list, material) {
  if (!Number(material.quantity) || Number(material.quantity) <= 0) return;
  const key = [material.item, material.length, material.width, material.color, material.unit, material.doorSwing || "", material.sourceCellIndex ?? "", material.hingeSide || "", material.hingeCount || "", JSON.stringify(material.cabinetMount || null)].join("|");
  const current = list.find(item => item.key === key);
  if (current) {
    current.quantity += Number(material.quantity);
    if (hasMaterialSource(material)) {
      current.sources = [
        ...(current.sources || []),
        materialSource(material)
      ];
    }
    return;
  }
  const next = {
    key,
    item: material.item,
    length: material.length,
    width: material.width,
    quantity: Number(material.quantity),
    color: material.color || "-",
    unit: material.unit || "u"
  };
  if (material.doorSwing) next.doorSwing = material.doorSwing;
  if (material.hingeCount) next.hingeCount = material.hingeCount;
  if (material.cabinetMount) next.cabinetMount = material.cabinetMount;
  if (material.sourceCellIndex !== undefined) next.sourceCellIndex = material.sourceCellIndex;
  if (material.hingeSide) next.hingeSide = material.hingeSide;
  if (hasMaterialSource(material)) {
    next.sources = [materialSource(material)];
  }
  list.push(next);
}

function hasMaterialSource(material = {}) {
  return Boolean(
    material.sourceCellId ||
    material.sourceShelfId ||
    material.sourceRole ||
    material.sourceModuleId
  );
}

function materialSource(material = {}) {
  return {
    sourceCellId: material.sourceCellId,
    sourceCellIndex: material.sourceCellIndex,
    sourceShelfId: material.sourceShelfId,
    sourceRole: material.sourceRole,
    sourceModuleId: material.sourceModuleId,
    sourceModuleName: material.sourceModuleName,
    sourceModuleType: material.sourceModuleType,
    sourceModuleIndex: material.sourceModuleIndex,
    sourceWallId: material.sourceWallId
  };
}

function sumQuantities(list) {
  return list.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
}
