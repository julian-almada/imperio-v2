import assert from "node:assert/strict";
import test from "node:test";
import { calculateMaterialsFromForm } from "../src/engine/materialEngine.js";
import { findMountingHoleConflicts, generatePiecePlans } from "../src/engine/planEngine.js";
import { calculateBoardOptimization } from "../src/engine/optimizationEngine.js";
import { createProjectPackageBlob, groupOrderPieces } from "../src/engine/exportEngine.js";
import { readProjectBackup } from "../src/engine/projectImport.js";
import { readPhotoAlignment, withPhotoAlignments } from "../src/engine/surveyPhotos.js";
import { blindCornerRun, kitchenCornerOverlap, splitKitchenDoorModule, widestKitchenRun } from "../src/engine/kitchenDoors.js";
import { lateralCornerClearance, photoFinishPreference, proposeBaseCabinets } from "../src/engine/photoDesign.js";
import { suggestManufacturingStock } from "../src/engine/manufacturingStock.js";
import { findCabinetOpeningConflicts } from "../src/engine/mountingHardware.js";
import { doorPanelDimensions } from "../src/engine/doorHandle.js";
import { alignFreePanel } from "../src/engine/freeFurniture.js";
import ottimoTemplate from "../src/engine/ottimoTemplate.generated.js";
import { findProductForMaterial, parsePrice, priceProductsFromRows } from "../src/engine/priceEngine.js";

test("kitchen plans introduce each cabinet before its parts while cutting lists add identical boards", () => {
  const lower = { id: "base", name: "Bajo pileta", type: "bajoMesada", width: 600, height: 720,
    depth: 570, contentMode: "doors", doorCount: 1, shelves: 1 };
  const form = { selectedFurnitureType: "cocina", furniture: { type: "Desayunador" },
    kitchenLayout: { modules: [lower, { ...lower, id: "other", name: "Bajo vajilla", x: 600 }] } };
  const materials = calculateMaterialsFromForm(form);
  const plans = generatePiecePlans(form, materials);
  assert.equal(plans[0].project, "Cocina");
  assert.equal(new Set(plans.map(plan => plan.id)).size, plans.length);
  for (const [id, name] of [["base", "Bajo pileta"], ["other", "Bajo vajilla"]]) {
    const section = plans.filter(plan => plan.sourceModuleId === id);
    assert.equal(section[0].kind, "kitchen-front-plan");
    assert.equal(section[0].length, 600);
    assert.ok(section.every((plan, index) => plan.project === name && plan.number === section[0].number + index));
  }
  assert.equal(plans.filter(plan => plan.kind === "side").reduce((count, plan) => count + plan.quantity, 0), 4);
  assert.equal(plans.filter(plan => plan.kind === "side").length, 2);
  const board = { item: "Estante", length: 560, width: 500, quantity: 2, color: "Blanco" };
  assert.deepEqual(groupOrderPieces([board, { ...board, quantity: 1 }, { ...board, color: "Roble" }])
    .map(item => [item.color, item.quantity]), [["Blanco", 3], ["Roble", 2]]);
});

test("supplier price lists reconcile shifted headers without importing page metadata", () => {
  const row = cells => new Map(Object.entries(cells).map(([col, value]) => [col, {
    value: String(value), numeric: typeof value === "number"
  }]));
  const header = row({ A: "Código", B: "Los precios incluyen IVA", C: "Descripción", L: "Precio" });
  const products = priceProductsFromRows([
    header,
    row({ A: "ALC" }),
    row({ A: "ALCESC40X40", B: "Escuadra 40x40 (x 20 un)", K: 2141.42 }),
    row({ A: "ALCESC50X50", B: "Escuadra 50x50 (x 20 un)", K: 2727.45 }),
    row({ A: 46328, L: 93 }),
    header,
    row({ A: "ALCMB160", B: "Manija barral", K: 1779.14 })
  ]);
  assert.deepEqual(products.map(({ codigo, precio }) => [codigo, precio]),
    [["ALCESC40X40", 2141.42], ["ALCESC50X50", 2727.45], ["ALCMB160", 1779.14]]);
  const standard = priceProductsFromRows([
    row({ B: "SKU", D: "Producto", H: "Precio mayorista", J: "Precio final" }),
    row({ B: "A1", D: "Producto de prueba", H: 80, J: 100 })
  ]);
  assert.equal(standard[0].precio, 100);
});
import { resizeSurveyRect, surveyPosition, surveyRect } from "../src/engine/siteSurvey.js";

test("resizing an installation keeps its bottom-left anchor and limits it to the wall", () => {
  const wall = { width: 1000, height: 2000 };
  const rect = { x: 700, y: 1200, width: 100, height: 80, depth: 40 };
  const wider = resizeSurveyRect(rect, "width", 500, wall);
  assert.equal(wider.width, 300);
  const taller = resizeSurveyRect(wider, "height", 200, wall);
  assert.equal(taller.x, rect.x);
  assert.equal(taller.y + taller.height, rect.y + rect.height);
  const reference = { fromTop: true, fromRight: true };
  const saved = { ...reference, ...surveyPosition(reference, taller, wall), width: taller.width, height: taller.height, depth: taller.depth };
  assert.deepEqual(surveyRect(saved, wall), { ...taller, margin: 20 });
});

test("moving a survey mark keeps its original measurement origins and reaches the kitchen plan", () => {
  const wall = { width: 3000, height: 2400 };
  const point = { id: "socket", environmentId: "kitchen", wallId: "principal", fromRight: true, fromTop: true,
    x: 600, y: 1200, width: 150, height: 80 };
  const rect = surveyRect(point, wall);
  const moved = { ...point, ...surveyPosition(point, { ...rect, x: 900, y: 1400 }, wall) };
  assert.deepEqual([moved.x, moved.y], [1950, 1400]);
  const form = { selectedFurnitureType: "cocina", environments: [{ id: "kitchen" }],
    kitchenLayout: { plannerWidth: 3000, plannerHeight: 2400 },
    installations: { tomaCorriente: { active: true, points: [moved] } } };
  const [plan] = generatePiecePlans(form, calculateMaterialsFromForm(form));
  assert.deepEqual(plan.surveyZones[0].rect, surveyRect(moved, wall));
});

test("the oven tower can use lateral hinges for the upper door without mounting holes in the roof", () => {
  const form = { selectedFurnitureType: "portaHorno", furniture: { width: 600, doorCount: 1, contentMode: "doors",
    ovenUpperOpening: "side", ovenUpperSwing: "right" } };
  const materials = calculateMaterialsFromForm(form);
  assert.equal(materials.pieces.find(piece => piece.item.startsWith("Lateral porta horno")).width, 570);
  assert.ok(!materials.hardware.some(piece => piece.item === "Brazo amortiguador"));
  const plans = generatePiecePlans(form, materials);
  assert.ok(!plans.find(plan => plan.title === "Techo").operations.some(op => /bisagra/i.test(op.label)));
  assert.equal(plans.find(plan => /Lateral porta horno derecho/.test(plan.title)).operations
    .filter(op => /Base bisagra superior/.test(op.label) && op.y > 1270).length, 4);
  assert.ok(plans.find(plan => /Puerta superior batiente.*derecha/.test(plan.title)).operations.some(op => /cazoleta/i.test(op.label)));
});

test("catalog prices preserve Excel decimals and accept supplier currency formatting", () => {
  assert.equal(parsePrice("145552.58", true), 145552.58);
  assert.equal(parsePrice("$* 145.552,58"), 145552.58);
  assert.equal(parsePrice("#N/D"), 0);
});

test("a hidden cutlery drawer adds a set of runners but not a decorative front", () => {
  const furniture = { type: "bajoMesada", width: 600, height: 720, depth: 570, drawerLarge: 2,
    drawerSmall: 0, contentMode: "drawers", hiddenCutlery: true };
  const form = { selectedFurnitureType: "bajoMesada", furniture };
  const materials = calculateMaterialsFromForm(form);
  assert.equal(materials.pieces.find(piece => piece.item === "Frente cajon grande").quantity, 2);
  assert.ok(!materials.pieces.some(piece => piece.item === "Frente cajon chico"));
  assert.equal(materials.hardware.find(item => /Guias telescopicas/.test(item.item)).quantity, 3);
  const plans = generatePiecePlans(form, materials);
  assert.equal(plans.find(plan => plan.cabinetMount?.guideLevels).cabinetMount.guideLevels.length, 3);
});

test("range hood is a reference and the upper cabinet keeps its normal cut list", () => {
  const hood = { id: "hood", type: "campana", width: 600, height: 150, depth: 480 };
  const cabinet = { id: "upper", type: "alacena", modelId: "hood-upper", width: 600, height: 400, depth: 330,
    contentMode: "doors", doorCount: 1, shelves: 0 };
  const form = { selectedFurnitureType: "cocina", kitchenLayout: { modules: [hood, cabinet] } };
  const materials = calculateMaterialsFromForm(form);
  assert.deepEqual(calculateMaterialsFromForm({ ...form, kitchenLayout: { modules: [cabinet, hood] } }),
    calculateMaterialsFromForm({ ...form, kitchenLayout: { modules: [cabinet] } }));
  assert.ok(materials.pieces.every(piece => piece.sources.every(source => source.sourceModuleId === cabinet.id)));
  assert.ok(materials.pieces.some(piece => /Puerta/.test(piece.item)));
  assert.equal(generatePiecePlans(form, materials)[0].modules.find(module => module.id === hood.id).type, "campana");
});

