import { BOARD } from "../domain.js";

const DEFAULT_COLOR = "Blanco - Aglomerado 18mm";
const FRONT_HEIGHT_SPECIAL = 50;

// Calcula materiales desde el formulario actual de la app.
export function calculateMaterialsFromForm(form) {
  const groups = createMaterialGroups();

  if (form?.selectedFurnitureType === "placard" || form?.placard) {
    calculatePlacardMaterials(form.placard, groups);
  }

  addEdgeBanding(groups);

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
      addPiece(groups.pieces, "Estante", cellWidth, depth.internalShelf, 1, pieceColor(placard, shelf.id));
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
      addHardware(groups, "Guias telescopicas / cierre suave", 1);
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

      addHardware(groups, "Guias telescopicas / cierre suave", drawerTotal);
    });

    cell.percheros.forEach(perchero => {
      const length = Math.max(1, scopedWidth(cell, perchero) - 10);
      addPiece(groups.pieces, "Caño oval perchero", length, "-", 1, "-");
      totalPercheroLength += length;
    });

    addPiece(groups.backs, "Fondo mueble 3mm", cellWidth + (hasTerminal ? 24 : 16), lateralHeight + 34, 1, "Fondo 3mm");
  });

  if (placard.banquina) {
    addPiece(groups.pieces, "Frente banquina", Math.max(1, placard.width - 30), 80, 2, pieceColor(placard, "banquina"));
    addPiece(groups.pieces, "Lateral banquina", Math.max(1, placard.depth - 67), 80, structuralLaterals, pieceColor(placard, "banquina"));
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
      addPiece(groups.pieces, "Puerta batiente", Math.floor(Number(cell.width || 0) + extra - subtractHandle - 1), doorHeight, 1, pieceColor(placard, "puertas"));
      addHardware(groups, hasTerminal ? "Bisagras codo 0" : "Bisagras codo 9", 5);
      addOpeningHardware(groups, placard.batienteHardware, doorHeight, 1);
      return;
    }

    const base = Number(cell.width || 0) / 2;
    addPiece(groups.pieces, "Puerta batiente", Math.floor(base + (hasTerminal ? 15 : 7) - subtractHandle - 1), doorHeight, 1, pieceColor(placard, "puertas"));
    addPiece(groups.pieces, "Puerta batiente", Math.floor(base + 7 - subtractHandle - 1), doorHeight, 1, pieceColor(placard, "puertas"));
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
  return {
    internalBase,
    internalShelf: Math.max(1, internalBase - 2),
    organizerSide: Math.max(1, internalBase - 2),
    organizerShelf: Math.max(1, internalBase - 4),
    drawer: Math.max(1, internalBase - 50),
    drawerBack: Math.max(1, internalBase - 74)
  };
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

function addPiece(list, item, length, width, quantity = 1, color = DEFAULT_COLOR) {
  addRaw(list, { item, length, width, quantity, color, unit: "u" });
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
  const key = [material.item, material.length, material.width, material.color, material.unit].join("|");
  const current = list.find(item => item.key === key);
  if (current) {
    current.quantity += Number(material.quantity);
    return;
  }
  list.push({
    key,
    item: material.item,
    length: material.length,
    width: material.width,
    quantity: Number(material.quantity),
    color: material.color || "-",
    unit: material.unit || "u"
  });
}

function sumQuantities(list) {
  return list.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
}
