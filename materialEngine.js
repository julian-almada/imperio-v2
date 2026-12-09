import { BOARD } from "../domain.js";
import { doorPanelDimensions, HANDLE_FINISHES } from "./doorHandle.js";
import { freePanel } from "./freeFurniture.js";
import { hasDrawerBaseShelf } from "./placardDrawer.js";
import { LED_GROOVE, ledRuns, ledInteriorGrooves } from "./cabinetLed.js";
import { isIslandModule, islandAccess, islandBays, islandDoorSwing } from "./island.js";
import { fittingGuideLength } from "./mountingHardware.js";
import { blindCornerFront, splitKitchenDoorModule } from "./kitchenDoors.js";
import { foldingLiftFront, FOLDING_LIFT_KIT } from "./foldingLift.js";
import { baseDrawerLayout, hiddenCutlerySlot } from "./baseDrawers.js";
import { baseFrontHeight, HOB_SHELF_DROP } from "./baseCabinet.js";
import { wardrobeMemberForm, wardrobeMembers } from "./wardrobeAssembly.js";
import { cabinetSideExposed } from "./cabinetFinishes.js";
import { BASE_LEG_HEIGHT, breakfastGeometry, kitchenPlinths, pantryDrawerLayout, pulloutAccessory, OVEN_LOWER_TOP, OVEN_UPPER_TOP, MICROWAVE_FLOOR_DEPTH } from "./baseCabinet.js";

const DEFAULT_COLOR = "Blanco - Aglomerado 18mm";
const FRONT_HEIGHT_SPECIAL = 50;

