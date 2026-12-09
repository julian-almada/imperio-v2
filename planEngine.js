import { BOARD } from "../domain.js";
import { freePanel, freePanelBox } from "./freeFurniture.js";
import { hasDrawerBaseShelf } from "./placardDrawer.js";
import { islandAccess, islandBays } from "./island.js";
import { blindCornerFront, splitKitchenDoorModule } from "./kitchenDoors.js";
import { foldingLiftFront } from "./foldingLift.js";
import { baseDrawerLayout } from "./baseDrawers.js";
import { baseFrontHeight, HOB_SHELF_DROP } from "./baseCabinet.js";
import { kitchenSupportHeight, OVEN_UPPER_TOP, pulloutAccessory } from "./baseCabinet.js";
import { wallSurveyPoints } from "./siteSurvey.js";
import { islandWorkspaceWidth } from "./kitchenRoom.js";
import { fittingGuideLength } from "./mountingHardware.js";
import { calculateMaterialsFromForm } from "./materialEngine.js";
import { wardrobeMemberForm, wardrobeMembers } from "./wardrobeAssembly.js";

const A4_VERTICAL = { width: 210, height: 297 };

export function findMountingHoleConflicts(plans) {
  return plans.flatMap(plan => {
    const holes = (plan.operations || []).filter(operation => operation.type === "hole");
    const result = [];
    const rotated = ["side", "drawer-side", "floor-top"].includes(plan.kind);
    const maxX = Number(rotated ? plan.width : plan.length);
    const maxY = Number(rotated ? plan.length : plan.width);
    for (const hole of holes) {
      if (!/bisagra|gu[ií]a/i.test(hole.label || "")) continue;
      const radius = Number(hole.diameter) / 2;
      if (hole.x - radius < 0 || hole.y - radius < 0 || Number(hole.x) + radius > maxX || Number(hole.y) + radius > maxY) {
        result.push({ planId: plan.id, title: plan.title, a: hole.id, b: "borde", labels: [hole.label, "Borde de pieza"] });
      }
    }
    if (plan.cabinetMount && !plan.cabinetMount.lift) {
      for (const hole of holes.filter(item => /base bisagra/i.test(item.label || ""))) {
        const y = plan.length - hole.y;
        for (const shelfTop of plan.cabinetMount.shelfTops || []) {
          const radius = Number(hole.diameter) / 2;
          if (y + radius > shelfTop && y - radius < shelfTop + BOARD.thickness) {
            result.push({ planId: plan.id, title: plan.title, a: hole.id, b: `estante-${shelfTop}`, labels: [hole.label, "Estante"] });
          }
        }
      }
    }
    for (let i = 0; i < holes.length; i++) {
      for (let j = i + 1; j < holes.length; j++) {
        const a = holes[i];
        const b = holes[j];
        if (![a, b].some(hole => /bisagra|gu[ií]a/i.test(hole.label || ""))) continue;
        if (Math.hypot(a.x - b.x, a.y - b.y) < (Number(a.diameter) + Number(b.diameter)) / 2) {
          result.push({ planId: plan.id, title: plan.title, a: a.id, b: b.id, labels: [a.label, b.label] });
        }
      }
    }
    return result;
  });
}