test("special pullouts cut one full-height front and only 100 mm tray sides", () => {
  for (const [modelId, trays, name] of [["base-bin", 1, "Frente portacesto"], ["base-spice", 2, "Frente especiero"]]) {
    const module = { id: modelId, type: "bajoMesada", width: 450, height: 720, depth: 570, modelId,
      contentMode: "drawers", drawerLarge: 1, handles: "manija" };
    const form = { selectedFurnitureType: "cocina", kitchenLayout: { modules: [module] } };
    const materials = calculateMaterialsFromForm(form);
    const front = materials.pieces.find(piece => piece.item === name);
    assert.deepEqual([front.length, front.width, front.quantity], [444, 714, 1]);
    assert.equal(materials.pieces.find(piece => piece.item === "Lateral cajon chico").quantity, trays * 2);
    assert.equal(materials.pieces.find(piece => piece.item === "Lateral cajon chico").length, 100);
    assert.equal(materials.hardware.find(piece => /^Guias/.test(piece.item)).quantity, 1);
    assert.equal(generatePiecePlans(form, materials)[0].modules[0].drawerFronts.length, 1);
  }
});

test("fridge surround has a 700 mm clear width and a hob base has a full-depth fixed shelf", () => {
  const fridge = calculateMaterialsFromForm({ selectedFurnitureType: "cubreHeladera", furniture: {} });
  assert.equal(fridge.pieces.find(piece => piece.item === "Techo").length, 700);
  assert.equal(fridge.pieces.find(piece => /Travesano trasero/.test(piece.item)).quantity, 4);
  assert.equal(fridge.hardware.find(piece => piece.item === "Regaton 20 mm").quantity, 4);
  assert.ok(!fridge.pieces.some(piece => piece.item === "Piso"));
  const hob = calculateMaterialsFromForm({ selectedFurnitureType: "bajoMesada", furniture: { modelId: "base-hob", hobCover: true, contentMode: "open" } });
  assert.equal(hob.pieces.find(piece => piece.item === "Estante fijo porta anafe").width, 570);
  assert.equal(hob.pieces.find(piece => piece.item === "Tapa de acceso porta anafe").width, 160);
  const module = { id: "hob", type: "bajoMesada", modelId: "base-hob", width: 600, height: 720, depth: 570,
    contentMode: "drawers", drawerSmall: 3, drawerLarge: 2, topConstruction: "full" };
  const form = { selectedFurnitureType: "cocina", kitchenLayout: { modules: [module] } };
  const materials = calculateMaterialsFromForm(form);
  assert.ok(!materials.pieces.some(piece => piece.item === "Techo"));
  assert.equal(materials.pieces.filter(piece => /Frente cajon/.test(piece.item)).reduce((sum, piece) => sum + piece.quantity, 0), 1);
  const [drawing] = generatePiecePlans(form, materials)[0].modules;
  assert.equal(drawing.fixedShelfDrop, 160);
  assert.ok(drawing.drawerFronts[0].top > 160);
  for (const doorCount of [1, 2]) {
    const doorForm = { ...form, kitchenLayout: { modules: [{ ...module, doorCount, contentMode: "doors", hobCover: true }] } };
    const doors = calculateMaterialsFromForm(doorForm);
    assert.equal(doors.pieces.filter(piece => piece.item === "Puerta batiente").reduce((total, piece) => total + piece.quantity, 0), doorCount);
    assert.equal(doors.pieces.find(piece => piece.item === "Puerta batiente").width, 714);
    assert.ok(!doors.pieces.some(piece => /Tapa de acceso/.test(piece.item)));
  }
});

test("the OTTIMO order groups matching plates with implicit or explicit 18 mm", async () => {
  const part = { item: "Lateral terminal", length: 720, width: 570, color: "Blanco - Aglomerado 18mm", quantity: 2 };
  const materials = { pieces: [part, { ...part, thickness: 18 }] };
  const blob = await createProjectPackageBlob({ form: { projectNumber: "0042" }, materials,
    optimization: calculateBoardOptimization(materials) });
  const files = storedZipEntries(Buffer.from(await blob.arrayBuffer()));
  const book = [...files].find(([name]) => name.endsWith("/pedido-de-placas-ottimo.xlsx"))?.[1];
  assert.ok(book);
  const sheet = storedZipEntries(book).get("xl/worksheets/sheet1.xml").toString();
  assert.equal((sheet.match(/Lateral terminal/g) || []).length, 1);
  assert.match(sheet, /<c r="E6"[^>]*><v>4<\/v>/);
});
import { baseDrawerLayout } from "../src/engine/baseDrawers.js";

test("base drawer presets resize fronts and align the plans, guide holes and hardware", () => {
  for (const [drawerSmall, drawerLarge, heights] of [[1, 2, [137, 284, 284]], [3, 1, [138, 138, 138, 286]], [5, 0, [139, 139, 139, 139, 139]]]) {
    for (const handles of ["manija", "manijon", "push", "none"]) {
      const furniture = { type: "bajoMesada", width: 600, height: 720, depth: 560,
        contentMode: "drawers", drawerSmall, drawerLarge, handles };
      const form = { selectedFurnitureType: "bajoMesada", furniture };
      const fronts = baseDrawerLayout(furniture);
      assert.deepEqual(fronts.map(front => front.height), heights.map(height => height - (handles === "none" ? 16 : 0)));
      const materials = calculateMaterialsFromForm(form);
      const plans = generatePiecePlans(form, materials);
      assert.deepEqual(plans[0].modules[0].drawerFronts, fronts);
      const side = plans.find(plan => plan.cabinetMount?.guideLevels);
      assert.deepEqual(side.cabinetMount.guideLevels, fronts.map(front => front.center));
      for (const [kind, label, quantity] of [["small", "chico", drawerSmall], ["large", "grande", drawerLarge]]) {
        if (!quantity) continue;
        const piece = materials.pieces.find(row => row.item === `Frente cajon ${label}`);
        assert.equal(piece.width, fronts.find(front => front.kind === kind).height - (handles === "manijon" ? 30 : 0));
        assert.equal(piece.quantity, quantity);
      }
      const pulls = materials.hardware.find(row => /^(Manija|Manijon|Sistema push)$/.test(row.item));
      assert.equal(pulls?.quantity, handles === "none" ? undefined : fronts.length);
    }
  }
});

test("two 1200 mm folding cabinets survive a project ZIP round trip without splitting", async () => {
  const cabinet = { id: "fold-a", type: "alacena", width: 1200, height: 600, depth: 330,
    x: 0, y: 200, contentMode: "doors", doorCount: 1, doorOpening: "folding" };
  const form = { projectNumber: "47", selectedFurnitureType: "cocina",
    kitchenLayout: { modules: [cabinet, { ...cabinet, id: "fold-b", x: 1200, width: 3500 }] } };
  const materials = calculateMaterialsFromForm(form);
  const plans = generatePiecePlans(form, materials);
  const backup = await createProjectPackageBlob({ form, materials, plans });
  const restored = await readProjectBackup({ name: "proyecto.zip", arrayBuffer: () => backup.arrayBuffer() });
  assert.deepEqual(restored.form.kitchenLayout.modules, form.kitchenLayout.modules);
  assert.deepEqual(generatePiecePlans(restored.form, calculateMaterialsFromForm(restored.form))[0].modules
    .map(({ id, width, folding }) => [id, width, folding]), [["fold-a", 1200, true], ["fold-b", 3500, true]]);
});

test("folding Alce fronts have two cut pieces and one kit without unconfirmed drill locations", () => {
  const module = { id: "alce", type: "alacena", wallId: "principal", width: 600, height: 600, depth: 330,
    x: 0, y: 0, contentMode: "doors", doorCount: 1, doorOpening: "folding", handles: "manijon" };
  for (const selectedFurnitureType of ["alacena", "cocina"]) {
    const form = { selectedFurnitureType, furniture: module, kitchenLayout: { modules: [module] } };
    const materials = calculateMaterialsFromForm(form);
    const kit = materials.hardware.find(item => item.item.includes("ALCBP2P"));
    assert.equal(kit.quantity, 1);
    const catalog = [{ codigo: "ALCBE3D", descripcion: "Brazo elevable simple" }, { codigo: "ALCBP2P", descripcion: "Brazo elevable plegable" }];
    assert.equal(findProductForMaterial(kit, catalog)?.codigo, "ALCBP2P");
    assert.deepEqual(materials.pieces.filter(piece => /Puerta plegable/.test(piece.item))
      .map(piece => [piece.item, piece.length, piece.width]), [["Puerta plegable superior", 597, 295], ["Puerta plegable inferior", 597, 265]]);
    const plans = generatePiecePlans(form, materials);
    assert.equal(plans[0].modules[0].folding, true);
    assert.equal(plans.filter(plan => /Puerta plegable/.test(plan.title)).length, 2);
    assert.ok(!plans.some(plan => plan.operations.some(operation => /bisagra|cazoleta/i.test(operation.label))));
  }
  assert.equal(splitKitchenDoorModule({ ...module, width: 1200, doorCount: 2 }).length, 1);
  assert.equal(splitKitchenDoorModule({ ...module, doorOpening: "swing", width: 1200, doorCount: 1 }).length, 2);
});