// Calcula materiales desde el formulario actual de la app.
export function calculateMaterialsFromForm(form, wardrobeContext) {
  const groups = createMaterialGroups();
  const type = form?.selectedFurnitureType || "";

  if (type === "placard") {
    const members = wardrobeMembers(form);
    const position = (model, x, wallId) => ({ x, wallId, y: -Number(model.height),
      width: model.width, height: model.height, depth: model.depth });
    const current = wardrobeContext?.current || position(form.placard || {}, 0, "principal");
    const positions = wardrobeContext?.positions || [current, ...members.map(member =>
      position(member.snapshot.placard, member.x, member.wall))];
    const exterior = form.furniture?.color;
    const interior = form.furniture?.interior || DEFAULT_COLOR;
    const mixed = exterior && /blanco/i.test(interior) && !/blanco/i.test(exterior);
    const placard = form.placard || {};
    const colors = mixed ? { ...placard.pieceColors,
      puertas: exterior, piso: interior, techo: interior,
      "lateral-terminal-izq": cabinetSideExposed(current, positions, "left") ? exterior : interior,
      "lateral-terminal-der": cabinetSideExposed(current, positions, "right") ? exterior : interior
    } : placard.pieceColors;
    calculatePlacardMaterials({ ...placard, pieceColors: colors }, groups);
    addInteriorLed(groups, placard.ledInterior, placard.ledSides, placard.doors);
    if (mixed) {
      for (const piece of groups.pieces) if (/^(puerta|frente cajon)/i.test(piece.item)) piece.color = exterior;
      setCabinetFrontEdges(groups, exterior);
      groups.pieces = groups.pieces.reduce((pieces, piece) => { addRaw(pieces, piece); return pieces; }, []);
    }
    addEdgeBanding(groups);
    members.forEach((member, index) => {
      const materials = calculateMaterialsFromForm(wardrobeMemberForm(form, member), { current: positions[index + 1], positions });
      for (const key of Object.keys(groups)) for (const row of materials[key]) {
        const previous = groups[key].find(item => item.key === row.key);
        if (previous) previous.quantity += row.quantity;
        else groups[key].push({ ...row });
      }
    });
  } else if (type) {
    calculateCabinetMaterials(form, groups);
    addEdgeBanding(groups);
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
      const isFloating = hasDrawerBaseShelf(drawer, usefulHeight);

      addPiece(groups.pieces, "Estante techo cajonera", drawerWidth, depth.internalShelf, 1, pieceColor(placard, drawer.id));
      shelfCountForRafix += 1;

      if (isFloating) {
        addPiece(groups.pieces, "Estante piso cajonera", drawerWidth, depth.internalShelf, 1, pieceColor(placard, drawer.id));
        shelfCountForRafix += 1;
      }

      fronts.forEach(front => {
        const isLarge = front.type === "large";
        const drawerBackWidth = Math.max(1, drawerWidth - 62);
        const frontWidth = Math.max(1, drawerWidth - 8);
        const frontHeight = doorPanelDimensions(frontWidth, Number(front.height || (isLarge ? 300 : 150)), placard.drawerHardware, true).height;
        addPiece(groups.pieces, isLarge ? "Frente cajon grande" : "Frente cajon chico", frontWidth, frontHeight, 1, pieceColor(placard, front.id || drawer.id));
        if (placard.drawerHardware === "manijon") addOpeningHardware(groups, "manijon", frontWidth, 1, placard.handleProfile, placard.handleFinish);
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
      addOpeningHardware(groups, placard.batienteHardware, doorHeight, 1, placard.handleProfile, placard.handleFinish);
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
    addOpeningHardware(groups, placard.batienteHardware, doorHeight, 2, placard.handleProfile, placard.handleFinish);
  });
}

function addOpeningHardware(groups, type, measure, quantity, profile, finish) {
  if (type === "none") return;
  if (type === "push") {
    addHardware(groups, "Sistema push", quantity);
    return;
  }
  if (type === "manijon") {
    const base = ["C", "J"].includes(profile) ? `Manijon perfil ${profile}` : "Manijon";
    const label = Object.hasOwn(HANDLE_FINISHES, finish) ? HANDLE_FINISHES[finish].label : "";
    addHardware(groups, label ? `${base} ${label}` : base, quantity, measure);
    return;
  }
  const finishLabel = HANDLE_FINISHES[finish]?.label;
  addHardware(groups, finishLabel ? `Manija ${finishLabel}` : "Manija", quantity);
}

function addEdgeBanding(groups) {
  const totals = new Map();

  groups.pieces.forEach(piece => {
    const amount = edgeBandingForPiece(piece);
    if (!amount) return;
    const color = piece.color && piece.color !== "-" ? piece.color : DEFAULT_COLOR;
    const qty = Number(piece.quantity || 0);
    const front = piece.frontEdgeColor ? Math.min(amount, Number(piece.length)) : 0;
    totals.set(color, (totals.get(color) || 0) + (amount - front) * qty);
    if (front) totals.set(piece.frontEdgeColor, (totals.get(piece.frontEdgeColor) || 0) + front * qty);
    if (piece.bottomEdgeColor) totals.set(piece.bottomEdgeColor, (totals.get(piece.bottomEdgeColor) || 0) + Number(piece.width) * qty);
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
  if (item.includes("puerta") || item.includes("frente cajon") || item.includes("frente estante") || item.includes("frente fijo")) return length * 2 + width * 2;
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
  if (type === "libre") {
    for (const [index, raw] of (form.freePanels || []).entries()) {
      const panel = freePanel(raw, index);
      addPiece(groups.pieces, panel.name, panel.length, panel.width, 1, panel.color, { thickness: panel.thickness });
    }
    return;
  }
  const modules = Array.isArray(form.kitchenLayout?.modules) ? form.kitchenLayout.modules : [];
  if (modules.length) {
    const split = modules.flatMap(splitKitchenDoorModule);
    const runs = ledRuns(split);
    split.forEach((module, index) => {
      const moduleType = module.type || type;
      if (moduleType === "campana") return;
      const moduleGroups = createMaterialGroups();
      const colorByExposure = /blanco/i.test(module.interiorColor || DEFAULT_COLOR) &&
        !/blanco/i.test(module.exteriorColor || module.frontColor || DEFAULT_COLOR);
      const furniture = normalizeCabinetFurniture({
        ...module,
        handleProfile: module.handleProfile ?? form.placard?.handleProfile,
        handleFinish: module.handleFinish ?? form.placard?.handleFinish,
        visibleLeft: colorByExposure ? cabinetSideExposed(module, split, "left", form.kitchenLayout) : module.visibleLeft,
        visibleRight: colorByExposure ? cabinetSideExposed(module, split, "right", form.kitchenLayout) : module.visibleRight,
        details: buildModuleDetails(module),
        sourceModuleName: module.name || `Modulo ${index + 1}`
      }, moduleType);
      if (moduleType === "isla") {
        calculateIslandMaterials(furniture, moduleGroups);
      } else if (isIslandModule(module)) {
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
      addKitchenShelfMounts(moduleGroups, furniture, moduleType);
      addInteriorLed(moduleGroups, furniture.ledInterior, furniture.ledSides);
      const run = runs.find(entry => entry.modules.includes(module));
      if (run) addUnderLedGrooves(moduleGroups, run.modules.indexOf(module), run.modules.length);
      setCabinetFrontEdges(moduleGroups, furniture.frontColor);
      if (moduleType === "alacena") setUpperBottomEdges(moduleGroups, furniture.exteriorColor);
      appendCabinetModuleGroups(groups, moduleGroups, {
        sourceModuleId: module.id || `modulo-${index + 1}`,
        sourceModuleName: module.name || `Modulo ${index + 1}`,
        sourceModuleType: moduleType,
        sourceModuleIndex: index,
        sourceWallId: module.wallId || "principal"
      });
    });
    for (const run of runs) addHardware(groups, "Tira LED inferior", 1, run.end - run.x);
    if (type === "cocina") {
      for (const plinth of kitchenPlinths(split)) addPiece(groups.pieces, "Zocalo frontal bajo mesada", plinth.length, BASE_LEG_HEIGHT, 1, plinth.color);
      for (const module of split.filter(item => item.type === "bajoMesada" && item.wallId !== "island")) {
        for (const side of ["left", "right"]) if (cabinetSideExposed(module, split, side, form.kitchenLayout)) {
          addPiece(groups.pieces, "Zocalo lateral bajo mesada", module.depth, BASE_LEG_HEIGHT, 1, module.exteriorColor || module.frontColor);
        }
      }
    }
    return;
  }
  if (type === "cocina") return;

  const furniture = normalizeCabinetFurniture({ ...form.furniture, handleProfile: form.placard?.handleProfile, handleFinish: form.placard?.handleFinish }, type);
  if (/blanco/i.test(furniture.interiorColor) && furniture.exteriorColor !== furniture.interiorColor) {
    furniture.visibleLeft = furniture.visibleRight = true;
  }
  if (!furniture.width || !furniture.height || !furniture.depth) return;

  calculateCabinetModuleMaterials(type, furniture, groups);
  addKitchenShelfMounts(groups, furniture, type);
  addInteriorLed(groups, furniture.ledInterior, furniture.ledSides);
  if (type === "alacena" && furniture.ledUnder && furniture.depth >= 126) {
    addUnderLedGrooves(groups, 0, 1);
    addHardware(groups, "Tira LED inferior", 1, furniture.width);
  }
  setCabinetFrontEdges(groups, furniture.frontColor);
  if (type === "alacena") setUpperBottomEdges(groups, furniture.exteriorColor);
}

function setUpperBottomEdges(groups, color) {
  for (const piece of groups.pieces) {
    if (/^Lateral (alacena|esquinero ciego)/i.test(piece.item)) piece.bottomEdgeColor = color;
  }
}

function addInteriorLed(groups, mode, sides = "both", placardDoors) {
  if (!["rear", "front"].includes(mode)) return;
  groups.pieces = groups.pieces.flatMap(piece => {
    const grooves = ledInteriorGrooves(piece, mode, placardDoors);
    if (!grooves.length) return [piece];
    const divider = grooves[0].face === "ambas caras";
    if (divider || sides === "both") {
      addHardware(groups, "Tira LED interior", piece.quantity * (divider ? 2 : 1), piece.length);
      return [{ ...piece, ledGrooves: grooves }];
    }
    const hand = /izquierdo/i.test(piece.item) ? "left" : /derecho/i.test(piece.item) ? "right" : null;
    if (hand && hand !== sides) return [piece];
    if (hand || piece.quantity !== 2) {
      addHardware(groups, "Tira LED interior", piece.quantity, piece.length);
      return [{ ...piece, ledGrooves: grooves }];
    }
    addHardware(groups, "Tira LED interior", 1, piece.length);
    return [
      { ...piece, item: piece.item + " izquierdo", quantity: 1, ledGrooves: sides === "left" ? grooves : undefined },
      { ...piece, item: piece.item + " derecho", quantity: 1, ledGrooves: sides === "right" ? grooves : undefined }
    ];
  });
}

function addUnderLedGrooves(groups, index, count) {
  groups.pieces = groups.pieces.flatMap(piece => {
    const detail = face => [...(piece.ledGrooves || []), { ...LED_GROOVE, center: 120, face }];
    if (/^Piso(?: esquinero)?$/i.test(piece.item)) return [{ ...piece, ledGrooves: detail("cara inferior") }];
    if (!/^Lateral (alacena|esquinero ciego)/i.test(piece.item)) return [piece];
    const sides = /izquierdo|derecho/i.test(piece.item) ? [piece] : [
      { ...piece, item: piece.item + " izquierdo", quantity: 1 },
      { ...piece, item: piece.item + " derecho", quantity: 1 }
    ];
    return sides.map(side => {
      const left = /izquierdo/i.test(side.item);
      return (left ? index > 0 : index < count - 1) ? { ...side, ledGrooves: detail("canto inferior") } : side;
    });
  });
}

function addKitchenShelfMounts(groups, furniture, type) {
  if (furniture.modelId === "base-hob") return;
  if (!["bajoMesada", "alacena", "despensero", "escobero", "armario", "sobreArmario", "sobreDespensero", "esquinero", "portaMicroondas"].includes(type)) return;
  if (!groups.pieces.some(piece => /^Estante/i.test(piece.item))) return;
  const count = Math.max(0, Math.min(100, Math.floor(Number(furniture.shelves ??
    ({ despensero: 4, escobero: 1, armario: 3 }[type] ?? 1)))));
  const centers = Array.from({ length: count }, (_, index) => {
    const top = count === 1 ? furniture.shelfTop ?? (type === "escobero" ? 300 : null) : null;
    return Math.round(furniture.height - (top ?? furniture.height * (index + 1) / (count + 1))) - 11;
  });
  for (const piece of groups.pieces) {
    if (/^Lateral/i.test(piece.item)) {
      piece.shelfSupportCenters = centers;
      if (type === "alacena" && piece.item === "Lateral interno") {
        const rear = furniture.backMount === "inset" ? 16 : 0;
        piece.shelfSupportXs = [40 - rear, Number(piece.width) - 45];
        piece.shelfSupportBothFaces = true;
      }
    }
  }
}

function setCabinetFrontEdges(groups, color) {
  for (const piece of groups.pieces) {
    if (/^(piso|techo|lateral)(?!.*(?:cajon|ordenador))/i.test(piece.item)) piece.frontEdgeColor = color;
  }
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
  if (type === "campana") return;
  if (!furniture.width || !furniture.height || !furniture.depth) return;
  if (type === "isla") {
    calculateIslandMaterials(furniture, groups);
    return;
  }
  const corner = blindCornerFront(furniture);
  if (corner) {
    calculateBlindCornerMaterials(furniture, corner, groups);
    return;
  }

  if (type === "desayunador") {
    const { height, span, rails } = breakfastGeometry(furniture);
    addPiece(groups.pieces, "Lateral desayunador", height, furniture.depth, 2, furniture.exteriorColor);
    addPiece(groups.pieces, "Fondo de placa desayunador", span, height, 1, furniture.exteriorColor);
    for (const rail of rails) addPiece(groups.pieces, "Travesaño superior desayunador", span, rail.depth, 1, furniture.interiorColor);
    addHardware(groups, "Regaton 20 mm", 4);
    return;
  }
  if (type === "cubreHeladera") {
    const span = furniture.width - 2 * BOARD.thickness;
    addPairByColor(groups.pieces, "Lateral cubre heladera", "Lateral cubre heladera izquierdo", "Lateral cubre heladera derecho",
      furniture.height, furniture.depth, furniture.visibleLeft ? furniture.exteriorColor : furniture.interiorColor,
      furniture.visibleRight ? furniture.exteriorColor : furniture.interiorColor);
    addPiece(groups.pieces, "Techo", span, furniture.depth, 1, furniture.interiorColor);
    addPiece(groups.pieces, "Travesano trasero cubre heladera", span, 80, 4, furniture.interiorColor);
    addHardware(groups, "Regaton 20 mm", 4);
    return;
  }
  if (type === "bajoMesada") {
    calculateBaseCabinetMaterials(furniture, groups);
    return;
  }
  if (["alacena", "sobreArmario", "sobreDespensero"].includes(type)) {
    calculateWallCabinetMaterials(furniture, groups, type !== "alacena", false, type);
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

function calculateBlindCornerMaterials(furniture, corner, groups) {
  const inside = furniture.interiorColor;
  const span = Math.max(1, furniture.width - 2 * BOARD.thickness);
  const doorHeight = furniture.height - 6;
  const shelfTops = [Math.round(furniture.height / 2)];
  for (const [swing, side, visible] of [["left", "izquierdo", furniture.visibleLeft], ["right", "derecho", furniture.visibleRight]]) {
    addPiece(groups.pieces, `Lateral esquinero ciego ${side}`, furniture.height, furniture.depth, 1,
      visible ? furniture.exteriorColor : inside,
      swing === corner.side ? { cabinetMount: { swing, hingeCount: 2, doorHeight, shelfTops } } : {});
  }
  addPiece(groups.pieces, "Piso", span, furniture.depth, 1, corner.group === "upper" ? furniture.exteriorColor : inside);
  addPiece(groups.pieces, "Techo", span, furniture.depth, 1, inside);
  addPiece(groups.pieces, "Estante esquinero entero", span, Math.max(1, furniture.depth - 20), 1, inside);
  addPiece(groups.pieces, "Frente fijo esquinero", corner.fixedWidth, doorHeight, 1, furniture.frontColor);
  addDoorPanel(groups, furniture, "Puerta batiente esquinero", corner.doorWidth, doorHeight, 1, { doorSwing: corner.side, hingeCount: 2 });
  addPiece(groups.backs, "Fondo mueble 3mm", furniture.width - 2, furniture.height - 2, 1, "Fondo 3mm");
  addHardware(groups, "Bisagra 180", 2);
  addHardware(groups, "Posa estante", 4);
  addHardware(groups, corner.group === "upper" ? "Colgador alacena" : "Paquete de patas regulables", corner.group === "upper" ? 2 : 1);
  addOpeningHardware(groups, furniture.handles, doorHeight, 1, furniture.handleProfile, furniture.handleFinish);
}

function calculateIslandMaterials(furniture, groups) {
  const t = BOARD.thickness;
  const width = furniture.width - 2 * t;
  const height = furniture.height - 2 * t;
  const access = islandAccess(furniture);
  const bays = islandBays(furniture, t);
  const split = access === "both" && bays.length === 2 && furniture.islandSplit;
  const sides = [[], [], []];
  const plates = access !== "both" ? [width] : split ? bays.map(bay => bay.width) : [];
  addPiece(groups.pieces, "Piso", width, furniture.depth, 1, furniture.interiorColor);
  if (furniture.topConstruction === "full") addPiece(groups.pieces, "Techo", width, furniture.depth, 1, furniture.interiorColor);
  else addPiece(groups.pieces, "Travesano superior", width, 80, 2, furniture.interiorColor);
  for (const plate of plates) addPiece(groups.pieces, "Fondo de placa isla", plate, height, 1, furniture.exteriorColor);
  for (const bay of bays) {
    const activeFaces = split ? [bay.index ? "rear" : "front"] : access === "both" ? ["front", "rear"] : [access];
    for (const side of activeFaces) {
      const fromRear = side === "rear";
      const config = fromRear ? furniture.rear || furniture : furniture;
      const faceDepth = activeFaces.length === 2 ? Math.floor(furniture.depth / 2) : furniture.depth - t;
      const count = Math.min(2, Math.max(1, bays.length > 1 ? Math.ceil(bay.span / 603) : config.doorCount || Math.ceil(bay.span / 603)));
      const face = { ...furniture, ...config, width: bay.span, doorCount: count, doorSwing: islandDoorSwing(config, bay, bays.length, fromRear) };
      addBaseCabinetFace(face, groups, bay.width, faceDepth, false, activeFaces.length === 2, 10);
      const type = cabinetContentMode(face);
      const addMount = (boundary, mount) => sides[boundary].push({ ...mount, fromRear });
      if (type === "drawers") {
        const guideLength = fittingGuideLength(faceDepth - 50);
        const guideLevels = cabinetDrawerGuideLevels(face, furniture.height, 285);
        if (guideLength && guideLevels.length) {
          for (const boundary of [bay.index, bay.index + 1]) addMount(boundary, { guideLength, guideLevels });
        }
      } else if (type === "doors") {
        const swing = face.doorSwing || "left";
        if (count === 2 || swing === (fromRear ? "right" : "left"))
          addMount(bay.index, { swing: fromRear ? "right" : "left", hingeCount: 2, doorHeight: furniture.height - 6 });
        if (count === 2 || swing === (fromRear ? "left" : "right"))
          addMount(bay.index + 1, { swing: fromRear ? "left" : "right", hingeCount: 2, doorHeight: furniture.height - 6 });
      }
    }
  }
  for (let index = 0; index <= bays.length; index++) {
    const inner = index > 0 && index < bays.length;
    const name = inner ? "Lateral interno isla" : index ? "Lateral isla derecho" : "Lateral isla izquierdo";
    const color = inner ? furniture.interiorColor : furniture.exteriorColor;
    addPiece(groups.pieces, name, inner ? height : furniture.height, inner && access !== "both" ? furniture.depth - t : furniture.depth, 1, color,
      sides[index].length ? { cabinetMount: { mounts: sides[index], shelfTops: [] } } : {});
  }
  addHardware(groups, "Paquete patas regulables", furniture.width >= 900 ? 2 : 1);
}

function calculateBaseCabinetMaterials(furniture, groups, island = null) {
  const internalWidth = Math.max(1, furniture.width - BOARD.thickness * 2);
  const rear = island?.rear;
  const plateBack = island?.back === "board";
  const standardBase = !island;
  const recessedBack = standardBase && furniture.backMount === "inset";
  const caseDepth = Math.max(1, furniture.depth - (plateBack ? BOARD.thickness : 0));
  const frontDepth = rear ? Math.floor(caseDepth / 2) : caseDepth;
  const internalDrawers = standardBase && !rear && furniture.modelId !== "base-hob" ? pantryDrawerLayout(furniture) : [];
  const internalGuideLength = internalDrawers.length ? fittingGuideLength(frontDepth - 50) : null;
  const drawerBlocks = internalDrawers.map(row => [row.bottom, row.bottom + row.height]);
  if (internalGuideLength) furniture = { ...furniture, internalGuideLength, drawerBlocks,
    internalGuideLevels: internalDrawers.map(row => row.bottom + row.height / 2) };
  const splitWidth = !rear && !island && !internalGuideLength && furniture.modelId !== "base-hob" && cabinetContentMode(furniture) !== "drawers" && furniture.width >= 900;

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
        if (cabinetContentMode(face) !== "doors" || count > 2 || (count === 1 && swing !== (face.doorSwing || "left"))) return [];
        return [{ swing, fromRear, hingeCount: 2, doorHeight: face.height - 6 }];
      });
      addPiece(groups.pieces, `Lateral bajo mesada ${side}`, furniture.height, caseDepth, 1,
        visible ? furniture.exteriorColor : furniture.interiorColor,
        mounts.length ? { cabinetMount: { mounts, shelfTops: [] } } : {});
    }
  } else {
    const side = furniture.modelId === "base-hob" ? { ...furniture, mountHeight: baseFrontHeight(furniture) } : furniture;
    addCabinetLaterals(groups, "Lateral bajo mesada", furniture.height, caseDepth, side, 2);
  }
  addPiece(groups.pieces, "Piso", internalWidth, caseDepth, 1, furniture.interiorColor);
  if (furniture.modelId !== "base-hob" && (furniture.topConstruction === "full" || recessedBack)) {
    addPiece(groups.pieces, "Techo", internalWidth, caseDepth, 1, furniture.interiorColor);
  } else {
    addPiece(groups.pieces, "Travesano superior", internalWidth, 80, 2, furniture.interiorColor);
  }
  if (splitWidth) {
    addPiece(groups.pieces, "Lateral interno", furniture.height - BOARD.thickness * 2, Math.max(1, caseDepth - 20), 1, furniture.interiorColor);
  }

  if (furniture.modelId === "base-hob") {
    addPiece(groups.pieces, "Estante fijo porta anafe", internalWidth, caseDepth, 1, furniture.interiorColor);
    if (furniture.hobCover && cabinetContentMode(furniture) !== "doors") addPiece(groups.pieces, "Tapa de acceso porta anafe", internalWidth, HOB_SHELF_DROP, 1, furniture.frontColor);
  }

  addBaseCabinetFace(furniture, groups, internalWidth, frontDepth, splitWidth, Boolean(rear), standardBase ? (recessedBack ? 29 : 10) : 20, standardBase);
  if (internalGuideLength) addGenericDrawerSet(groups, internalWidth, frontDepth, furniture.interiorColor, furniture.interiorColor, {
    smallCount: internalDrawers.length, largeCount: 0, smallFrontHeight: internalDrawers[0].height
  });
  if (rear) addBaseCabinetFace(rear, groups, internalWidth, caseDepth - frontDepth, false, true);
  if (plateBack) {
    addPiece(groups.pieces, "Fondo de placa isla", furniture.width, furniture.height, 1, furniture.exteriorColor);
  } else if (!island) {
    const backHeight = furniture.height - BOARD.thickness * 2 + 14;
    addPiece(groups.backs, recessedBack ? "Fondo encastrado 3mm" : "Fondo mueble 3mm",
      recessedBack ? internalWidth + 14 : Math.max(1, furniture.width - (standardBase ? 6 : 0)),
      recessedBack ? backHeight : Math.max(1, furniture.height - (standardBase ? 6 : 0)), 1, "Fondo 3mm");
    if (recessedBack) for (const piece of groups.pieces) {
      if (/^Lateral bajo mesada|^Piso$|^Techo$/i.test(piece.item)) piece.backGroove = { offset: 15, width: 4, depth: 8 };
    }
  }
  addHardware(groups, "Paquete patas regulables", Math.max(1, Math.ceil((furniture.width >= 900 ? 6 : 4) / 4)));
}

function addBaseCabinetFace(furniture, groups, internalWidth, depth, splitWidth, doubleFront, shelfInset = 20, fitted = false) {
  const contentMode = cabinetContentMode(furniture);
  const doorCount = contentMode === "doors" ? Math.max(1, furniture.doorCount || (furniture.width >= 700 ? 2 : 1)) : 0;
  const hasDrawers = contentMode === "drawers";
  const shelvesPerSpan = hasDrawers || furniture.modelId === "base-hob" ? 0 : Math.max(0, Number(furniture.shelves ?? 1));
  const shelfQuantity = shelvesPerSpan * (splitWidth ? 2 : 1);
  const shelfWidth = splitWidth ? Math.max(1, (internalWidth - BOARD.thickness) / 2) : internalWidth;
  addPiece(groups.pieces, "Estante", shelfWidth, Math.max(1, depth - shelfInset), shelfQuantity, furniture.interiorColor);

  if (hasDrawers && depth >= (doubleFront ? 200 : 301)) {
    const accessory = fitted && pulloutAccessory(furniture);
    if (accessory) {
      const trays = accessory === "spice" ? 2 : 1;
      addGenericDrawerSet(groups, internalWidth, depth, furniture.frontColor, furniture.interiorColor,
        { smallCount: trays, largeCount: 0, omitFronts: true, guideCount: 1 });
      const panel = doorPanelDimensions(furniture.width - 6, furniture.height - 6, furniture.handles, true);
      addPiece(groups.pieces, accessory === "bin" ? "Frente portacesto" : "Frente especiero", panel.width, panel.height, 1, furniture.frontColor);
      addOpeningHardware(groups, furniture.handles, panel.width, 1, furniture.handleProfile, furniture.handleFinish);
      if (accessory === "bin") addHardware(groups, "Cesto de basura", 1);
      return;
    }
    const fronts = fitted ? baseDrawerLayout(furniture, baseFrontHeight(furniture)) : null;
    if (fronts && !fronts.length) return;
    const cutlery = fronts && hiddenCutlerySlot({ ...furniture, depth }, fronts);
    addGenericDrawerSet(groups, internalWidth, depth, furniture.frontColor, furniture.interiorColor, {
      frontWidth: fitted ? furniture.width - 6 : undefined,
      largeFrontHeight: fronts?.find(front => front.kind === "large")?.height ?? 285,
      smallFrontHeight: fronts?.find(front => front.kind === "small")?.height,
      handles: furniture.handles,
      handleProfile: furniture.handleProfile,
      handleFinish: furniture.handleFinish,
      smallCount: fronts ? fronts.filter(front => front.kind === "small").length : furniture.drawerSmall,
      largeCount: fronts ? fronts.filter(front => front.kind === "large").length - Number(Boolean(cutlery)) : furniture.drawerLarge
    });
    if (cutlery) {
      addGenericDrawerSet(groups, internalWidth, depth, furniture.frontColor, furniture.interiorColor,
        { smallCount: 2, largeCount: 0, omitFronts: true });
      const faceWidth = Math.max(1, furniture.width - 6);
      const faceHeight = doorPanelDimensions(faceWidth, cutlery.front.height, furniture.handles, true).height;
      addPiece(groups.pieces, "Frente cajon grande", faceWidth, faceHeight, 1, furniture.frontColor);
      addOpeningHardware(groups, furniture.handles, faceWidth, 1, furniture.handleProfile, furniture.handleFinish);
    }
  } else if (doorCount) {
    const front = { ...furniture, height: baseFrontHeight(furniture) };
    addCabinetDoors(groups, front, doorCount, 2);
    addOpeningHardware(groups, furniture.handles, front.height - 6, doorCount, furniture.handleProfile, furniture.handleFinish);
  }

  if (shelfQuantity) addHardware(groups, "Posa estante", shelfQuantity * 4);
}

function calculateWallCabinetMaterials(furniture, groups, lift = false, microwave = false, type = "") {
  const internalWidth = Math.max(1, furniture.width - BOARD.thickness * 2);
  const internalHeight = Math.max(1, furniture.height - BOARD.thickness * 2);
  const hasInternal = !lift && !microwave && furniture.width >= 900;
  const inset = furniture.backMount === "inset";
  const contentMode = cabinetContentMode(furniture);
  const doorCount = !microwave && contentMode === "doors" ? Math.max(1, furniture.doorCount || (furniture.width >= 700 ? 2 : 1)) : 0;
  const folding = foldingLiftFront(type, { ...furniture, contentMode, doorCount });
  const simpleLift = type === "alacena" && furniture.doorOpening === "lift" && doorCount > 0;
  const shelvesPerSpan = Math.max(0, Number(furniture.shelves ?? 1));
  const spans = hasInternal ? 2 : 1;
  const shelfWidth = spans === 2 ? Math.max(1, (internalWidth - BOARD.thickness) / 2) : internalWidth;

  addCabinetLaterals(groups, lift ? (type === "sobreDespensero" ? "Lateral sobredespensero" : "Lateral sobrearmario") : microwave ? "Lateral porta microondas" : "Lateral alacena", furniture.height, furniture.depth, furniture, lift || microwave || folding || simpleLift ? 0 : 2);
  addPiece(groups.pieces, "Piso", internalWidth, microwave ? MICROWAVE_FLOOR_DEPTH : furniture.depth, 1, furniture.exteriorColor);
  addPiece(groups.pieces, "Techo", internalWidth, furniture.depth, 1, furniture.interiorColor,
    lift && doorCount ? { cabinetMount: { lift: true, doorCount, cabinetWidth: furniture.width } } : {});
  if (hasInternal) addPiece(groups.pieces, "Lateral interno", internalHeight, Math.max(1, furniture.depth - (inset ? 21 : 5)), 1, furniture.interiorColor);
  addPiece(groups.pieces, "Estante", shelfWidth, Math.max(1, furniture.depth - (inset ? 26 : 10)), shelvesPerSpan * spans, furniture.interiorColor);

  if (folding) {
    addPiece(groups.pieces, "Puerta plegable superior", folding.width, folding.height, 1, furniture.frontColor);
    addDoorPanel(groups, furniture, "Puerta plegable inferior", folding.width, folding.height, 1, { doorSwing: "up" });
    addHardware(groups, FOLDING_LIFT_KIT, 1);
  } else if (doorCount && (lift || simpleLift)) {
    addDoorPanel(groups, furniture, "Puerta elevable", furniture.width / doorCount - 3, furniture.height - 6,
      doorCount, { doorSwing: "up", hingeCount: lift ? 2 : undefined });
    addHardware(groups, "Bisagra", doorCount * 2);
    addHardware(groups, "Brazo amortiguador", doorCount);
  } else if (doorCount) addCabinetDoors(groups, furniture, doorCount, 2);
  addFullCabinetBack(furniture, groups, 12);
  addHardware(groups, "Colgador alacena", !lift && furniture.width >= 900 ? 3 : 2);
  addHardware(groups, "Posa estante", shelvesPerSpan * spans * 4);
  if (doorCount) addOpeningHardware(groups, furniture.handles, folding?.width ?? (lift || simpleLift ? furniture.width / doorCount - 3 : furniture.height - 6), folding ? 1 : doorCount, furniture.handleProfile, furniture.handleFinish);
}

function addFullCabinetBack(furniture, groups, offset) {
  if (furniture.backMount !== "inset") {
    addPiece(groups.backs, "Fondo mueble 3mm", Math.max(1, furniture.width - 2), Math.max(1, furniture.height - 2), 1, "Fondo 3mm");
    return;
  }
  const deduction = 2 * (BOARD.thickness - 7);
  addPiece(groups.backs, "Fondo encastrado 3mm", Math.max(1, furniture.width - deduction), Math.max(1, furniture.height - deduction), 1, "Fondo 3mm");
  for (const piece of groups.pieces) {
    if (/^Lateral (?!interno|cajon)|^Piso$|^Techo$/i.test(piece.item)) piece.backGroove = { offset, width: 4, depth: 8 };
  }
}

function calculatePantryMaterials(furniture, groups, type) {
  const internalWidth = Math.max(1, furniture.width - BOARD.thickness * 2);
  const internalHeight = Math.max(1, furniture.height - BOARD.thickness * 2);
  const contentMode = cabinetContentMode(furniture);
  const doorCount = contentMode === "doors" ? Math.max(1, furniture.doorCount || (furniture.width >= 800 ? 2 : 1)) : 0;
  const hasDrawers = (type === "despensero" || type === "armario") && furniture.depth > 300 && contentMode === "drawers";
  const defaultShelves = type === "escobero" ? 1 : type === "armario" ? 3 : 4;
  const shelfCount = Math.max(0, Number(furniture.shelves ?? defaultShelves));
  const typeLabel = type === "escobero" ? "escobero" : type === "armario" ? "armario" : "despensero";
  const internalDrawers = type === "despensero" ? pantryDrawerLayout(furniture) : [];
  const internalGuideLength = internalDrawers.length ? fittingGuideLength(furniture.depth - 50) : null;
  const drawerBlocks = internalDrawers.map(row => [row.bottom, row.bottom + row.height]);

  addCabinetLaterals(groups, `Lateral ${typeLabel}`, furniture.height, furniture.depth,
    { ...furniture, doorCount, shelves: shelfCount, shelfTop: furniture.shelfTop ?? (type === "escobero" && shelfCount === 1 ? 300 : null),
      internalGuideLength, internalGuideLevels: internalDrawers.map(row => row.bottom + row.height / 2), drawerBlocks }, 4);
  addPiece(groups.pieces, "Piso / Techo", internalWidth, furniture.depth, 2, furniture.interiorColor);
  const effectiveShelves = hasDrawers ? Math.max(0, shelfCount - 1) : shelfCount;
  const hasDivider = type === "escobero" && furniture.internalDivider;
  const shelfWidth = hasDivider ? Math.max(1, (internalWidth - BOARD.thickness) / 2) : internalWidth;
  if (hasDivider) addPiece(groups.pieces, "Lateral interno escobero", internalHeight, furniture.depth, 1, furniture.interiorColor);
  if (effectiveShelves) addPiece(groups.pieces, "Estante", shelfWidth, Math.max(1, furniture.depth - 20), effectiveShelves, furniture.interiorColor);

  if (hasDrawers) {
    addGenericDrawerSet(groups, internalWidth, furniture.depth, furniture.frontColor, furniture.interiorColor, {
      largeFrontHeight: 300,
      handles: furniture.handles,
      handleProfile: furniture.handleProfile,
      handleFinish: furniture.handleFinish,
      smallCount: furniture.drawerSmall || 1,
      largeCount: furniture.drawerLarge || 1
    });
  }

  if (internalDrawers.length) addGenericDrawerSet(groups, internalWidth, furniture.depth, furniture.interiorColor, furniture.interiorColor, {
    smallCount: internalDrawers.length, largeCount: 0, smallFrontHeight: internalDrawers[0].height
  });
  if (doorCount) addCabinetDoors(groups, { ...furniture, drawerBlocks, shelves: shelfCount,
    shelfTop: furniture.shelfTop ?? (type === "escobero" && shelfCount === 1 ? 300 : null) }, doorCount, 4);
  addPiece(groups.backs, "Fondo mueble 3mm", Math.max(1, furniture.width - 2), Math.max(1, furniture.height - 2), 1, "Fondo 3mm");
  addHardware(groups, "Paquete patas regulables", 1);
  addHardware(groups, "Posa estante", shelfCount * 4);
  if (doorCount) addOpeningHardware(groups, furniture.handles, furniture.height - 6, doorCount, furniture.handleProfile, furniture.handleFinish);
}

function calculateCornerCabinetMaterials(furniture, groups) {
  const internalWidth = Math.max(1, furniture.width - BOARD.thickness * 2);
  const shelfDepth = Math.max(1, furniture.depth - 20);
  const contentMode = cabinetContentMode(furniture);
  const doorCount = contentMode === "doors" ? Math.max(1, Number(furniture.doorCount || 1)) : 0;

  addCabinetLaterals(groups, "Lateral esquinero", furniture.height, furniture.depth, { ...furniture, doorCount }, 2);
  addPiece(groups.pieces, "Piso / Techo esquinero", internalWidth, furniture.depth, 2, furniture.interiorColor);
  addPiece(groups.pieces, "Estante esquinero", internalWidth, shelfDepth, Math.max(1, Number(furniture.shelves || 1)), furniture.interiorColor);
  if (doorCount) addCabinetDoors(groups, furniture, doorCount, 2);
  addPiece(groups.backs, "Fondo mueble 3mm", Math.max(1, furniture.width - 2), Math.max(1, furniture.height - 2), 1, "Fondo 3mm");
  addHardware(groups, "Paquete patas regulables", 1);
  addHardware(groups, "Posa estante", Math.max(1, Number(furniture.shelves || 1)) * 4);
  if (doorCount) addOpeningHardware(groups, furniture.handles, furniture.height - 6, doorCount);
}

function calculateApplianceCabinetMaterials(furniture, groups, type) {
  if (type === "portaMicroondas") {
    calculateWallCabinetMaterials(furniture, groups, false, true);
    return;
  }
  const internalWidth = Math.max(1, furniture.width - BOARD.thickness * 2);
  const rearInset = furniture.backMount === "inset" ? 19 : 0;
  const doorCount = cabinetContentMode(furniture) === "drawers" ? 0 : Math.min(2, Math.max(1, furniture.doorCount));
  const lowerHeight = OVEN_LOWER_TOP;
  const upperHeight = furniture.height - OVEN_UPPER_TOP;
  const lower = { ...furniture, height: lowerHeight, depth: furniture.depth - rearInset, contentMode: doorCount ? "doors" : "drawers", doorCount, shelves: doorCount ? 1 : 0 };
  addCabinetLaterals(groups, "Lateral porta horno", furniture.height, furniture.depth, { ...lower, mountHeight: lowerHeight }, 2);
  addPiece(groups.pieces, "Piso", internalWidth, furniture.depth, 1, furniture.interiorColor);
  const upperDoors = upperHeight >= 100 ? (furniture.width > 603 ? 2 : 1) : 0;
  const lateralUpper = furniture.ovenUpperOpening === "side";
  addPiece(groups.pieces, "Techo", internalWidth, furniture.depth, 1, furniture.interiorColor,
    upperDoors && !lateralUpper ? { cabinetMount: { lift: true, doorCount: upperDoors, cabinetWidth: furniture.width } } : {});
  if (furniture.height > OVEN_LOWER_TOP)
    addPiece(groups.pieces, "Entrepiso porta horno", internalWidth, furniture.depth - rearInset, furniture.height > OVEN_UPPER_TOP ? 2 : 1, furniture.interiorColor);
  addBaseCabinetFace(lower, groups, internalWidth, lower.depth, false, false, 10, true);
  if (upperDoors) {
    if (lateralUpper) {
      const upper = { ...furniture, width: furniture.width, height: upperHeight, doorSwing: furniture.ovenUpperSwing,
        shelves: 1, shelfTop: null };
      addCabinetDoors(groups, upper, upperDoors, 2, "Puerta superior batiente porta horno");
      addOpeningHardware(groups, furniture.handles, upperHeight - 6, upperDoors, furniture.handleProfile, furniture.handleFinish);
      const side = furniture.ovenUpperSwing === "right" ? "derecho" : "izquierdo";
      const pieces = groups.pieces;
      const mark = (piece, suffix) => upperDoors === 2 || suffix === side
        ? { ...piece, cabinetMount: { ...piece.cabinetMount, upperDoorHeight: upperHeight - 6,
          upperHingeBlocks: cabinetHingeBlocks(upper)?.map(block => block.map(y => y + OVEN_UPPER_TOP)) } } : piece;
      const combined = pieces.findIndex(piece => piece.item === "Lateral porta horno");
      if (combined >= 0) {
        const piece = pieces[combined];
        pieces.splice(combined, 1, ...["izquierdo", "derecho"].map(suffix =>
          mark({ ...piece, item: `${piece.item} ${suffix}`, quantity: 1 }, suffix)));
      } else for (const [index, piece] of pieces.entries()) {
        if (/^Lateral porta horno (izquierdo|derecho)$/.test(piece.item)) pieces[index] = mark(piece, piece.item.split(" ").at(-1));
      }
    } else {
      addDoorPanel(groups, furniture, "Puerta elevable porta horno", furniture.width / upperDoors - 3, upperHeight - 6, upperDoors, { doorSwing: "up", hingeCount: 2 });
      addOpeningHardware(groups, furniture.handles, furniture.width / upperDoors - 3, upperDoors, furniture.handleProfile, furniture.handleFinish);
      addHardware(groups, "Bisagra", upperDoors * 2);
      addHardware(groups, "Brazo amortiguador", upperDoors);
    }
    addPiece(groups.pieces, "Estante superior porta horno", internalWidth, furniture.depth - rearInset - 10, 1, furniture.interiorColor);
    addHardware(groups, "Posa estante", 4);
  }
  const centers = [...(doorCount ? [lowerHeight / 2 - 11] : []),
    ...(upperDoors ? [Math.round(OVEN_UPPER_TOP + upperHeight / 2 - 11)] : [])];
  for (const piece of groups.pieces) if (/^Lateral porta horno/i.test(piece.item)) piece.shelfSupportCenters = centers;
  addFullCabinetBack(furniture, groups, 15);
  addHardware(groups, "Paquete patas regulables", furniture.width >= 900 ? 2 : 1);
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

function addDoorPanel(groups, furniture, label, width, height, quantity, extra) {
  const panel = doorPanelDimensions(width, height, furniture.handles, extra.doorSwing === "up");
  addPiece(groups.pieces, label, panel.width, panel.height, quantity, furniture.frontColor, extra);
}

function addCabinetDoors(groups, furniture, count, hingeCount, label = "Puerta batiente") {
  const width = Math.max(1, furniture.width / count - 3);
  const height = Math.max(1, furniture.height - 6);
  const leaves = count === 1 ? [[furniture.doorSwing === "right" ? "right" : "left", 1]] :
    [["left", Math.ceil(count / 2)], ["right", Math.floor(count / 2)]];
  for (const [swing, quantity] of leaves) {
    addDoorPanel(groups, furniture, label, width, height, quantity, {
      doorSwing: swing, hingeCount, drawerBlocks: cabinetHingeBlocks(furniture)
    });
  }
  addHardware(groups, "Bisagra", count * hingeCount);
}

function cabinetHingeBlocks(furniture, height = furniture.height) {
  const count = furniture.modelId === "base-hob" ? 0 : Math.min(100, Math.max(0, Math.floor(Number(furniture.shelves ?? 0))));
  const blocks = [...(furniture.drawerBlocks || [])];
  if (furniture.modelId === "base-hob" && cabinetContentMode(furniture) === "doors") {
    const shelfTop = height - HOB_SHELF_DROP;
    blocks.push([shelfTop - BOARD.thickness, shelfTop]);
  }
  for (let index = 0; index < count; index++) {
    const fromTop = (count === 1 ? furniture.shelfTop : null) ?? height * (index + 1) / (count + 1);
    const top = height - fromTop;
    blocks.push([top - BOARD.thickness, top]);
  }
  return blocks.length ? blocks : undefined;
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
  const mountHeight = furniture.mountHeight || height;
  const doorHeight = mountHeight - 6;
  const doorWidth = furniture.width / count - 3;
  const guideLength = fittingGuideLength((furniture.mountHeight ? furniture.depth : depth) - 50);
  if (hingeCount && guideLength && depth > 300 && cabinetContentMode(furniture) === "drawers") {
    let guideLevels;
    if (item === "Lateral bajo mesada" && pulloutAccessory(furniture)) guideLevels = [53];
    else if ((item === "Lateral bajo mesada" && !furniture.rear && furniture.wallId !== "island") || item === "Lateral porta horno") {
      const fronts = baseDrawerLayout(furniture, mountHeight);
      const cutlery = hiddenCutlerySlot(furniture, fronts, mountHeight);
      guideLevels = fronts.flatMap((front, index) => index === cutlery?.index ? cutlery.guides : [front.center]);
    } else guideLevels = cabinetDrawerGuideLevels(furniture, mountHeight, hingeCount === 2 ? 285 : 300);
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
    for (const [swing, side, visible] of [["left", "izquierdo", furniture.visibleLeft], ["right", "derecho", furniture.visibleRight]]) {
      const hinged = count === 2 || swing === (furniture.doorSwing || "left");
      const internalGuides = furniture.internalGuideLength ? { length: furniture.internalGuideLength, levels: furniture.internalGuideLevels } : null;
      const cabinetMount = hinged || internalGuides ? { swing, hingeCount: hinged ? hingeCount : 0, doorHeight, shelfTops,
        doorInset: furniture.mountHeight ? 3 : undefined,
        drawerBlocks: cabinetHingeBlocks(furniture, mountHeight), internalGuides } : undefined;
      addPiece(groups.pieces, `${item} ${side}`, height, depth, 1,
        visible ? furniture.exteriorColor : furniture.interiorColor, { cabinetMount });
    }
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
  const frontWidth = Math.max(1, options.frontWidth ?? drawerWidth - 8);
  const frontHeight = height => doorPanelDimensions(frontWidth, height, options.handles, true).height;
  if (smallCount) {
    if (!options.omitFronts) addPiece(groups.pieces, "Frente cajon chico", frontWidth, frontHeight(options.smallFrontHeight ?? 140), smallCount, frontColor);
    addPiece(groups.pieces, "Lateral cajon chico", 100, drawerDepth, smallCount * 2, insideColor);
    addPiece(groups.pieces, "Trasera cajon", backWidth, 100, smallCount * 2, insideColor);
  }
  if (largeCount) {
    addPiece(groups.pieces, "Frente cajon grande", frontWidth, frontHeight(options.largeFrontHeight || 300), largeCount, frontColor);
    addPiece(groups.pieces, "Lateral cajon grande", 200, drawerDepth, largeCount * 2, insideColor);
    addPiece(groups.pieces, "Trasera cajon", backWidth, 200, largeCount * 2, insideColor);
  }
  const totalDrawers = smallCount + largeCount;
  if (options.handles) addOpeningHardware(groups, options.handles, frontWidth, totalDrawers, options.handleProfile, options.handleFinish);
  addPiece(groups.backs, "Fondo cajon 3mm", backWidth + 12, Math.max(1, drawerDepth - 25), totalDrawers, "Fondo 3mm");
  addHardware(groups, "Guias telescopicas / cierre suave", options.guideCount ?? totalDrawers, fittingGuideLength(drawerDepth) || "-");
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
  if (type === "cubreHeladera") return { width: 737, height: 1898.5, depth: 650 };
  if (type === "alacena") return { width: 600, height: 600, depth: 330 };
  if (type === "despensero" || type === "escobero") return { width: 600, height: type === "despensero" ? 1990 : 1900, depth: type === "despensero" ? 570 : 560 };
  if (type === "armario") return { width: 600, height: 1400, depth: 560 };
  if (type === "portaMicroondas") return { width: 600, height: 400, depth: 330 };
  if (type === "sobreArmario") return { width: 600, height: 500, depth: 560 };
  if (type === "sobreDespensero") return { width: 600, height: 350, depth: 560 };
  if (type === "portaHorno") return { width: 600, height: 1990, depth: 570 };
  if (type === "esquinero") return { width: 900, height: 720, depth: 900 };
  if (type === "escritorio") return { width: 1200, height: 750, depth: 550 };
  if (type === "repisa") return { width: 800, height: 700, depth: 300 };
  if (type === "libre") return { width: 600, height: 600, depth: 400 };
  return { width: 600, height: 720, depth: type === "bajoMesada" ? 570 : 560 };
}

function normalizeHandle(value) {
  const text = String(value || "").toLowerCase();
  if (text === "none" || text.includes("sin tirador")) return "none";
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
  const key = [material.item, material.length, material.width, material.color, material.unit, material.doorSwing || "", material.sourceCellIndex ?? "", material.hingeSide || "", material.hingeCount || "", JSON.stringify(material.cabinetMount || null), material.frontEdgeColor || "", JSON.stringify(material.backGroove || null), JSON.stringify(material.shelfSupportCenters || null), JSON.stringify(material.shelfSupportXs || null), JSON.stringify(material.drawerBlocks || null)].join("|");
  const ledKey = key + (material.thickness ? "|thickness:" + material.thickness : "") + (material.bottomEdgeColor ? "|bottom:" + material.bottomEdgeColor : "") +
    (material.ledGrooves?.length ? "|" + JSON.stringify(material.ledGrooves) : "");
  const current = list.find(item => item.key === ledKey);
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
    key: ledKey,
    item: material.item,
    length: material.length,
    width: material.width,
    quantity: Number(material.quantity),
    color: material.color || "-",
    unit: material.unit || "u"
  };
  if (material.doorSwing) next.doorSwing = material.doorSwing;
  if (material.frontEdgeColor) next.frontEdgeColor = material.frontEdgeColor;
  if (material.thickness) next.thickness = material.thickness;
  if (material.bottomEdgeColor) next.bottomEdgeColor = material.bottomEdgeColor;
  if (material.backGroove) next.backGroove = material.backGroove;
  if (material.ledGrooves) next.ledGrooves = material.ledGrooves;
  if (material.shelfSupportCenters) next.shelfSupportCenters = material.shelfSupportCenters;
  if (material.shelfSupportXs) next.shelfSupportXs = material.shelfSupportXs;
  if (material.shelfSupportBothFaces) next.shelfSupportBothFaces = true;
  if (material.drawerBlocks) next.drawerBlocks = material.drawerBlocks;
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
    quantity: Number(material.quantity),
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