export function generatePiecePlans(form, materials, edits = {}) {
  const members = wardrobeMembers(form);
  if (members.length) {
    const primary = { ...form, wardrobePlacements: [] };
    const plans = generatePiecePlans(primary, calculateMaterialsFromForm(primary), edits);
    for (const member of members) {
      const memberForm = wardrobeMemberForm(form, member);
      const prefix = `vestidor:${member.id}:`;
      const memberEdits = Object.fromEntries(Object.entries(edits).filter(([key]) => key.startsWith(prefix))
        .map(([key, value]) => [key.slice(prefix.length), value]));
      const label = member.snapshot.name || "Placard agregado";
      const wall = member.wall === "lateral" ? "pared lateral" : "pared principal";
      const memberPlans = generatePiecePlans(memberForm, calculateMaterialsFromForm(memberForm), memberEdits);
      plans.push(...memberPlans.map(plan => ({
        ...plan,
        id: prefix + plan.id,
        title: plan.kind === "front-plan" ? `${label} · ${wall} · ${member.x || 0} mm` : plan.title,
        project: label,
        memberPlacard: memberForm.placard
      })));
    }
    return plans.map((plan, index) => ({ ...plan, number: index + 1 }));
  }
  const furnitureType = form?.selectedFurnitureType || "";
  const placard = form?.placard || {};
  const boards = [...(materials?.pieces || []), ...(materials?.backs || [])];
  const pieces = sortPlanPieces(ensureDividerPlanPieces(
    mergePlanPiecesByGeometry(expandPlanPieces(furnitureType === "cocina" ? boards.flatMap(splitBoardByModule) : boards, placard)),
    placard
  ), furnitureType)
    .filter(piece => isNumeric(piece.length) && isNumeric(piece.width))
    .map((piece, index) => {
      const moduleId = furnitureType === "cocina" ? piece.sources?.[0]?.sourceModuleId : undefined;
      const id = moduleId ? `cocina:${moduleId}:${makePlanId({ ...piece, key: `${piece.key || ""}-${piece.item}` }, 0)}` : makePlanId(piece, index);
      const base = {
        id,
        number: index + 1,
        title: piece.hingeCount && piece.doorSwing !== "up" ? `${piece.item} ${piece.doorSwing === "right" ? "derecha" : "izquierda"}` : piece.item,
        project: furnitureType === "cocina" ? piece.sources?.[0]?.sourceModuleName || "Cocina"
          : furnitureType === "libre" ? "Mueble libre" : form?.furniture?.type || "Mueble",
        color: piece.color || "-",
        quantity: piece.quantity || 1,
        length: Number(piece.length),
        width: Number(piece.width),
        thickness: piece.thickness ?? (piece.item.toLowerCase().includes("fondo") && !/^Fondo de placa/i.test(piece.item) ? 3 : BOARD.thickness),
        sheet: A4_VERTICAL,
        front: needsFrontMark(piece.item),
        kind: classifyPiece(piece.item),
        furnitureType,
        sideRole: piece.sideRole || getSideRole(piece.item),
        floorTopRole: piece.floorTopRole || getFloorTopRole(piece.item),
        doorSwing: piece.doorSwing || getDoorSwing(piece.item),
        hingeCount: piece.hingeCount,
        cabinetMount: piece.cabinetMount,
        backGroove: piece.backGroove,
        ledGrooves: piece.ledGrooves,
        shelfSupportCenters: piece.shelfSupportCenters,
        shelfSupportXs: piece.shelfSupportXs,
        drawerBlocks: piece.drawerBlocks,
        sourceCellIndex: piece.sourceCellIndex,
        hingeSide: piece.hingeSide,
        internalIndex: piece.internalIndex,
        sourceDividerId: piece.sourceDividerId,
        sources: piece.sources || [],
        sourceModuleId: piece.sources?.[0]?.sourceModuleId,
        sourceModuleName: piece.sources?.[0]?.sourceModuleName,
        sourceModuleType: piece.sources?.[0]?.sourceModuleType,
        sourceModuleIndex: piece.sources?.[0]?.sourceModuleIndex,
        sourceWallId: piece.sources?.[0]?.sourceWallId,
        sourceModuleNames: Array.from(new Set(
          (piece.sources || []).map(source => source.sourceModuleName).filter(Boolean)
        )),
        __placardCells: placard.cells || []
      };

      return {
        ...base,
        manualNotches: furnitureType === "placard" ? (form.manualNotches || []).filter(notch =>
          (notch.role && notch.role === base.floorTopRole) ||
          (notch.shelfId && base.sources.some(source => source.sourceShelfId === notch.shelfId))
        ) : [],
        operations: applyOperationEdits(id, withKitchenReferences(base, createOperations(base, placard)), edits[id])
      };
    });

  const singleModules = ["alacena", "bajoMesada"].includes(furnitureType) ? (form.kitchenLayout?.modules?.length
    ? form.kitchenLayout.modules : [{ ...form.furniture, type: furnitureType }]) : [];
  const singleDetailed = singleModules.some(module => module.modelId === "base-hob" || foldingLiftFront(module.type, module) ||
    (module.type === "alacena" && module.doorOpening === "lift" && module.contentMode === "doors") ||
    (module.type === "bajoMesada" && module.contentMode === "drawers"));
  const frontPlans = furnitureType === "cocina"
    ? createKitchenFrontPlans(form)
    : singleDetailed ? createKitchenFrontPlans({ ...form, kitchenLayout: {
      plannerWidth: Math.max(...singleModules.map(module => Number(module.x || 0) + Number(module.width))),
      plannerHeight: Math.max(...singleModules.map(module => Number(module.height) + (module.type === "bajoMesada" ? 100 : 0))),
      modules: singleModules.map((module, index) => ({
        ...module, id: module.id || `mueble-${index + 1}`, name: module.name || (module.type === "alacena" ? "Alacena" : "Bajo mesada"),
        wallId: "principal", y: 0
      }))
    } }).map(plan => ({ ...plan, title: "Plano frontal del mueble", project: form?.furniture?.type || "Mueble", furnitureType }))
    : [createFrontPlan(form, placard, furnitureType)];
  const perspectivePlans = furnitureType === "placard" ? frontPlans.map(plan => ({
    ...plan, id: "plano-perspectiva-mueble", kind: "perspective-plan",
    title: "Perspectiva tecnica del mueble", depth: Number(placard.depth || form?.furniture?.depth || 600)
  })) : [];
  const sections = new Map();
  for (const piece of pieces) {
    const id = furnitureType === "cocina" ? piece.sourceModuleId : undefined;
    if (!sections.has(id)) sections.set(id, []);
    sections.get(id).push(piece);
  }
  if (furnitureType === "cocina") deduplicateKitchenDetails(sections);
  const detailPlans = [...sections].flatMap(([id, parts]) => [
    ...(id ? frontPlans.flatMap(plan => kitchenModuleFront(plan, id, parts[0]?.project)) : []),
    ...parts
  ]);
  return [...frontPlans, ...perspectivePlans, ...detailPlans]
    .map((plan, index) => ({ ...plan, number: index + 1 }));
}

function deduplicateKitchenDetails(sections) {
  const unique = new Map();
  for (const [owner, parts] of sections) {
    sections.set(owner, parts.filter(part => {
      const label = part.kind === "side" ? part.title.replace(/ (izquierdo|derecho)$/i, "") : part.title;
      const operations = part.operations.map(({ id, ...operation }) => JSON.stringify(operation)).sort();
      const key = JSON.stringify([label, part.kind, part.length, part.width, part.thickness, part.front,
        part.backGroove, part.ledGrooves, operations, part.manualNotches]);
      const existing = unique.get(key);
      if (!existing) {
        unique.set(key, part);
        return true;
      }
      if (existing.color !== part.color) existing.color = "Varios";
      existing.quantity += part.quantity;
      existing.sources = [...existing.sources, ...part.sources];
      existing.sourceModuleNames = [...new Set([...existing.sourceModuleNames, ...part.sourceModuleNames])];
      if (part.kind === "side" && existing.title !== part.title) existing.title = label;
      return false;
    }));
  }
}