test("OTTIMO export preserves the original workbook parts and fills only its 16 order rows", async () => {
  const pieces = Array.from({ length: 17 }, (_, i) => ({
    item: `Estante ${i + 1}`, length: 600 + i, width: 330, quantity: 2, color: "Roble - Aglomerado 18mm"
  }));
  const blob = await createProjectPackageBlob({ form: { projectNumber: "0042" }, materials: { pieces }, plans: [] });
  const orders = [...storedZipEntries(Buffer.from(await blob.arrayBuffer()))].filter(([name]) => /pedido-de-placas-ottimo-.*\.xlsx$/.test(name));
  assert.equal(orders.length, 2);
  for (const [index, [, workbook]] of orders.entries()) {
    const parts = storedZipEntries(workbook);
    assert.equal(parts.size, Object.keys(ottimoTemplate).length);
    for (const [name, data] of Object.entries(ottimoTemplate)) {
      if (name !== "xl/worksheets/sheet1.xml") assert.deepEqual(parts.get(name), Buffer.from(data, "base64"), name);
    }
    const sheet = parts.get("xl/worksheets/sheet1.xml").toString();
    const original = Buffer.from(ottimoTemplate["xl/worksheets/sheet1.xml"], "base64").toString();
    assert.equal(sheet.split('<row r="22">')[1], original.split('<row r="22">')[1]);
    assert.match(sheet, /<c r="K6" s="8" t="inlineStr"><is><t xml:space="preserve">BCO22<\/t>/);
    assert.ok(sheet.includes(index === 0 ? "Estante 16" : "Estante 17"));
    assert.match(sheet, /<c r="F6" s="7"\/>/);
  }
});

test("placard drawer always has a roof and only uses an extra floor above the cabinet floor", () => {
  for (const [y, floating] of [[1300, true], [1802, false]]) {
    const form = { selectedFurnitureType: "placard", placard: {
      height: 2200, width: 600, depth: 600, ajuste: true, banquina: true,
      cells: [{ width: 563, drawers: [{ id: "drawer", y, height: 200, xWidth: 420, fronts: [{ height: 150 }] }] }]
    } };
    const materials = calculateMaterialsFromForm(form);
    assert.equal(materials.pieces.find(piece => piece.item === "Estante techo cajonera").length, 420);
    assert.equal(materials.pieces.some(piece => piece.item === "Estante piso cajonera"), floating);
    const plans = generatePiecePlans(form, materials);
    assert.equal(plans.some(plan => plan.title === "Estante piso cajonera"), floating);
  }
});

test("free furniture snaps touching panel faces on the moved axis only", () => {
  const floor = { id: "floor", axis: "horizontal", x: 20, y: 0, z: 0, length: 600, width: 500, thickness: 18 };
  const wall = { id: "wall", axis: "lateral", x: 600, y: 18, z: 0, length: 720, width: 500, thickness: 18 };
  assert.equal(alignFreePanel(wall, [floor], "x", 618), 620);
  assert.equal(alignFreePanel(wall, [floor], "y", 21), 18);
  assert.equal(alignFreePanel(wall, [floor], "x", 660), 660);
  assert.equal(alignFreePanel({ ...wall, z: 900 }, [floor], "x", 618), 618);
});

test("wardrobe LED plans distinguish terminals, partitions and door types", () => {
  for (const [doors, ledInterior, terminalOffset, internalOffset] of [
    ["corredizas", "front", 180, 80], ["batientes", "front", 100, 100],
    ["corredizas", "rear", 120, 120], ["batientes", "rear", 120, 120]
  ]) {
    const form = { selectedFurnitureType: "placard", placard: { width: 1300, height: 2200, depth: 600,
      doors, ledInterior, cells: [{ width: 620 }, { width: 620 }],
      batienteHardware: "manijon", handleProfile: "J", handleFinish: "golden" } };
    const materials = calculateMaterialsFromForm(form);
    const plans = generatePiecePlans(form, materials);
    const terminal = plans.find(plan => /^Lateral terminal/i.test(plan.title));
    const internal = plans.find(plan => /^Lateral interno/i.test(plan.title));
    assert.equal(terminal.ledGrooves[0].face, "cara interior");
    assert.equal(internal.ledGrooves[0].face, "ambas caras");
    assert.equal(terminal.ledGrooves[0].center, ledInterior === "rear" ? 120 : terminal.width - terminalOffset);
    assert.equal(internal.ledGrooves[0].center, ledInterior === "rear" ? 120 : internal.width - internalOffset);
    if (doors === "batientes") assert.ok(materials.hardware.some(item => item.item === "Manijon perfil J Golden satinado"));
  }
});

test("free furniture generates plans and boards from actual panels, separated by thickness", () => {
  const form = { selectedFurnitureType: "libre", freePanels: [
    { id: "a", name: "Placa", axis: "lateral", length: 720, width: 500, thickness: 18, x: 0 },
    { id: "b", name: "Placa", axis: "horizontal", length: 720, width: 500, thickness: 25, x: 18 }
  ] };
  const materials = calculateMaterialsFromForm(form);
  assert.deepEqual(materials.pieces.map(piece => piece.thickness), [18, 25]);
  const plans = generatePiecePlans(form, materials);
  assert.deepEqual(plans[0].freeBoxes.map(box => [box.w, box.h, box.d]), [[18, 720, 500], [720, 25, 500]]);
  assert.deepEqual(plans.slice(1).map(plan => plan.thickness), [18, 25]);
  assert.equal(calculateBoardOptimization(materials).pieces.groups.length, 2);
});

test("placard drawer uses the profile from the work sheet without changing its box", () => {
  const form = { selectedFurnitureType: "placard", placard: {
    width: 636, height: 2200, depth: 600, doors: "batientes", batienteHardware: "manijon", handleProfile: "C",
    cells: [{ width: 599, drawers: [{ id: "drawer", height: 200, fronts: [{ id: "front", height: 150 }] }] }]
  } };
  const baseline = calculateMaterialsFromForm(form);
  const profile = calculateMaterialsFromForm({ ...form, placard: { ...form.placard, drawerHardware: "manijon" } });
  const panel = profile.pieces.find(piece => piece.item === "Frente cajon chico");
  assert.equal(panel.width, 120);
  assert.deepEqual(profile.backs, baseline.backs);
  assert.ok(profile.hardware.some(item => item.item === "Manijon perfil C" && item.length === panel.length));
});

test("drawer edge profiles reduce only the front panel height and follow the full width", () => {
  const furniture = { width: 600, height: 720, depth: 560, contentMode: "drawers", drawerSmall: 1, drawerLarge: 1 };
  const make = handles => calculateMaterialsFromForm({ selectedFurnitureType: "bajoMesada", furniture: { ...furniture, handles } });
  const normal = make("manija");
  const profile = make("manijon");
  for (const name of ["Frente cajon chico", "Frente cajon grande"]) {
    const original = normal.pieces.find(row => row.item === name);
    const cut = profile.pieces.find(row => row.item === name);
    assert.deepEqual([cut.length, cut.width], [original.length, original.width - 30]);
  }
  assert.deepEqual(profile.backs, normal.backs);
  const hardware = profile.hardware.find(row => row.item === "Manijon");
  assert.deepEqual([hardware.length, hardware.quantity], [594, 2]);
});

test("edge profile consumes 30 mm of the door plate at the handle edge", () => {
  assert.deepEqual(doorPanelDimensions(600, 700, "manijon"), { width: 570, height: 700 });
  assert.deepEqual(doorPanelDimensions(600, 700, "manijon", true), { width: 600, height: 670 });
  for (const [type, label, expected] of [["alacena", "Puerta batiente", [567, 694]], ["sobreArmario", "Puerta elevable", [597, 664]]]) {
    const form = { selectedFurnitureType: type, furniture: { width: 600, height: 700, depth: 330, contentMode: "doors", doorCount: 1, handles: "manijon" } };
    const materials = calculateMaterialsFromForm(form);
    const plate = materials.pieces.find(piece => piece.item === label);
    assert.deepEqual([plate.length, plate.width], expected);
    assert.equal(materials.hardware.find(piece => piece.item === "Manijon").length, type === "alacena" ? 694 : 597);
  }
});
import { createMelamineBackup, mergeMelamineLibrary, melamineSample, restoreMelamineBackup } from "../src/engine/melamineLibrary.js";

test("melamine JSON restores embedded images and does not overwrite existing samples", () => {
  const color = { key: "ROBLE", labelKey: "ROBLE", label: "Roble", archived: true };
  const imageUrl = "data:image/png;base64,AA==";
  const backup = JSON.parse(JSON.stringify(createMelamineBackup([color], { ROBLE: { imageUrl, grain: "yes", finish: "satin", sampleWidth: 300 } })));
  const fresh = restoreMelamineBackup(backup, [], {});
  assert.equal(fresh.colors[0].archived, true);
  assert.deepEqual(fresh.images.ROBLE, { imageUrl, grain: "yes", finish: "satin", sampleWidth: 300 });
  const existing = restoreMelamineBackup(backup, [{ ...color, archived: false }], { ROBLE: { grain: "no" } });
  assert.equal(existing.colors[0].archived, false);
  assert.equal(existing.images.ROBLE.grain, "no");
  assert.equal(existing.images.ROBLE.imageUrl, imageUrl);
  assert.throws(() => restoreMelamineBackup({ ...backup, colors: [{ ...color, sample: { imageUrl: "https://example.com/sample.png" } }] }, [], {}), /imagen incluida/);
});

test("melamine library retains old colors and exclusions across supplier list changes", () => {
  const old = { labelKey: "ROBLE KENDALL", label: "Roble Kendall", key: "ROBLE KENDALL AGLOMERADO", archived: true };
  const updated = { ...old, key: "ROBLE KENDALL MDF", archived: false };
  const next = mergeMelamineLibrary([old, { labelKey: "LINO", label: "Lino", key: "LINO" }], [updated]);
  assert.equal(next.length, 2);
  assert.equal(next[1].archived, true);
  assert.deepEqual(next[1].aliases, [updated.key]);
  assert.deepEqual(melamineSample(next[1], { [old.key]: { grain: "yes" }, [updated.key]: { imageUrl: "sample.png" } }), {
    grain: "yes", imageUrl: "sample.png"
  });
});

