import assert from "node:assert/strict";
import test from "node:test";
import { calculateMaterialsFromForm } from "../src/engine/materialEngine.js";
import { findMountingHoleConflicts, generatePiecePlans } from "../src/engine/planEngine.js";
import { calculateBoardOptimization } from "../src/engine/optimizationEngine.js";
import { createProjectPackageBlob } from "../src/engine/exportEngine.js";
import { readProjectBackup } from "../src/engine/projectImport.js";
import { readPhotoAlignment, withPhotoAlignments } from "../src/engine/surveyPhotos.js";
import { splitKitchenDoorModule } from "../src/engine/kitchenDoors.js";
import { photoFinishPreference, proposeBaseCabinets } from "../src/engine/photoDesign.js";

test("photo finish preference uses brightness but ignores transparent pixels", () => {
  assert.equal(photoFinishPreference([30, 30, 30, 255, 255, 255, 255, 0]), "Blanco luminoso");
  assert.equal(photoFinishPreference([230, 220, 210, 255]), "Madera calida");
  assert.equal(photoFinishPreference([0, 0, 0, 0]), null);
});
import { cabinetSurveyPieces, overlapsSurveyRect } from "../src/engine/siteSurvey.js";
import { BOARD } from "../src/domain.js";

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
  assert.equal(sides.length, 2);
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