function splitBoardByModule(board) {
  if (!board.sources?.some(source => source.sourceModuleId)) return [board];
  const modules = new Map();
  let remaining = board.quantity;
  for (const source of board.sources) {
    const id = source.sourceModuleId;
    const entry = modules.get(id) || { ...board, sources: [], quantity: 0 };
    entry.sources.push(source);
    const quantity = source.quantity || 1;
    entry.quantity += quantity;
    remaining -= quantity;
    modules.set(id, entry);
  }
  if (remaining > 0) {
    const common = modules.get(undefined) || { ...board, sources: [], quantity: 0 };
    common.quantity += remaining;
    modules.set(undefined, common);
  }
  return [...modules.values()];
}

function kitchenModuleFront(plan, id, project) {
  const modules = plan.modules.filter(module => module.id === id || module.id?.startsWith(`${id}-vano-`));
  if (!modules.length) return [];
  const left = Math.min(...modules.map(module => module.x));
  const length = Math.max(...modules.map(module => module.x + module.width)) - left;
  const width = Math.max(...modules.map(module => module.height + kitchenSupportHeight(module.type)));
  return [{
    ...plan, id: `${plan.id}-modulo-${id}`, project: project || modules[0].name || "Mueble",
    title: plan.wall.rearView ? "Vista posterior del mueble" : "Plano frontal del mueble",
    length, width, sourceModuleId: id, sourceModuleName: project,
    sheet: length > width ? { width: 297, height: 210 } : A4_VERTICAL,
    modules: modules.map(module => ({ ...module, x: module.x - left, y: 0 })),
    surveyZones: []
  }];
}