test("upper cabinet bottom edge uses exterior color, with no outer LED notch", () => {
  const black = "Negro - Aglomerado 18mm";
  const form = { selectedFurnitureType: "alacena", furniture: {
    width: 800, height: 600, depth: 330, exteriorColor: black, ledUnder: true
  } };
  const materials = calculateMaterialsFromForm(form);
  const sides = materials.pieces.filter(row => /^Lateral alacena/.test(row.item));
  assert.equal(sides.length, 2);
  assert.ok(sides.every(row => row.bottomEdgeColor === black && !row.ledGrooves?.length));
  assert.equal(materials.pieces.find(row => row.item === "Piso").ledGrooves[0].face, "cara inferior");
  const floor = materials.pieces.find(row => row.item === "Piso");
  assert.equal(materials.edgeBanding.find(row => row.color === black).quantity, floor.length + 2 * floor.width + 2 * 330);
});

test("a two-door island hinges from both outside ends", () => {
  for (const islandAccess of ["front", "rear"]) {
    const doors = { contentMode: "doors", doorCount: 2, doorSwing: "left" };
    const form = { selectedFurnitureType: "cocina", kitchenLayout: { modules: [{
      ...doors, type: "isla", wallId: "island", width: 1000, height: 720, depth: 560, islandAccess, rear: doors
    }] } };
    const materials = calculateMaterialsFromForm(form);
    assert.deepEqual(materials.pieces.filter(row => row.item === "Puerta batiente").map(row => row.doorSwing).sort(), ["left", "right"]);
    assert.equal(materials.pieces.find(row => row.item === "Lateral interno isla").cabinetMount, undefined);
    for (const side of ["izquierdo", "derecho"])
      assert.equal(materials.pieces.find(row => row.item === `Lateral isla ${side}`).cabinetMount.mounts.length, 1);
  }
});

test("island is a separate cabinet with an inset melamine back opposite single-sided access", () => {
  const form = { selectedFurnitureType: "cocina", kitchenLayout: { modules: [{
    id: "island", type: "isla", wallId: "island", width: 1000, height: 700, depth: 560, islandAccess: "rear",
    contentMode: "doors", doorCount: 1, rear: { contentMode: "doors", doorCount: 1, shelves: 1 }
  }] } };
  const materials = calculateMaterialsFromForm(form);
  const plate = materials.pieces.find(row => row.item === "Fondo de placa isla");
  assert.deepEqual([plate.length, plate.width, plate.quantity], [963, 663, 1]);
  assert.ok(materials.pieces.some(row => row.item === "Lateral interno isla"));
  assert.equal(materials.backs.length, 0);
  const plans = generatePiecePlans(form, materials);
  assert.equal(plans.find(plan => plan.id === "plano-cocina-island").modules[0].boardBack, true);
  assert.equal(plans.find(plan => plan.id === "plano-cocina-island-rear").modules[0].boardBack, false);
  assert.equal(plans.find(plan => plan.title === "Fondo de placa isla").thickness, 18.5);
});

test("split island allows drawers from opposite faces without sharing depth", () => {
  const face = { contentMode: "drawers", drawerSmall: 2, drawerLarge: 0 };
  const form = { selectedFurnitureType: "cocina", kitchenLayout: { modules: [{
    ...face, id: "island", type: "isla", wallId: "island", width: 1000, height: 720, depth: 560,
    islandAccess: "both", islandSplit: true, rear: face
  }] } };
  const materials = calculateMaterialsFromForm(form);
  assert.equal(materials.pieces.find(row => row.item === "Frente cajon chico").quantity, 4);
  assert.equal(materials.pieces.find(row => row.item === "Fondo de placa isla").quantity, 2);
  assert.equal(materials.pieces.find(row => row.item === "Lateral interno isla").cabinetMount.mounts.length, 2);
});

test("interior LED can be machined on a single terminal side", () => {
  const form = { selectedFurnitureType: "alacena", furniture: {
    width: 600, height: 600, depth: 330, ledInterior: "rear", ledSides: "right"
  } };
  const materials = calculateMaterialsFromForm(form);
  const sides = materials.pieces.filter(row => row.item.startsWith("Lateral"));
  assert.equal(sides.length, 2);
  const plans = generatePiecePlans(form, materials);
  assert.ok(plans.find(plan => plan.title === "Lateral alacena derecho").ledGrooves?.length);
  assert.ok(!plans.find(plan => plan.title === "Lateral alacena izquierdo").ledGrooves?.length);
  assert.equal(materials.hardware.find(row => row.item === "Tira LED interior").quantity, 1);
});

test("under-cabinet LED spans adjacent cabinets and only notches shared sides", () => {
  const modules = [800, 800, 1000].map((width, index) => ({
    id: String(index), type: "alacena", x: index * 800, y: 300, width, height: 600, depth: 330,
    ledUnder: true, ledInterior: index === 2 ? "front" : ""
  }));
  const form = { selectedFurnitureType: "cocina", kitchenLayout: { modules } };
  const materials = calculateMaterialsFromForm(form);
  assert.deepEqual(materials.hardware.filter(row => row.item === "Tira LED inferior").map(row => [row.length, row.quantity]), [[2600, 1]]);
  const plans = generatePiecePlans(form, materials);
  const joints = plans.filter(plan => plan.ledGrooves?.some(groove => groove.face === "canto inferior"));
  assert.equal(joints.reduce((count, plan) => count + plan.quantity, 0), 4);
  assert.equal(plans.filter(plan => plan.ledGrooves?.some(groove => groove.face === "cara inferior"))
    .reduce((count, plan) => count + plan.quantity, 0), 3);
  const divider = plans.find(plan => plan.title.includes("ambas caras"));
  assert.deepEqual(divider.ledGrooves, [{ width: 12, depth: 8, center: 245, face: "ambas caras" }]);
  const broken = calculateMaterialsFromForm({ ...form, kitchenLayout: { modules: modules.map((m, i) => i === 1 ? { ...m, y: 301 } : m) } });
  assert.equal(broken.hardware.filter(row => row.item === "Tira LED inferior").reduce((n, row) => n + row.quantity, 0), 3);
});
import { counterFixtureRect, islandCounterDepth, islandCounterEdges, islandCounterOffset, islandFloorBounds, islandSinkRuns, kitchenFloorRect, kitchenIslandPlacement, kitchenRenderScope, moveBreakfastToIslandSide, moveKitchenFloorRect, surveyFixtureParts } from "../src/engine/kitchenRoom.js";

test("the island and breakfast support retain independent floor coordinates", () => {
  const layout = { mode: "lineal", plannerWidth: 3000, roomDepth: 2700, islandFrontGap: 800 };
  const island = { type: "isla", wallId: "island", x: 0, width: 600, depth: 570 };
  const bar = { type: "desayunador", wallId: "island", x: 600, width: 900, depth: 570 };
  const placement = kitchenIslandPlacement(layout, [island, bar]);
  const original = kitchenFloorRect(layout, island, placement);
  const moved = { ...bar, floorPosition: moveKitchenFloorRect(kitchenFloorRect(layout, bar, placement), 2400, 1600, placement) };
  assert.deepEqual(moved.floorPosition, { x: 2100, z: 1600 });
  assert.deepEqual(kitchenFloorRect(layout, island, placement), original);
  assert.deepEqual(islandFloorBounds(layout, [island, moved], placement), { x: 750, z: 800, width: 2250, depth: 1370 });
});

test("all kitchen render views keep the full floor and filter walls and furniture separately", () => {
  const layout = { mode: "l", plannerWidth: 3600, plannerSideWidth: 3100, includeIsland: false };
  const modules = [{ id: "base" }, { id: "side", wallId: "lateral" },
    { id: "island", wallId: "island", type: "isla" }, { id: "bar", wallId: "island", type: "desayunador" }];
  for (const [scope, walls, ids] of [
    ["all", ["principal", "lateral"], ["base", "side", "island", "bar"]],
    ["principal", ["principal"], ["base"]],
    ["island", [], ["island", "bar"]]
  ]) {
    const view = kitchenRenderScope(layout, modules, scope);
    assert.deepEqual(view.walls, walls);
    assert.deepEqual(view.modules.map(module => module.id), ids);
    assert.deepEqual(view.floor, { width: 3600, depth: 3100 });
  }
});

test("L-shaped kitchens can set room depth independently and the island stays in front of the bases", () => {
  const layout = { mode: "l", plannerWidth: 3000, plannerSideWidth: 1100, islandFrom: "wall", islandFrontGap: 10 };
  const modules = [{ type: "bajoMesada", zone: "base", width: 2600, depth: 570, contentMode: "doors" },
    { type: "isla", wallId: "island", x: 0, width: 1200, depth: 570 }];
  const tooShort = kitchenIslandPlacement(layout, modules);
  assert.equal(tooShort.fits, false);
  assert.equal(tooShort.z, 588.5);
  const room = { ...layout, islandRoomDepth: 3000, islandFrom: "bases", islandFrontGap: 900 };
  const expanded = kitchenIslandPlacement(room, modules);
  assert.equal(expanded.fits, true);
  assert.equal(expanded.gap, 900);
  assert.equal(expanded.z, 1488.5);
  assert.equal(kitchenRenderScope(room, modules).floor.depth, 3000);
});
import { breakfastGeometry } from "../src/engine/baseCabinet.js";

test("island counter flies 20 mm past the active doors and stays flush on the other side", () => {
  for (const [islandAccess, depth, start] of [["front", 608.5, 0], ["rear", 608.5, -38.5], ["both", 647, -38.5]]) {
    const edges = islandCounterEdges([{ type: "isla", depth: 570, islandAccess }]);
    assert.equal(islandCounterDepth(edges, { depth: 600 }), depth);
    assert.equal(islandCounterDepth(edges, { depth: 700, depthMode: "manual" }), 700);
    assert.equal(islandCounterOffset(edges, depth), start);
  }
});

test("sink and hob can trade positions without exceeding the counter", () => {
  const counter = { width: 1800, depth: 650, sink: true, hob: true, sinkX: 1200, hobX: 60, sinkZ: 220 };
  assert.ok(counterFixtureRect(counter, "sink").x > counterFixtureRect(counter, "hob").x);
  const sink = counterFixtureRect(counter, "sink");
  assert.ok(sink.z + sink.d <= 640);
  assert.equal(counterFixtureRect({ ...counter, hob: false }, "hob"), null);
});

test("an island breakfast support exports panels but not the reference countertop", () => {
  const module = { id: "bar", type: "desayunador", wallId: "island", width: 900, height: 820, depth: 570 };
  const form = { selectedFurnitureType: "cocina", kitchenLayout: { modules: [module], counters: { island: { width: 2000 } } } };
  const materials = calculateMaterialsFromForm(form);
  assert.equal(materials.pieces.find(piece => piece.item === "Lateral desayunador").quantity, 2);
  assert.equal(materials.pieces.find(piece => piece.item === "Lateral desayunador").length, 800);
  assert.deepEqual(materials.pieces.filter(piece => /Fondo de placa desayunador/.test(piece.item)).map(piece => [piece.length, piece.width]), [[863, 800]]);
  assert.equal(materials.pieces.find(piece => /Travesaño superior desayunador/.test(piece.item)).quantity, 2);
  assert.equal(materials.hardware.find(item => /Regaton/.test(item.item)).quantity, 4);
  assert.equal(breakfastGeometry(module).backZ + 18.5, module.depth - 120);
  assert.ok(!materials.pieces.some(piece => /mesada/i.test(piece.item)));
});

test("the breakfast support can move to either end without resizing the island modules", () => {
  const modules = [{ id: "a", type: "isla", x: 0, width: 600 }, { id: "b", type: "isla", x: 600, width: 700 },
    { id: "c", type: "desayunador", x: 1300, width: 900 }];
  const left = moveBreakfastToIslandSide(modules, "c", "left", 3000);
  assert.deepEqual(left.map(m => [m.x, m.width]), [[900, 600], [1500, 700], [0, 900]]);
  assert.deepEqual(moveBreakfastToIslandSide(left, "c", "right", 3000), modules);
  assert.equal(moveBreakfastToIslandSide(modules, "c", "left", 2100), null);
});

test("island uses the full room width while the sink stays above the island modules", () => {
  const layout = { plannerWidth: 3600, islandWidth: 2100, includeIsland: true, islandSideGap: 9999, modules: [
    { id: "bar", type: "desayunador", wallId: "island", x: 0, width: 900, height: 820, depth: 570 },
    { id: "a", type: "isla", wallId: "island", x: 900, width: 600, height: 720, depth: 570 },
    { id: "b", type: "isla", wallId: "island", x: 1500, width: 600, height: 720, depth: 570 }
  ] };
  const position = kitchenIslandPlacement(layout, layout.modules);
  assert.deepEqual([position.width, position.span, position.x], [3600, 2100, 1500]);
  const form = { selectedFurnitureType: "cocina", kitchenLayout: layout };
  assert.equal(generatePiecePlans(form, calculateMaterialsFromForm(form)).find(plan => plan.wall?.id === "island").length, 3600);
  const support = islandSinkRuns(layout.modules);
  const counter = { x: 0, width: 2100, depth: 610, sink: true, sinkX: 200, sinkWidth: 500 };
  assert.equal(counterFixtureRect(counter, "sink", support).x, 900);
  assert.equal(counterFixtureRect({ ...counter, sinkX: 1900 }, "sink", support).x, 1590);
  assert.equal(counterFixtureRect({ ...counter, sinkWidth: 1250 }, "sink", support), null);
});
import { resizeKitchenModule, snapKitchenModulePosition } from "../src/engine/kitchenGeometry.js";

test("grounded kitchen bodies reserve 100 mm for legs when dragged or resized", () => {
  const wall = { width: 3000, height: 2400 };
  const base = { type: "bajoMesada", x: 0, y: 1500, width: 600, height: 720 };
  assert.equal(snapKitchenModulePosition({ x: 0, y: 1680 }, base, [], wall).y, 1580);
  assert.equal(resizeKitchenModule(base, "bottom", 200, [], wall).height, 800);
});

test("upper pantry and upper armario are distinct lift cabinets and export a project", async () => {
  for (const [type, height] of [["sobreArmario", 500], ["sobreDespensero", 350]]) {
    const form = { projectNumber: "0001", selectedFurnitureType: type, furniture: { contentMode: "doors", doorCount: 1 } };
    const materials = calculateMaterialsFromForm(form);
    assert.equal(materials.pieces.find(piece => piece.item.startsWith("Lateral")).length, height);
    assert.equal(materials.pieces.find(piece => piece.item === "Estante").width, 550);
    assert.equal(materials.pieces.find(piece => piece.item === "Piso").length, 563);
    const plans = generatePiecePlans(form, materials);
    assert.equal(plans.find(plan => plan.title === "Techo").operations.length, 4);
    assert.equal(plans.find(plan => plan.title === "Puerta elevable").operations.length, 6);
    const zip = storedZipEntries(Buffer.from(await (await createProjectPackageBlob({ form, materials, plans })).arrayBuffer()));
    const sheet = [...zip].find(([name]) => name.endsWith("02-planos-del-mueble.pdf"));
    assert.match(sheet?.[1].toString(), /^%PDF-/);
  }
});

test("resizing an upper cabinet snaps an edge to adjacent pantry sides", () => {
  const wall = { width: 3000, height: 2400 };
  const module = { x: 100, y: 150, width: 600, height: 350 };
  const supports = [
    { x: 100, y: 500, width: 600, height: 1900 },
    { x: 700, y: 500, width: 600, height: 1900 }
  ];
  assert.deepEqual(resizeKitchenModule(module, "right", 590, supports, wall), { x: 100, width: 1200 });
  assert.deepEqual(resizeKitchenModule(module, "left", -200, supports, wall), { x: 0, width: 700 });
  assert.deepEqual(snapKitchenModulePosition({ x: 708, y: 162 }, module, supports, wall), { x: 700, y: 150 });
});

test("wall cabinets switch to three hangers and a shallow divider at 900 mm", () => {
  for (const [width, backMount, dividerDepth, shelfDepth, hangers] of [
    [899, "nailed", undefined, 320, 2], [900, "nailed", 325, 320, 3], [900, "inset", 309, 304, 3]
  ]) {
    const form = { selectedFurnitureType: "alacena", furniture: { width, height: 600, depth: 330, backMount } };
    const materials = calculateMaterialsFromForm(form);
    const divider = materials.pieces.find(piece => piece.item === "Lateral interno");
    assert.equal(divider?.width, dividerDepth);
    assert.equal(materials.pieces.find(piece => piece.item === "Estante").width, shelfDepth);
    assert.equal(materials.pieces.find(piece => piece.item === "Estante").quantity, divider ? 2 : 1);
    assert.equal(materials.pieces.find(piece => piece.item === "Piso").length, width - 37);
    assert.equal(materials.hardware.find(piece => piece.item === "Colgador alacena").quantity, hangers);
    const plans = generatePiecePlans(form, materials);
    assert.equal(plans.find(plan => plan.title === "Piso").backGroove?.offset, backMount === "inset" ? 12 : undefined);
    if (divider) {
      const plan = plans.find(plan => plan.title.includes("ambas caras"));
      assert.equal(plan.operations.filter(op => op.diameter === 5).length, 6);
    }
  }
});

test("oven tower has separate appliance section and upper lift door; microwave is open", () => {
  const form = { selectedFurnitureType: "portaHorno", furniture: { width: 600, depth: 560, backMount: "inset", shelves: 1 } };
  const materials = calculateMaterialsFromForm(form);
  assert.equal(materials.pieces.find(piece => piece.item.startsWith("Lateral porta horno")).length, 1990);
  assert.equal(materials.pieces.find(piece => piece.item === "Entrepiso porta horno").quantity, 2);
  assert.equal(materials.pieces.find(piece => piece.item === "Puerta elevable porta horno").width, 714);
  assert.equal(materials.pieces.find(piece => piece.item === "Puerta batiente").width, 714);
  assert.ok(materials.pieces.some(piece => piece.item === "Estante superior porta horno"));
  const plans = generatePiecePlans(form, materials);
  assert.equal(plans.find(plan => plan.title === "Techo").operations.filter(op => /bisagra/.test(op.label)).length, 4);
  assert.equal(plans.find(plan => plan.title === "Entrepiso porta horno").operations.length, 0);
  assert.ok(plans.find(plan => plan.title === "Lateral porta horno izquierdo").operations.filter(op => /bisagra/.test(op.label)).every(op => op.y < 720));
  const micro = calculateMaterialsFromForm({ selectedFurnitureType: "portaMicroondas", furniture: { width: 600, height: 400, depth: 330, contentMode: "doors", doorCount: 1 } });
  assert.equal(micro.pieces.find(piece => piece.item === "Piso").width, 400);
  assert.ok(!micro.pieces.some(piece => /^Puerta/.test(piece.item)));
});