function mergePlanPiecesByGeometry(pieces) {
  const map = new Map();
  for (const piece of pieces) {
    const key = [
      piece.item,
      piece.sources?.[0]?.sourceModuleId || "",
      Number(piece.length || 0),
      Number(piece.width || 0),
      piece.thickness || "",
      piece.sideRole || "",
      piece.floorTopRole || "",
      piece.hingeCount ? piece.doorSwing : "",
      piece.hingeCount || "",
      JSON.stringify(piece.cabinetMount || null),
      JSON.stringify(piece.backGroove || null),
      JSON.stringify(piece.ledGrooves || null),
      JSON.stringify(piece.shelfSupportCenters || null),
      JSON.stringify(piece.shelfSupportXs || null),
      JSON.stringify(piece.drawerBlocks || null),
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
    if (piece.sources?.length) existing.sources = [...(existing.sources || []), ...piece.sources];
  }
  return Array.from(map.values());
}

function expandPlanPieces(pieces, placard = {}) {
  return pieces.flatMap(piece => {
    const item = String(piece.item || "").toLowerCase();
    const quantity = Number(piece.quantity || 1);
    if (piece.shelfSupportBothFaces) return [{ ...piece, item: `${piece.item} alacena (ambas caras)` }];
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

function createFrontPlan(form, placard, furnitureType = "placard") {
  if (furnitureType === "libre") {
    const boxes = (form.freePanels || []).map((raw, index) => freePanelBox(freePanel(raw, index)));
    const left = Math.min(0, ...boxes.map(box => box.x));
    const bottom = Math.min(0, ...boxes.map(box => box.y));
    return {
      id: "plano-frontal-mueble", title: "Vista frontal del mueble libre", kind: "front-plan",
      project: "Mueble libre", furnitureType, operations: [], sheet: A4_VERTICAL,
      length: Math.max(1, ...boxes.map(box => box.x + box.w - left)),
      width: Math.max(1, ...boxes.map(box => box.y + box.h - bottom)),
      freeBoxes: boxes.sort((a, b) => a.z - b.z).map(box => ({ ...box, x: box.x - left, y: box.y - bottom }))
    };
  }
  const isPlacard = furnitureType === "placard";
  const furniture = form?.furniture || {};
  const length = Number(isPlacard ? placard.width || 1 : furniture.width || 1);
  const width = Number(isPlacard ? placard.height || 1 : furniture.height || 1);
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
    furnitureType,
    cells: (isPlacard ? placard.cells || [] : [{ id: "modulo-1", width: Math.max(1, length - BOARD.thickness * 2) }]).map(cell => ({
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

function createKitchenFrontPlans(form = {}) {
  const layout = form.kitchenLayout || {};
  const rawMode = layout.mode || "lineal";
  const mode = rawMode === "isla" ? "lineal" : rawMode;
  const modules = Array.isArray(layout.modules) ? layout.modules.flatMap(splitKitchenDoorModule)
    .map((module, index) => ({ ...module, id: module.id || `modulo-${index + 1}` })) : [];
  const includeIsland = Boolean(layout.includeIsland || rawMode === "isla" || modules.some(module => module.type === "isla"));
  const wallSpecs = [
    {
      id: "principal",
      title: "Plano cocina - pared principal",
      width: Number(layout.plannerWidth || form.furniture?.width || 3000),
      height: Number(layout.plannerHeight || form.furniture?.height || 2400)
    }
  ];

  if (mode === "l" || mode === "paredes") {
    wallSpecs.push({
      id: "lateral",
      title: `Plano cocina - pared lateral ${layout.sideWallPosition === "izquierda" ? "izquierda" : "derecha"}`,
      width: Number(layout.plannerSideWidth || 2400),
      height: Number(layout.plannerSideHeight || layout.plannerHeight || form.furniture?.height || 2400)
    });
  }

  if (includeIsland) {
    wallSpecs.push({
      id: "island",
      title: "Plano cocina - isla, frente",
      width: islandWorkspaceWidth(layout),
      height: Number(layout.islandHeight || 900),
      depth: Number(layout.islandDepth || 560)
    });
    if (modules.some(module => module.wallId === "island" && (module.type === "isla" || module.rear))) {
      wallSpecs.push({
        ...wallSpecs[wallSpecs.length - 1],
        id: "island-rear",
        title: "Plano cocina - isla, contrafrente",
        rearView: true
      });
    }
  }

  return wallSpecs.map((wall, index) => {
    const wallModules = modules.filter(module => (module.wallId || "principal") === (wall.rearView ? "island" : wall.id));
    return {
      id: `plano-cocina-${wall.id}`,
      number: index,
      title: wall.title,
      project: "Cocina",
      color: "-",
      quantity: 1,
      length: Math.max(1, wall.width),
      width: Math.max(1, wall.height),
      thickness: BOARD.thickness,
      sheet: wall.width > wall.height ? { width: 297, height: 210 } : A4_VERTICAL,
      front: false,
      kind: "kitchen-front-plan",
      furnitureType: "cocina",
      wall,
      surveyZones: wallSurveyPoints(form, layout.surveyEnvironmentId || form.environments?.[0]?.id, wall.id, wall),
      modules: wallModules.flatMap(module => {
        if (module.type !== "isla" || !module.islandSplit || islandAccess(module) !== "both" || module.width < 900) return [module];
        return islandBays(module).map(bay => ({ ...module, id: `${module.id}-vano-${bay.index + 1}`,
          name: `${module.name || "Isla"} · vano ${bay.index + 1}`, x: Number(module.x || 0) + bay.start, width: bay.span,
          islandAccess: bay.index ? "rear" : "front", doorCount: Math.ceil(bay.span / 603),
          rear: { ...module.rear, doorCount: Math.ceil(bay.span / 603) } }));
      }).map(module => {
        const board = module.type === "isla" && islandAccess(module) === (wall.rearView ? "front" : "rear");
        const face = board ? {} : (wall.rearView ? module.rear : module) || {};
        return {
          id: module.id,
          type: module.type,
          name: module.name,
          x: wall.rearView ? wall.width - Number(module.x || 0) - Number(module.width || 1) : Number(module.x || 0),
          y: Math.min(Number(module.y || 0), Math.max(0, wall.height - Number(module.height || 1) - kitchenSupportHeight(module.type))),
          width: Number(module.width || 1),
          height: Number(module.height || 1),
          depth: Number(module.depth || wall.depth || form.furniture?.depth || 600),
          blindCorner: blindCornerFront(module),
          folding: Boolean(foldingLiftFront(module.type, face)),
          doorCount: face.contentMode === "open" || face.contentMode === "drawers" ? 0 : Number(face.doorCount || 0),
          drawerSmall: face.contentMode && face.contentMode !== "drawers" ? 0 : Number(face.drawerSmall || 0),
          drawerLarge: face.contentMode && face.contentMode !== "drawers" ? 0 : Number(face.drawerLarge || 0),
          drawerFronts: module.type === "portaHorno" && face.contentMode === "drawers"
            ? baseDrawerLayout(face, OVEN_LOWER_TOP).map(drawer => ({ ...drawer, top: drawer.top + module.height - OVEN_LOWER_TOP }))
            : module.type === "bajoMesada" && module.wallId !== "island" && face.contentMode === "drawers"
            ? pulloutAccessory(face) ? [{ top: 3, height: module.height - 6 }] :
              baseDrawerLayout(face, baseFrontHeight(face, Number(module.height))).map(drawer => ({
                ...drawer, top: drawer.top + module.height - baseFrontHeight(face, Number(module.height))
              })) : null,
          fixedShelfDrop: module.modelId === "base-hob" ? HOB_SHELF_DROP : null,
          modelId: module.modelId,
          shelves: module.modelId === "base-hob" ? 0 : Number(face.shelves || 0),
          shelfTop: face.shelfTop ?? null,
        boardBack: board || Boolean(wall.rearView && !module.rear && module.islandBack === "board")
        };
      }),
      operations: []
    };
  });
}

function createOperations(plan, placard) {
  if (plan.furnitureType && plan.furnitureType !== "placard") {
    if (plan.kind === "drawer-side") return createDrawerSideOperations(plan);
    if (plan.cabinetMount?.lift) {
      const { doorCount, cabinetWidth } = plan.cabinetMount;
      const span = cabinetWidth / doorCount;
      return filterPlanOperations(Array.from({ length: doorCount }, (_, door) =>
        [80, span - 60].flatMap((center, hinge) => [20, 53].map((offset, screw) =>
          makeHole(`elevable-base-${door}-${hinge}-${screw}`, plan.width - offset, door * span + center - BOARD.thickness, 2, "Base bisagra elevable"))
        )).flat(), plan);
    }
    if (plan.doorSwing === "up" && plan.hingeCount) {
      return filterPlanOperations([78.5, plan.length - 58.5].flatMap((x, index) => [
        makeHole(`elevable-${index}-cazoleta`, x, plan.width - 23, 35, "Cazoleta bisagra elevable"),
        ...[-22.5, 22.5].map((dx, screw) => makeHole(`elevable-${index}-tornillo-${screw}`, x + dx, plan.width - 31, 2, "Tornillo bisagra elevable"))
      ]), plan);
    }
    if (plan.cabinetMount) {
      if (plan.cabinetMount.mounts) {
        return plan.cabinetMount.mounts.flatMap(({ doorHeight, hingeCount, swing, fromRear, guideLength, guideLevels }, mountIndex) => {
          const face = fromRear ? "trasera" : "delantera";
          const xAt = offset => fromRear ? offset : plan.width - offset;
          if (guideLength) {
            return guideLevels.flatMap((y, index) => cabinetGuideFrontOffsets(guideLength)
              .map((offset, hole) => makeHole(`guia-isla-${face}-${mountIndex}-${index + 1}-${hole + 1}`, xAt(offset), y, 2, `Guia cajon ${face}`)));
          }
          const inset = (plan.length - doorHeight) / 2;
          return doorHingeLevelsFromBottom(doorHeight, hingeCount, swing).flatMap((level, index) =>
            [20, 53].map((offset, hole) => makeHole(
              `base-bisagra-${face}-${mountIndex}-${index + 1}-${hole + 1}`,
              xAt(offset), Math.round(level) + inset, 2, `Base bisagra ${face}`
            ))
          );
        });
      }
      const { doorHeight, hingeCount, swing, guideLength, guideLevels, internalGuides, drawerBlocks, doorInset } = plan.cabinetMount;
      if (guideLength) {
        return guideLevels.flatMap((y, index) => cabinetGuideFrontOffsets(guideLength)
          .map((offset, hole) => makeHole(`guia-cocina-${index + 1}-${hole + 1}`, plan.width - offset, y, 2, "Guia cajon"))
          .filter(operation => operation.x > 0 && operation.x < plan.width));
      }
      const inset = doorInset ?? (plan.length - doorHeight) / 2;
      const guides = internalGuides ? internalGuides.levels.flatMap((y, index) => cabinetGuideFrontOffsets(internalGuides.length)
        .map((offset, hole) => makeHole(`guia-interna-${index + 1}-${hole + 1}`, plan.width - offset, y, 2, "Guia cajon interior"))) : [];
      const hinges = hingeCount ? kitchenHingeLevels(doorHeight, hingeCount, swing, drawerBlocks, inset) : [];
      return [...guides, ...hinges.flatMap((level, index) =>
        [20, 53].map((offset, hole) => makeHole(`base-bisagra-${index + 1}-${hole + 1}`, plan.width - offset, Math.round(level) + inset, 2, "Base bisagra"))
      )];
    }
    return plan.kind === "door" && plan.hingeCount ? createDoorOperations(plan) : [];
  }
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
  if (plan.kind === "door") {
    return createDoorOperations(plan, placard);
  }

  // Las demas reglas se van agregando pieza por pieza, revisadas desde la vista de planos.
  return [];
}

function withKitchenReferences(plan, operations) {
  if (plan.furnitureType === "placard") return operations;
  if (plan.cabinetMount?.upperDoorHeight) {
    const swing = plan.title.endsWith("derecho") ? "right" : "left";
    const levels = kitchenHingeLevels(plan.cabinetMount.upperDoorHeight, 2, swing, plan.cabinetMount.upperHingeBlocks, OVEN_UPPER_TOP + 3);
    operations = [...operations, ...levels.flatMap((level, index) => [20, 53].map((offset, screw) =>
      makeHole(`base-bisagra-superior-${index}-${screw}`, plan.width - offset, Math.round(level) + OVEN_UPPER_TOP + 3, 2, "Base bisagra superior")))];
  }
  const supportPositions = new Map();
  for (const center of plan.shelfSupportCenters || []) {
    for (const y of [center - 40, center, center + 40]) {
      for (const x of plan.shelfSupportXs || [40, plan.width - 50]) {
        if (x < 2.5 || x > plan.width - 2.5 || y < 2.5 || y > plan.length - 2.5) continue;
        const key = `${x}-${y}`;
        supportPositions.set(key, makeHole(`soporte-estante-${key}`, x, y, 5, plan.shelfSupportXs ? "Soporte de estante · ambas caras" : "Soporte regulable de estante"));
      }
    }
  }
  const guideLines = new Map();
  for (const hole of operations.filter(op => op.type === "hole" && /^Guia/i.test(op.label))) {
    guideLines.set(hole.y, {
      id: `referencia-guia-${hole.y}`, type: "guide-line", label: "Referencia de guia",
      x1: 0, x2: plan.width, y1: hole.y, y2: hole.y
    });
  }
  return [...guideLines.values(), ...operations, ...supportPositions.values()];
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

  addSideDoorHingeHoles(holes, plan, placard);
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

  addSideDoorHingeHoles(holes, plan, placard);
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

  addSideDoorHingeHoles(holes, plan, placard);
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

function addSideDoorHingeHoles(holes, plan, placard = {}) {
  if (placard.doors !== "batientes") return;
  if (isDividerSide(plan.title)) return;
  const sideRole = plan.sideRole || getSideRole(plan.title);
  const supported = getSupportedDoorForSidePlan(plan, placard, sideRole);
  if (!supported) return;

  const doorHeight = Math.max(1, getUsefulPlacardHeight(placard) - 8);
  const lateralHeight = Math.max(1, Number(plan.length || 1));
  const overlayBottom = Math.max(0, (doorHeight - lateralHeight) / 2);
  const hingeCount = doorHeight > 1700 || Number(supported.cell?.width || 0) > 500 ? 5 : 4;
  const levelsFromBottom = adjustedDoorHingeLevelsForSide({ ...plan, __existingHoles: holes }, placard, supported, hingeCount);
  const depth = Math.max(1, Number(plan.width || 1));
  const xPositions = [20, 53].map(offsetFromFront => Math.max(1, depth - offsetFromFront));

  levelsFromBottom.forEach((levelFromBottom, hingeIndex) => {
    const baseY = Math.round(Math.max(1, Math.min(lateralHeight - 1, levelFromBottom - overlayBottom)));
    const y = avoidHingeMinifixCollision(holes, xPositions, baseY, lateralHeight);
    xPositions.forEach((x, pointIndex) => {
      holes.push(makeHole(`bisagra-lateral-${supported.cellIndex + 1}-${supported.swing}-${hingeIndex + 1}-${pointIndex + 1}`, x, y, 2, "Bisagra puerta", {
        hideDiameterLabel: hingeIndex > 0 || pointIndex > 0
      }));
    });
  });
}

function avoidHingeMinifixCollision(holes, xPositions, y, lateralHeight) {
  if (!hasHingeCollision(holes, xPositions, y)) return y;
  const shift = y < lateralHeight * .35 ? 45 : y > lateralHeight * .65 ? -45 : y < lateralHeight / 2 ? 45 : -45;
  const firstTry = Math.max(1, Math.min(lateralHeight - 1, y + shift));
  if (!hasHingeCollision(holes, xPositions, firstTry)) return firstTry;
  return Math.max(1, Math.min(lateralHeight - 1, y - shift));
}

function hasHingeCollision(holes, xPositions, y) {
  return holes.some(hole => {
    if (hole.type !== "hole" || Number(hole.diameter || 0) < 10) return false;
    const sameDepth = xPositions.some(x => Math.abs(Number(hole.x || 0) - x) < 24);
    return sameDepth && Math.abs(Number(hole.y || 0) - y) < 34;
  });
}

function adjustedDoorHingeLevelsForSide(sidePlan, placard, supported, hingeCount) {
  const doorHeight = Math.max(1, getUsefulPlacardHeight(placard) - 8);
  const lateralHeight = Math.max(1, Number(sidePlan.length || 1));
  const overlayBottom = Math.max(0, (doorHeight - lateralHeight) / 2);
  const depth = Math.max(1, Number(sidePlan.width || 1));
  const xPositions = [20, 53].map(offsetFromFront => Math.max(1, depth - offsetFromFront));

  return doorHingeLevelsFromBottom(doorHeight, hingeCount, supported.swing).map(levelFromBottom => {
    const baseY = Math.round(Math.max(1, Math.min(lateralHeight - 1, levelFromBottom - overlayBottom)));
    return avoidHingeMinifixCollision(sidePlan.__existingHoles || [], xPositions, baseY, lateralHeight);
  });
}

function adjustedDoorHingeLevelsForDoor(doorPlan, placard, hingeCount) {
  const swing = doorPlan.doorSwing || getDoorSwing(doorPlan.title) || "left";
  const fallback = doorHingeLevelsFromBottom(Number(doorPlan.width || 1), hingeCount, swing);
  const sidePlan = makeDoorSupportSidePlan(doorPlan, placard, swing);
  if (!sidePlan) return fallback;
  const supported = getSupportedDoorForSidePlan(sidePlan, placard, sidePlan.sideRole);
  if (!supported) return fallback;

  const existingHoles = createSideOperationsWithoutDoor(sidePlan, placard);
  const lateralHeight = Math.max(1, Number(sidePlan.length || 1));
  const doorHeight = Math.max(1, getUsefulPlacardHeight(placard) - 8);
  const overlayBottom = Math.max(0, (doorHeight - lateralHeight) / 2);
  return adjustedDoorHingeLevelsForSide({ ...sidePlan, __existingHoles: existingHoles }, placard, supported, hingeCount)
    .map(sideY => Math.round(Math.max(1, Math.min(doorHeight - 1, sideY + overlayBottom))));
}

function makeDoorSupportSidePlan(doorPlan, placard = {}, swing = "left") {
  const cells = placard.cells || [];
  const cellIndex = Math.max(0, Math.min(cells.length - 1, Number(doorPlan.sourceCellIndex || 0)));
  const depth = getPlacardDepthRules(placard).internalBase || Number(placard.depth || 1);
  const length = Math.max(1, getUsefulPlacardHeight(placard) - BOARD.thickness * 2);
  if (!cells.length) return null;

  if (swing === "left") {
    if (cellIndex === 0) return { title: "Lateral terminal izquierdo", kind: "side", sideRole: "left", length, width: depth };
    return { title: `Lateral interno ${cellIndex} - lado B`, kind: "side", sideRole: "internal-right", internalIndex: cellIndex, length, width: depth };
  }

  if (cellIndex === cells.length - 1) return { title: "Lateral terminal derecho", kind: "side", sideRole: "right", length, width: depth };
  return { title: `Lateral interno ${cellIndex + 1} - lado A`, kind: "side", sideRole: "internal-left", internalIndex: cellIndex + 1, length, width: depth };
}

function createSideOperationsWithoutDoor(plan, placard) {
  const safePlacard = { ...placard, doors: "sin" };
  if (isTerminalSide(plan.title)) return createTerminalSideOperations(plan, safePlacard);
  if (isInternalSide(plan.title)) return createInternalSideOperations(plan, safePlacard);
  if (isDividerSide(plan.title)) return createDividerSideOperations(plan, safePlacard);
  return [];
}

function getSupportedDoorForSidePlan(plan, placard = {}, sideRole = "") {
  const cells = placard.cells || [];
  if (!cells.length) return null;
  const role = sideRole || plan.sideRole || getSideRole(plan.title);

  if (role === "left") return doorForCellEdge(cells, 0, "left");
  if (role === "right") return doorForCellEdge(cells, cells.length - 1, "right");
  if (role === "internal-left") {
    const index = Number(plan.internalIndex || extractInternalIndex(plan.title) || 1);
    return doorForCellEdge(cells, index - 1, "right");
  }
  if (role === "internal-right") {
    const index = Number(plan.internalIndex || extractInternalIndex(plan.title) || 1);
    return doorForCellEdge(cells, index, "left");
  }
  return null;
}

function doorForCellEdge(cells, cellIndex, edge) {
  const cell = cells[cellIndex];
  if (!cell) return null;
  const twoDoors = Number(cell.width || 0) > 563;
  if (twoDoors) {
    return { cell, cellIndex, swing: edge === "left" ? "left" : "right" };
  }
  if (cellIndex === 0 && edge === "left") return { cell, cellIndex, swing: "left" };
  if (cellIndex === cells.length - 1 && edge === "right") return { cell, cellIndex, swing: "right" };
  if (edge === "left") return { cell, cellIndex, swing: "left" };
  return null;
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
  const componentBase = Math.max(1, internalBase - (placard.doors === "batientes" ? 20 : 0));
  return {
    internalBase,
    internalShelf: Math.max(1, componentBase - 2),
    drawer: Math.max(1, componentBase - 50),
    drawerBack: Math.max(1, componentBase - 74),
    organizerSide: Math.max(1, componentBase - 2),
    organizerShelf: Math.max(1, componentBase - 4)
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
  return hasDrawerBaseShelf(drawer, getUsefulPlacardHeight(placard));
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
  const axes = getOperationAxesForPlan(plan);
  return dedupeHoles(operations).filter(operation => {
    if (operation.type !== "hole") return true;
    return (
      operation.x >= 0 &&
      operation.x <= axes.xMax &&
      operation.y >= 0 &&
      operation.y <= axes.yMax
    );
  });
}

function getOperationAxesForPlan(plan) {
  if (plan.kind === "side" || plan.kind === "drawer-side" || plan.kind === "floor-top") {
    return {
      xMax: Number(plan.width || 1),
      yMax: Number(plan.length || 1)
    };
  }
  return {
    xMax: Number(plan.length || 1),
    yMax: Number(plan.width || 1)
  };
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
  if (name.includes("piso baulera")) return createBauleraShelfOperations(plan);
  return [
    makeHole("izq-fondo", 9, 28, 20, "Estante"),
    makeHole("izq-frente", 9, Math.max(28, plan.width - 28), 20, "Estante"),
    makeHole("der-fondo", Math.max(9, plan.length - 9), 28, 20, "Estante"),
    makeHole("der-frente", Math.max(9, plan.length - 9), Math.max(28, plan.width - 28), 20, "Estante")
  ];
}

function sortPlanPieces(pieces, furnitureType = "") {
  return [...pieces].sort((a, b) => {
    if (furnitureType === "cocina") {
      const moduleA = Number(a.sources?.[0]?.sourceModuleIndex ?? Number.MAX_SAFE_INTEGER);
      const moduleB = Number(b.sources?.[0]?.sourceModuleIndex ?? Number.MAX_SAFE_INTEGER);
      if (moduleA !== moduleB) return moduleA - moduleB;
    }
    const rankA = planPieceRank(a.item);
    const rankB = planPieceRank(b.item);
    if (rankA !== rankB) return rankA - rankB;
    return String(a.item || "").localeCompare(String(b.item || ""), "es");
  });
}

function planPieceRank(item) {
  const name = String(item || "").toLowerCase();
  if (name.includes("lateral terminal")) return 10;
  if (name.includes("lateral interno") && !name.includes("division")) return 20;
  if (name.includes("lateral divisor") || name.includes("division celda")) return 30;
  if (name === "piso") return 40;
  if (name === "techo") return 45;
  if (name.includes("piso baulera")) return 50;
  if (name.includes("estante ordenador")) return 60;
  if (name.includes("estante")) return 70;
  if (name.includes("lateral ordenador")) return 80;
  if (name.includes("cajon")) return 90;
  if (name.includes("puerta")) return 100;
  if (name.includes("fondo")) return 110;
  return 200;
}

function createBauleraShelfOperations(plan) {
  const holes = createShelfOperations({ ...plan, title: "Estante" });
  const dividerLines = getBauleraDividerLines(plan);

  dividerLines.forEach((lineX, lineIndex) => {
    [
      { y: Math.max(1, Number(plan.width || 1) - 20), diameter: 8, label: "Tarugo lateral divisor" },
      { y: Math.max(1, Number(plan.width || 1) - 50), diameter: 5, label: "Minifix lateral divisor" },
      { y: Math.max(1, Number(plan.width || 1) - 100), diameter: 8, label: "Tarugo lateral divisor" },
      { y: 50, diameter: 5, label: "Minifix lateral divisor" },
      { y: 100, diameter: 8, label: "Tarugo lateral divisor" }
    ].forEach((point, pointIndex) => {
      holes.push(makeHole(`divisor-${lineIndex}-${pointIndex}`, lineX, point.y, point.diameter, point.label, {
        hideDiameterLabel: pointIndex > 0 || lineIndex > 0
      }));
    });
  });

  return holes;
}

function getBauleraDividerLines(plan) {
  const length = Number(plan.length || 0);
  return (plan.sources || [])
    .filter(source => source?.sourceRole === "baulera")
    .flatMap(source => getDividersForSourceCell(source, plan))
    .map(divider => {
      const xStart = Number(divider.xStart || 0);
      const xWidth = divider.xWidth === undefined ? length : Number(divider.xWidth || length);
      const splitRatio = Math.max(.18, Math.min(.82, Number(divider.splitRatio || .5)));
      return Math.round(xStart + xWidth * splitRatio);
    })
    .filter(value => Number.isFinite(value) && value > 0 && value < length);
}

function getDividersForSourceCell(source, plan) {
  const cells = plan.__placardCells || [];
  const cell = cells.find(item => item.id === source.sourceCellId) || cells[Number(source.sourceCellIndex || 0)];
  return (cell?.organizers || []).filter(item => item.dividerOnly);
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

function createDoorOperations(plan, placard = {}) {
  if (!plan.hingeCount && placard.doors !== "batientes") return [];
  const doorWidth = Math.max(1, Number(plan.length || 1));
  const doorHeight = Math.max(1, Number(plan.width || 1));
  const swing = plan.doorSwing || getDoorSwing(plan.title) || "left";
  const hingeCount = plan.hingeCount || (doorHeight > 1700 || doorWidth > 500 ? 5 : 4);
  const hingeX = 23;
  const screwX = 31;
  if (plan.hingeCount && (doorWidth < 41 || doorHeight < 220)) return [];
  const hingeLevels = plan.hingeCount ? kitchenHingeLevels(doorHeight, hingeCount, swing, plan.drawerBlocks, 3) : adjustedDoorHingeLevelsForDoor(plan, placard, hingeCount);
  const operations = [];

  hingeLevels.forEach((level, index) => {
    operations.push(makeHole(`bisagra-${index + 1}-cazoleta`, hingeX, level, 35, "Cazoleta bisagra", {
      hideDiameterLabel: index > 0
    }));
    operations.push(makeHole(`bisagra-${index + 1}-tornillo-a`, screwX, level - 22.5, 2, "Tornillos bisagra", {
      hideDiameterLabel: true
    }));
    operations.push(makeHole(`bisagra-${index + 1}-tornillo-b`, screwX, level + 22.5, 2, "Tornillos bisagra", {
      hideDiameterLabel: true
    }));
  });

  return filterPlanOperations(operations, plan);
}

function distributeDoorHinges(height, count) {
  const top = 80;
  const bottom = Math.max(top + 80, Number(height || 1) - 60);
  if (count <= 2) return [top, bottom];
  const gap = (bottom - top) / (count - 1);
  return Array.from({ length: count }, (_, index) => top + gap * index);
}

function doorHingeLevelsFromBottom(height, count, swing = "left") {
  const verticalOffsetFromTop = swing === "right" ? 10 : 0;
  return distributeDoorHinges(height, count)
    .map(levelFromTop => Number(height || 1) - Math.min(Number(height || 1) - 12, Math.max(12, levelFromTop + verticalOffsetFromTop)))
    .map(levelFromBottom => Math.min(Number(height || 1) - 12, Math.max(12, levelFromBottom)));
}

function kitchenHingeLevels(height, count, _swing, blocks, inset) {
  const levels = doorHingeLevelsFromBottom(height, count);
  if (!blocks?.length) return levels;
  const placed = [];
  for (const nominal of levels) {
    const original = Math.round(nominal);
    const allowed = y => y >= 24 && y <= height - 24 &&
      blocks.every(([bottom, top]) => y + inset <= bottom - 25 || y + inset >= top + 25) &&
      placed.every(other => Math.abs(other - y) >= 50);
    let adjusted = original;
    for (let distance = 0; distance <= height; distance++) {
      if (allowed(original + distance)) { adjusted = original + distance; break; }
      if (allowed(original - distance)) { adjusted = original - distance; break; }
    }
    placed.push(adjusted);
  }
  return placed;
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
  return fittingGuideLength(depth) ?? 300;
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
  if (name.includes("puerta")) return "door";
  if (name.includes("lateral cajon")) return "drawer-side";
  if (name.includes("lateral") && !name.includes("cajon")) return "side";
  if (name.includes("piso/techo") || name.includes("piso / techo") || name === "piso" || name === "techo") return "floor-top";
  if (name.includes("piso baulera")) return "shelf";
  if (name.includes("estante")) return "shelf";
  if (name.includes("caño") || name.includes("cano")) return "perchero";
  return "piece";
}

function getDoorSwing(item) {
  const name = String(item || "").toLowerCase();
  if (name.includes("derecha")) return "right";
  if (name.includes("izquierda")) return "left";
  return "";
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