test("island distances use the footprint and the selected room references", () => {
  const modules = [
    { type: "bajoMesada", depth: 560, wallId: "principal" },
    { type: "alacena", depth: 650, wallId: "principal" },
    { wallId: "island", x: 100, width: 800, depth: 800 },
    { wallId: "island", x: 900, width: 700, depth: 800 }
  ];
  const layout = { mode: "lineal", plannerWidth: 3200, roomDepth: 3000, islandSideGap: 350, islandFrontGap: 900 };
  const left = kitchenIslandPlacement(layout, modules);
  assert.deepEqual([left.x, left.z, left.span, left.start], [350, 1460, 1500, 100]);
  const right = kitchenIslandPlacement({ ...layout, islandSide: "right", islandFrom: "wall" }, modules);
  assert.deepEqual([right.x, right.z], [1350, 900]);
  const clamped = kitchenIslandPlacement({ ...layout, islandFrontGap: 9999 }, modules);
  assert.equal(clamped.z + clamped.thickness, 3000);
  assert.equal(kitchenIslandPlacement({ ...layout, roomDepth: 1200 }, modules).fits, false);
});

test("survey fixtures include distinct geometry for windows and electrical hardware", () => {
  assert.equal(surveyFixtureParts("Ventana", 1000, 700, 0).length, 4);
  assert.equal(surveyFixtureParts("Toma corriente", 150, 80, 0).length, 4);
  assert.equal(surveyFixtureParts("Llave de luz", 150, 80, 0).length, 2);
  assert.equal(surveyFixtureParts("Extractor", 450, 150, 100)[0][4], 100);
});

test("600 mm base cabinet uses two rails, or a grooved top with an inset back", () => {
  const form = { selectedFurnitureType: "bajoMesada", furniture: { width: 600, height: 720, depth: 560 } };
  const dimensions = piece => [Number(piece.length), Number(piece.width)];
  const nailed = calculateMaterialsFromForm(form);
  assert.deepEqual(dimensions(nailed.backs[0]), [594, 714]);
  assert.deepEqual(nailed.pieces.filter(piece => piece.item.startsWith("Travesano")).map(piece => [...dimensions(piece), piece.quantity]), [[563, 80, 2]]);
  const plans = generatePiecePlans(form, nailed);
  assert.deepEqual(plans.filter(plan => plan.title === "Travesano superior").map(plan => plan.quantity), [2]);
  const lateral = plans.find(plan => plan.title.startsWith("Lateral bajo"));
  assert.deepEqual(lateral.operations.filter(op => op.diameter === 5).map(op => [op.x, op.y]),
    [[40, 309], [510, 309], [40, 349], [510, 349], [40, 389], [510, 389]]);
  assert.deepEqual(dimensions(nailed.pieces.find(piece => piece.item === "Estante")), [563, 550]);
  const insetForm = { ...form, furniture: { ...form.furniture, backMount: "inset", topConstruction: "full" } };
  const inset = calculateMaterialsFromForm(insetForm);
  assert.deepEqual(dimensions(inset.backs[0]), [577, 697]);
  assert.deepEqual(dimensions(inset.pieces.find(piece => piece.item === "Estante")), [563, 531]);
  const grooved = generatePiecePlans(insetForm, inset).filter(plan => plan.backGroove);
  assert.ok(grooved.some(plan => plan.title === "Techo"));
  assert.ok(grooved.some(plan => plan.title === "Piso"));
  assert.ok(grooved.every(plan => plan.backGroove.depth === 8));
});

test("pantry internal drawers keep guide lines and synchronize shifted hinge heights", () => {
  const form = { selectedFurnitureType: "despensero", furniture: {
    width: 600, height: 1900, depth: 560, contentMode: "doors", internalDrawerCount: 3, shelves: 4
  } };
  const materials = calculateMaterialsFromForm(form);
  assert.equal(materials.pieces.find(piece => piece.item === "Frente cajon chico")?.quantity, 3);
  const plans = generatePiecePlans(form, materials);
  const side = plans.find(plan => plan.title === "Lateral despensero izquierdo");
  const door = plans.find(plan => plan.kind === "door");
  const cupYs = door.operations.filter(op => op.diameter === 35).map(op => op.y + 3);
  assert.deepEqual([...new Set(side.operations.filter(op => op.label === "Base bisagra").map(op => op.y))], cupYs);
  assert.ok(Math.min(...cupYs) >= 380);
  assert.equal(side.operations.filter(op => op.type === "guide-line").length, 3);
  assert.ok(plans.find(plan => plan.kind === "drawer-side").operations.some(op => op.type === "guide-line"));
});

test("sink base keeps the standard body and broom cabinet has one upper shelf", () => {
  const sink = { selectedFurnitureType: "bajoMesada", furniture: { modelId: "sink", width: 800, height: 720, depth: 560 } };
  const base = calculateMaterialsFromForm(sink);
  assert.equal(base.pieces.find(piece => piece.item === "Travesano superior")?.quantity, 2);
  assert.equal(base.pieces.find(piece => piece.item === "Estante")?.quantity, 1);
  assert.deepEqual(base.backs.map(piece => [piece.length, piece.width]), [[794, 714]]);
  const broom = { selectedFurnitureType: "escobero", furniture: { width: 400, height: 1900, depth: 560 } };
  const materials = calculateMaterialsFromForm(broom);
  assert.equal(materials.pieces.find(piece => piece.item === "Estante")?.quantity, 1);
  const side = generatePiecePlans(broom, materials).find(plan => plan.kind === "side");
  assert.deepEqual([...new Set(side.operations.filter(op => op.diameter === 5).map(op => op.y))], [1549, 1589, 1629]);
});

test("blind corner clearance checks the door, not the fixed front", () => {
  const layout = { mode: "l", sideWallPosition: "derecha", plannerWidth: 3000, plannerSideWidth: 2400, plannerHeight: 2400, plannerSideHeight: 2400 };
  const corner = { modelId: "blind-base-right", wallId: "lateral", x: 0, y: 1500, width: 1145, height: 720, depth: 560, contentMode: "doors", doorCount: 1 };
  const neighbor = { wallId: "principal", name: "Vecino", x: 1900, y: 1500, width: 540, height: 720, depth: 560 };
  assert.equal(findCabinetOpeningConflicts([corner, neighbor], { layout }).length, 0);
  assert.ok(findCabinetOpeningConflicts([corner, { ...neighbor, depth: 700 }], { layout }).some(issue => issue.label === "Puerta del esquinero"));
});

test("perpendicular fronts are checked against closed handles, not simultaneous openings", () => {
  const layout = { mode: "l", sideWallPosition: "derecha", plannerWidth: 3000, plannerSideWidth: 2400, plannerHeight: 2400, plannerSideHeight: 2400 };
  const shared = { y: 1500, width: 600, height: 720, depth: 560, contentMode: "doors", doorCount: 1 };
  const modules = [
    { ...shared, name: "Bajo principal", wallId: "principal", x: 1840, doorSwing: "right" },
    { ...shared, name: "Bajo lateral", wallId: "lateral", x: 585, doorSwing: "left" }
  ];
  assert.equal(kitchenCornerOverlap(layout, modules), false);
  assert.equal(findCabinetOpeningConflicts(modules, { layout }).length, 0);
  const door = { ...modules[0], x: 1820 };
  const drawer = { ...modules[1], x: 565, contentMode: "drawers", drawerSmall: 1, doorCount: 0 };
  const handleIssues = handles => findCabinetOpeningConflicts([door, { ...drawer, handles }], { layout })
    .filter(issue => issue.obstacle.includes("manija"));
  assert.ok(handleIssues("manija").some(issue => issue.module === door && issue.obstacle.includes("cerrado")));
  assert.equal(handleIssues("manijon").length, 0);
  assert.equal(handleIssues("push").length, 0);
  const closedDoor = { ...door, x: 1440, doorSwing: "left", handles: "manija" };
  const movingDrawer = { ...drawer, drawerLarge: 1 };
  assert.ok(findCabinetOpeningConflicts([closedDoor, movingDrawer], { layout })
    .some(issue => issue.module === movingDrawer && issue.obstacle.includes("manija de puerta")));
});

test("cabinet finish covers partly exposed sides and lift hinges go on the top", () => {
  const color = "Roble - Aglomerado 18mm";
  const form = { selectedFurnitureType: "cocina", kitchenLayout: { mode: "lineal", modules: [
    { id: "base", type: "bajoMesada", x: 0, y: 900, width: 600, height: 720, depth: 560, frontColor: color, exteriorColor: color },
    { id: "tall", type: "despensero", x: 600, y: 0, width: 600, height: 1620, depth: 560, frontColor: color, exteriorColor: color },
    { id: "lift", type: "sobreArmario", x: 1200, y: 0, width: 600, height: 350, depth: 560, frontColor: color, exteriorColor: color, doorCount: 1 }
  ] } };
  const materials = calculateMaterialsFromForm(form);
  const from = (id, name) => materials.pieces.find(row => row.item === name && row.sources?.some(source => source.sourceModuleId === id));
  assert.notEqual(from("base", "Piso").color, color);
  assert.equal(from("base", "Piso").frontEdgeColor, color);
  assert.notEqual(from("base", "Lateral bajo mesada derecho").color, color);
  assert.equal((from("tall", "Lateral despensero izquierdo") || from("tall", "Lateral despensero")).color, color);
  assert.equal(from("lift", "Piso").color, color);
  assert.ok(materials.hardware.some(row => row.item === "Brazo amortiguador"));
  const plans = generatePiecePlans(form, materials).filter(plan => plan.sourceModuleId === "lift");
  assert.equal(plans.find(plan => plan.title === "Techo").operations.length, 4);
  assert.equal(plans.find(plan => plan.title === "Puerta elevable").operations.length, 6);
  assert.equal(findMountingHoleConflicts(plans).length, 0);
});

test("a single kitchen door places its cups and mounting holes on the chosen side", () => {
  const form = { selectedFurnitureType: "cocina", kitchenLayout: { modules: [
    { id: "single", type: "bajoMesada", width: 600, height: 720, depth: 560,
      doorCount: 1, doorSwing: "right", contentMode: "doors" }
  ] } };
  const plans = generatePiecePlans(form, calculateMaterialsFromForm(form));
  assert.equal(plans.find(plan => plan.kind === "door").doorSwing, "right");
  assert.equal(plans.find(plan => /lateral bajo mesada derecho/i.test(plan.title)).operations.filter(op => /bisagra/i.test(op.label)).length, 4);
  assert.equal(plans.find(plan => /lateral bajo mesada izquierdo/i.test(plan.title)).operations.filter(op => /bisagra/i.test(op.label)).length, 0);
});

test("blind corners keep one full shelf and machine only the movable front", () => {
  for (const [group, type, depth, height] of [["base", "bajoMesada", 560, 720], ["upper", "alacena", 330, 600]]) {
    for (const side of ["right", "left"]) {
      const width = depth * 2 + 25;
      const module = { id: "blind", modelId: `blind-${group}-${side}`, type, width, depth, height, doorCount: 1, x: 0, y: 0, wallId: "principal" };
      const form = { selectedFurnitureType: "cocina", kitchenLayout: { modules: [module] } };
      assert.equal(splitKitchenDoorModule(module).length, 1);
      const materials = calculateMaterialsFromForm(form);
      assert.deepEqual(materials.hardware.filter(item => /Bisagra/i.test(item.item)).map(({item,quantity}) => [item,quantity]), [["Bisagra 180",2]]);
      assert.equal(materials.pieces.find(item => item.item === "Estante esquinero entero").length, width - 37);
      const plans = generatePiecePlans(form, materials);
      assert.equal(plans.find(plan => plan.title === "Frente fijo esquinero").operations.length, 0);
      assert.equal(plans.find(plan => plan.title.startsWith("Puerta batiente esquinero")).operations.length, 6);
      assert.equal(plans.filter(plan => plan.title.startsWith("Lateral esquinero ciego") && plan.operations.some(op => /bisagra/i.test(op.label))).length, 1);
      const front = plans.find(plan => plan.kind === "kitchen-front-plan").modules[0].blindCorner;
      assert.equal(front.fixedX, side === "right" ? 0 : width - depth);
      assert.equal(front.doorWidth, depth - 3);
    }
  }
});

test("L kitchen reserves each tier on both walls, including mirrored corners", () => {
  const layout = { plannerWidth: 3000, plannerSideWidth: 2400, plannerHeight: 2400, plannerSideHeight: 2400,
    plannerBase: true, plannerUpper: true };
  for (const [zone, depth, size] of [["base", 560, 1145], ["upper", 330, 685]]) {
    for (const side of ["derecha", "izquierda"]) {
      const config = { ...layout, sideWallPosition: side };
      const left = side === "izquierda";
      const main = blindCornerRun(config, "principal", zone, depth);
      const lateral = blindCornerRun(config, "lateral", zone, depth);
      assert.deepEqual([main.start, main.end], left ? [depth, 3000] : [0, 3000 - depth]);
      assert.deepEqual([lateral.start, lateral.end], left ? [0, 2400 - size] : [size, 2400]);
      assert.equal(lateral.corner.width, size);
      assert.equal(lateral.corner.x, left ? 2400 - size : 0);
    }
  }
  assert.deepEqual(blindCornerRun({ ...layout, plannerSideWidth: 1000 }, "lateral", "base", 560),
    { start: 560, end: 1000, corner: null });
});

test("L-shaped proposals reserve the correct end of the lateral wall", () => {
  const modules = [{ x: 2400, width: 600, depth: 560 }, { x: 0, width: 500, depth: 330 }];
  assert.deepEqual(lateralCornerClearance(modules, "derecha", 3000, 2400), { start: 580, width: 1820, reserve: 580 });
  assert.deepEqual(lateralCornerClearance(modules, "izquierda", 3000, 2400), { start: 0, width: 2050, reserve: 350 });
});

test("a clear three-meter kitchen uses the widest cabinets first", () => {
  const [proposal] = proposeBaseCabinets({ totalWidth: 3000, totalHeight: 2400, availableDepth: 600 }, [], { preferWide: true, includeUpper: true });
  for (const type of ["bajoMesada", "alacena"]) assert.deepEqual(proposal.modules.filter(module => module.type === type).map(module => module.width), [1200, 1200, 600]);
  assert.deepEqual(widestKitchenRun(3000, [500, 1000, 1200, 600]), [1200, 1200, 600]);
  assert.deepEqual(widestKitchenRun(3000, [500, 1000]), [1000, 1000, 1000]);
});

test("saved L layouts detect physical overlap rather than edge contact", () => {
  const layout = { mode: "l", sideWallPosition: "derecha", plannerWidth: 3000, plannerSideWidth: 2400,
    plannerHeight: 2400, plannerSideHeight: 2400 };
  const main = { wallId: "principal", x: 2300, y: 1500, width: 700, height: 720, depth: 560 };
  const side = { wallId: "lateral", x: 0, y: 1500, width: 1145, height: 720, depth: 560 };
  assert.ok(kitchenCornerOverlap(layout, [main, side]));
  assert.equal(kitchenCornerOverlap(layout, [{ ...main, width: 140 }, side]), false);
});

test("tall and corner alternatives are excluded where a confirmed obstacle overlaps them", () => {
  const environment = { totalWidth: 1800, totalHeight: 2400, availableDepth: 950 };
  const options = { includeUpper: true, includeTall: true, cornerSide: "derecha" };
  const clear = proposeBaseCabinets(environment, [], options);
  for (const type of ["despensero", "portaHorno", "esquinero"])
    assert.ok(clear.some(variant => variant.modules.some(module => module.type === type)));
  const window = { x: 0, y: 600, width: 1800, height: 450, depth: 950, margin: 0 };
  const blockedTall = proposeBaseCabinets(environment, [window], options);
  assert.ok(blockedTall.length);
  assert.ok(blockedTall.every(variant => variant.modules.every(module => !["despensero", "portaHorno"].includes(module.type))));
  const cornerObstacle = { x: 1600, y: 1750, width: 30, height: 80, depth: 950, margin: 0 };
  const blockedCorner = proposeBaseCabinets(environment, [cornerObstacle], options);
  assert.ok(blockedCorner.length);
  assert.ok(blockedCorner.every(variant => variant.modules.every(module => module.type !== "esquinero")));
});

test("wardrobe perspective is numbered between the front and the part sheets", () => {
  const form = { selectedFurnitureType: "placard", furniture: { width: 1800, height: 2200, depth: 600 },
    placard: { width: 1800, height: 2200, depth: 600, cells: [{ width: 1763 }] } };
  const plans = generatePiecePlans(form, calculateMaterialsFromForm(form));
  assert.equal(plans[0].kind, "front-plan");
  assert.equal(plans[1].kind, "perspective-plan");
  assert.equal(plans[1].number, 2);
  assert.equal(plans[2].number, 3);
});

test("stock suggestions use optimized full sheets and do not guess ambiguous matches", () => {
  const form = { selectedFurnitureType: "esquinero", furniture: { width: 900, height: 720, depth: 900, doorCount: 1 } };
  const groups = calculateBoardOptimization(calculateMaterialsFromForm(form)).pieces.groups;
  assert.ok(groups.length);
  const [sheet] = groups;
  const item = { id: "sheet", name: sheet.color, unit: "unidad" };
  assert.equal(suggestManufacturingStock(form, [item]).quantities.sheet, sheet.boards.length);
  const ambiguous = suggestManufacturingStock(form, [item, { ...item, id: "other" }]);
  assert.equal(ambiguous.quantities.sheet, undefined);
  assert.ok(ambiguous.unmatched.some(row => row.name === sheet.color));
});

test("photo finish preference uses brightness but ignores transparent pixels", () => {
  assert.equal(photoFinishPreference([30, 30, 30, 255, 255, 255, 255, 0]), "Blanco luminoso");
  assert.equal(photoFinishPreference([230, 220, 210, 255]), "Madera calida");
  assert.equal(photoFinishPreference([0, 0, 0, 0]), null);
});
import { cabinetSurveyPieces, overlapsSurveyRect } from "../src/engine/siteSurvey.js";
import { BOARD } from "../src/domain.js";

test("upper cabinets leave confirmed windows clear", () => {
  const environment = { totalWidth: 1200, totalHeight: 2400, availableDepth: 600 };
  const window = { x: 50, y: 350, width: 450, height: 500, depth: 600, margin: 20 };
  const proposals = proposeBaseCabinets(environment, [window], { includeUpper: true });
  assert.equal(proposals.length, 2);
  for (const proposal of proposals) {
    const uppers = proposal.modules.filter(module => module.type === "alacena");
    assert.equal(uppers.length, 1);
    assert.equal(uppers[0].x, 600);
    assert.equal(2400 - uppers[0].y - uppers[0].height, 1500);
  }
});

test("photo proposals avoid surveyed structural conflicts and feed plans and production", () => {
  const environment = { totalWidth: 1800, totalHeight: 2400, availableDepth: 560 };
  const zone = { x: 575, y: 1700, width: 80, height: 100, margin: 20, depth: 40 };
  const proposals = proposeBaseCabinets(environment, [zone]);
  assert.equal(proposals.length, 2);
  for (const { modules } of proposals) {
    assert.equal(modules.reduce((sum, module) => sum + module.width, 0), 1800);
    assert.ok(modules.every(module => !cabinetSurveyPieces(module, BOARD.thickness).some(piece => overlapsSurveyRect(piece, zone))));
    const form = { selectedFurnitureType: "cocina", kitchenLayout: { plannerWidth: 1800,
      modules: modules.map((module, index) => ({ ...module, id: String(index), type: "bajoMesada" })) } };
    const materials = calculateMaterialsFromForm(form);
    assert.ok(materials.pieces.length);
    assert.ok(calculateBoardOptimization(materials).pieces.totalBoards);
    assert.equal(generatePiecePlans(form, materials)[0].modules.length, modules.length);
  }
  assert.deepEqual(proposeBaseCabinets({ ...environment, availableDepth: "" }), []);
});

test("wide kitchen cabinets become adjacent modules with no leaf wider than 600 mm", () => {
  const wide = { id: "wide", type: "alacena", x: 100, width: 1810, height: 600, depth: 330, contentMode: "doors", doorCount: 3 };
  const parts = splitKitchenDoorModule(wide);
  assert.equal(parts.length, 2);
  assert.equal(parts[0].x, 100);
  assert.equal(parts[1].x, parts[0].x + parts[0].width);
  assert.equal(parts[1].x + parts[1].width, 1910);
  assert.ok(parts.every(part => part.doorCount === 2 && part.width / 2 - 3 <= 600));
  assert.equal(splitKitchenDoorModule({ ...wide, width: 1206, doorCount: 2 }).length, 1);
  assert.equal(splitKitchenDoorModule({ ...wide, width: 1207, doorCount: 2 }).length, 2);
  assert.equal(splitKitchenDoorModule({ ...wide, width: 604, doorCount: 1 }).length, 2);
  const form = { selectedFurnitureType: "cocina", kitchenLayout: { modules: [wide] } };
  const materials = calculateMaterialsFromForm(form);
  const doors = materials.pieces.filter(piece => piece.doorSwing);
  assert.equal(doors.reduce((sum, piece) => sum + piece.quantity, 0), 4);
  assert.ok(doors.every(piece => piece.length <= 600));
  const [front] = generatePiecePlans(form, materials);
  assert.deepEqual(front.modules.map(module => module.width), [905, 905]);
});

test("a manually widened cabinet stays one body in production and in the elevation", () => {
  const module = { id: "manual", type: "alacena", width: 1500, height: 600, depth: 330,
    contentMode: "doors", doorCount: 2, keepManualWidth: true };
  assert.deepEqual(splitKitchenDoorModule(module), [module]);
  const form = { selectedFurnitureType: "cocina", kitchenLayout: { modules: [module] } };
  const materials = calculateMaterialsFromForm(form);
  const [front] = generatePiecePlans(form, materials);
  assert.deepEqual(front.modules.map(({ id, width }) => [id, width]), [["manual", 1500]]);
  assert.deepEqual(materials.pieces.filter(piece => piece.item === "Piso").map(piece => [piece.length, piece.quantity]), [[1463, 1]]);
});

test("corner cabinets keep side drilling and hinge quantities in sync", () => {
  for (const doorCount of [1, 2]) {
    const form = { selectedFurnitureType: "esquinero", furniture: { width: 900, height: 720, depth: 900, doorCount } };
    const materials = calculateMaterialsFromForm(form);
    const plans = generatePiecePlans(form, materials);
    assert.equal(materials.hardware.find(item => item.item === "Bisagra").quantity, doorCount * 2);
    assert.equal(plans.flatMap(plan => plan.operations).filter(hole => /base bisagra/i.test(hole.label)).length, doorCount * 4);
    assert.deepEqual(findMountingHoleConflicts(plans), []);
  }
});

test("double-front islands drill both edges without duplicating the side panels", () => {
  const form = { selectedFurnitureType: "cocina", kitchenLayout: { modules: [{
    id: "island", wallId: "island", type: "bajoMesada", width: 900, height: 720, depth: 900,
    contentMode: "doors", doorCount: 2, rear: { contentMode: "doors", doorCount: 2 }
  }] } };
  const materials = calculateMaterialsFromForm(form);
  const plans = generatePiecePlans(form, materials);
  const sides = plans.filter(plan => plan.cabinetMount?.mounts);
  assert.equal(sides.length, 2);
  for (const side of sides) {
    const holes = side.operations.filter(op => /base bisagra/i.test(op.label));
    assert.equal(holes.length, 8);
    assert.deepEqual([...new Set(holes.map(hole => hole.x))].sort((a, b) => a - b), [20, 53, 847, 880]);
  }
  assert.equal(materials.hardware.find(item => item.item === "Bisagra").quantity, 8);
  assert.deepEqual(findMountingHoleConflicts(plans), []);
});

test("double-front island drawers drill from their own front edge", () => {
  const form = { selectedFurnitureType: "cocina", kitchenLayout: { modules: [{
    id: "island", wallId: "island", type: "bajoMesada", width: 900, height: 720, depth: 900,
    contentMode: "drawers", drawerSmall: 2, rear: { contentMode: "drawers", drawerSmall: 1 }
  }] } };
  const materials = calculateMaterialsFromForm(form);
  const plans = generatePiecePlans(form, materials);
  const sides = plans.filter(plan => plan.cabinetMount?.mounts);
  assert.equal(sides.length, 1);
  assert.equal(sides[0].quantity, 2);
  for (const side of sides) {
    const front = side.operations.filter(op => op.label === "Guia cajon delantera");
    const rear = side.operations.filter(op => op.label === "Guia cajon trasera");
    assert.equal(new Set(front.map(op => op.y)).size, 2);
    assert.equal(new Set(rear.map(op => op.y)).size, 1);
    assert.ok(front.every(op => op.x > 450));
    assert.ok(rear.every(op => op.x < 450));
  }
  assert.deepEqual(findMountingHoleConflicts(plans), []);
});

test("mounting verification uses the hole radius and respects exact tangency", () => {
  const hole = { id: "guide", type: "hole", label: "Guia", x: 398, y: 690, diameter: 5 };
  const plan = { id: "side", kind: "side", width: 400, length: 700, operations: [hole] };
  assert.equal(findMountingHoleConflicts([plan])[0].b, "borde");
  hole.x = 397.5;
  assert.deepEqual(findMountingHoleConflicts([plan]), []);
});

test("the project backup retains photo alignment, plan edits and integer cutting dimensions", async () => {
  const storage = { getItem: key => key.endsWith(":photo") ? '{"x":12,"scale":113}' : null };
  const form = {
    projectNumber: "0001",
    planEdits: { panel: { hole: { x: 123, y: 234, diameter: 7 } } },
    environments: withPhotoAlignments([{ photos: [{ id: "photo" }] }], storage)
  };
  const materials = { pieces: [{ key: "panel", item: "Panel", length: 540.99, width: 472.25, quantity: 3 }] };
  const optimization = calculateBoardOptimization(materials);
  const blob = await createProjectPackageBlob({ form, materials, optimization, plans: [] });
  const project = await readProjectBackup(Object.assign(blob, { name: "test.zip" }));
  assert.deepEqual(project.form.planEdits, form.planEdits);
  const [{ alignment }] = project.form.environments[0].photos;
  assert.equal(readPhotoAlignment("new-id", alignment, storage).scale, 113);
  const placements = project.optimization.pieces.groups[0].boards[0].placements;
  assert.deepEqual(placements.map(({ length, width }) => [length, width]), [[540, 472], [540, 472], [540, 472]]);
  await assert.rejects(() => readProjectBackup(Object.assign(blob.slice(0, 40), { name: "test.zip" })));
});

function storedZipEntries(buffer) {
  const entries = new Map();
  for (let offset = 0; buffer.readUInt32LE(offset) === 0x04034b50;) {
    assert.equal(buffer.readUInt16LE(offset + 8), 0);
    const length = buffer.readUInt32LE(offset + 18);
    const nameEnd = offset + 30 + buffer.readUInt16LE(offset + 26);
    const start = nameEnd + buffer.readUInt16LE(offset + 28);
    entries.set(buffer.toString("utf8", offset + 30, nameEnd), buffer.subarray(start, start + length));
    offset = start + length;
  }
  return entries;
}

test("project ZIP includes usable supplier and machine exports", async () => {
  const form = { projectNumber: "0001", furniture: { width: 600, height: 720, depth: 560 } };
  const materials = {
    pieces: [{ key: "panel", item: "Panel QA", length: 540, width: 472, quantity: 1 },
      { key: "panel2", item: "Panel QA", length: 540, width: 472, quantity: 2 }],
    hardware: [{ item: "Minifix QA", quantity: 4 }]
  };
  const plans = [{ title: "Lateral QA", length: 540, width: 472, operations: [{ type: "hole", x: 50, y: 35, diameter: 5 }] }];
  const zip = storedZipEntries(Buffer.from(await (await createProjectPackageBlob({ form, materials, plans })).arrayBuffer()));
  const read = suffix => {
    const entry = [...zip].find(([name]) => name.endsWith(suffix));
    assert.ok(entry, `Missing ${suffix}`);
    return entry[1];
  };
  assert.match(read("02-planos-del-mueble.pdf").toString(), /^%PDF-/);
  const sheet = file => [...storedZipEntries(read(file))].find(([name]) => name.endsWith("/sheet1.xml"))[1].toString();
  const ottimo = sheet("pedido-de-placas-ottimo.xlsx");
  assert.match(ottimo, /Julián Almada/);
  assert.equal(ottimo.match(/Panel QA/g)?.length, 1);
  assert.match(ottimo, /r="A6"[^>]*><v>1<\/v>/);
  assert.match(ottimo, /r="E6"[^>]*><v>3<\/v>/);
  assert.match(sheet("herrajes-y-accesorios.xlsx"), /Minifix QA/);
  assert.match(read("piezas-corte.csv").toString(), /Panel QA.*540.*472/);
  assert.match(read("piezas-corte.dxf").toString(), /ENTITIES/);
  assert.match(read("procesos-cnc.csv").toString(), /Lateral QA.*50.*35.*5/);
  assert.match(read("procesos-cnc.dxf").toString(), /CIRCLE/);
  assert.match(read("procesos-cnc.xml").toString(), /Lateral QA/);
});
