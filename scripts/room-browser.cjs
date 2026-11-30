// Run explicitly against a local Vite server with Playwright and Chrome available.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");

const url = process.env.ROOM_TEST_URL || "http://127.0.0.1:5191";
const html = `<style>body{margin:0}.room-scene-viewport{height:460px}canvas{display:block;touch-action:none}</style>
<div id="root"></div><script type="module" src="/src/room-browser-fixture.jsx"></script>`;
const fixture = `
import React from "/node_modules/.vite/deps/react.js";
import ReactDOM from "/node_modules/.vite/deps/react-dom_client.js";
import RoomScene from "/src/RoomScene.jsx";
function Fixture(){
  const [changed,setChanged]=React.useState(false);
  const [kitchen,setKitchen]=React.useState(false);
  const boxes=[
    {x:0,y:0,z:0,w:600,h:720,d:20,color:changed?"#347ca2":"#46aa64"},
    ...["lower","upper"].map((foldLeaf,index)=>({
      x:0,y:index*361,z:450,w:600,h:358,d:20,color:"#bb4833",moduleId:"a",
      motion:{kind:"door",angle:0,span:600,direction:1,lift:true,foldLeaf,foldGroup:"a",foldGap:3}
    }))
  ];
  const cabinet=(id,x,z,lateral)=>{
    const put=(u,y,v,w,h,d,color,motion)=>lateral
      ? {x:x-v-d,y,z:z+u,w:d,h,d:w,color,moduleId:id,motion}
      : {x:x+u,y,z:z+v,w,h,d,color,moduleId:id,motion};
    const angle=lateral?-Math.PI/2:0;
    return [
      put(0,0,0,18,720,470,"#d9d5cd"),
      put(582,0,0,18,720,470,"#d9d5cd"),
      put(18,0,0,564,18,470,"#d9d5cd"),
      put(18,702,0,564,18,470,"#d9d5cd"),
      put(18,350,0,564,18,450,"#d9d5cd"),
      put(2,2,470,596,515,18,changed&&id==="principal"?"#347ca2":"#bb4833",{kind:"door",angle,span:596,hinge:-1,direction:1}),
      put(2,521,470,596,195,18,"#b99a75",{kind:"drawer",angle,span:596,direction:1,travel:310})
    ];
  };
  const scene=kitchen?[...cabinet("principal",0,0,false),...cabinet("lateral",1200,500,true)]:boxes;
  return React.createElement(React.Fragment,null,React.createElement("button",{onClick:()=>setChanged(!changed)},"Cambiar acabado"),React.createElement("button",{onClick:()=>setKitchen(true)},"Cocina en L"),React.createElement(RoomScene,{key:kitchen?"kitchen":"single",boxes:scene}));
}
ReactDOM.createRoot(document.querySelector("#root")).render(React.createElement(Fixture));
`;

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] });
  try {
    for (const mobile of [false, true]) {
      const page = await browser.newPage({ viewport: mobile ? { width: 390, height: 780 } : { width: 1000, height: 780 }, hasTouch: mobile, isMobile: mobile });
      await page.route("**/room-browser-qa", route => route.fulfill({ contentType: "text/html", body: '<meta name="viewport" content="width=device-width, initial-scale=1">' + html }));
      await page.route("**/src/room-browser-fixture.jsx", route => route.fulfill({ contentType: "text/javascript", body: fixture }));
      await page.goto(url + "/room-browser-qa");
      const canvas = page.locator("canvas");
      await canvas.waitFor();
      await page.getByRole("button", { name: "Frente", exact: true }).click();
      const shot = () => canvas.screenshot();
      const settle = () => page.waitForTimeout(550);
      const closed = await shot();
      const bounds = await canvas.boundingBox();
      const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2 + 25;
      if (mobile) await page.touchscreen.tap(x, y);
      else await page.mouse.click(x, y);
      await settle();
      const opened = await shot();
      assert.notDeepEqual(opened, closed, "tap opens the folding front");
      await page.getByRole("button", { name: "Abrir puertas y cajones" }).click();
      await settle();
      assert.deepEqual(await shot(), opened, "tapping one leaf already opens both leaves");
      await page.getByRole("button", { name: "Cambiar acabado" }).click();
      await settle();
      assert.notDeepEqual(await shot(), opened, "the exposed backing changes color");
      await page.getByRole("button", { name: "Cambiar acabado" }).click();
      await settle();
      assert.deepEqual(await shot(), opened, "the same camera and open front survive both finish changes");
      if (mobile) {
        await page.getByRole("button", { name: "Gestos 3D" }).click();
        const cdp = await page.context().newCDPSession(page);
        for (const [type, points] of [["touchStart", [{x,y}]], ["touchMove", [{x:x+65,y:y+12}]], ["touchMove", [{x:x+5,y}]], ["touchEnd", []]]) {
          await cdp.send("Input.dispatchTouchEvent", { touchPoints: points, type });
        }
      } else {
        await page.mouse.move(x,y); await page.mouse.down();
        await page.mouse.move(x+65,y+12,{steps:6}); await page.mouse.move(x+5,y,{steps:6}); await page.mouse.up();
      }
      await settle();
      const orbited = await shot();
      assert.notDeepEqual(orbited, opened, "drag changes the camera");
      await page.getByRole("button", { name: "Cambiar acabado" }).click();
      await page.getByRole("button", { name: "Cambiar acabado" }).click();
      await settle();
      assert.deepEqual(await shot(), orbited, "finish changes preserve an orbited camera");
      await page.getByRole("button", { name: "Frente", exact: true }).click();
      assert.deepEqual(await shot(), opened, "drag does not toggle the open front");
      await page.getByRole("button", { name: "Cocina en L" }).click();
      await page.getByRole("button", { name: "Perspectiva", exact: true }).click();
      const kitchenClosed = await shot();
      await page.getByRole("button", { name: "Abrir puertas y cajones" }).click();
      await settle();
      const kitchenOpen = await shot();
      assert.notDeepEqual(kitchenOpen, kitchenClosed, "the L-shaped kitchen animates its fronts");
      await page.getByRole("button", { name: "Cambiar acabado" }).click();
      await settle();
      assert.notDeepEqual(await shot(), kitchenOpen, "the selected wall finish is visible");
      await page.getByRole("button", { name: "Cambiar acabado" }).click();
      await settle();
      assert.deepEqual(await shot(), kitchenOpen, "finish comparison preserves open kitchen fronts and camera");
      await page.getByRole("button", { name: "Cerrar puertas y cajones" }).click();
      await settle();
      assert.deepEqual(await shot(), kitchenClosed, "all fronts return to their closed pose");
      console.log(mobile ? "Tactil emulado: OK" : "Escritorio: OK");
      await page.close();
    }
    const mobileEditor = process.env.QA_MOBILE_EDITOR === "1";
    const page = await browser.newPage(mobileEditor
      ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
      : { viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(8000);
    page.on("pageerror", error => console.error(error.message));
    await page.route("**/src/state/cloud.js*", route => route.fulfill({
      contentType: "text/javascript", body: "export const cloud = null; export const cloudUser = () => null;"
    }));
    await page.addInitScript(() => {
      const finish = "Roble Ensayo - Aglomerado 18mm";
      localStorage.setItem("imperio-v2-price-catalog", JSON.stringify([{ descripcion: finish }]));
      localStorage.setItem("imperio-v2-section-guide:desarrollo@imperiomuebles.local:genericEditor", "seen");
      localStorage.setItem("imperio-v2-section-guide:desarrollo@imperiomuebles.local:home", "seen");
      localStorage.setItem("imperio-v2-ficha-trabajo", JSON.stringify({
        selectedFurnitureType: "cocina", furniture: { type: "Cocina completa", width: 3000, height: 2400, depth: 560 },
        kitchenLayout: { mode: "l", wallView: "principal", sideWallPosition: "derecha", plannerWidth: 3000, plannerHeight: 2400,
          plannerSideWidth: 2400, plannerSideHeight: 2400, modules: [
            { id: "qa-base", name: "Bajo principal QA", wallId: "principal", type: "bajoMesada", x: 200, y: 1500, width: 600, height: 720, depth: 560, contentMode: "doors", doorCount: 1 },
            { id: "qa-drawer", name: "Cajonera lateral QA", wallId: "lateral", type: "bajoMesada", x: 650, y: 1500, width: 600, height: 720, depth: 560, contentMode: "drawers", drawerSmall: 3 }
          ] }
      }));
    });
    await page.goto(url);
    await page.evaluate(() => new Promise((resolve, reject) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 64;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ca9b68"; ctx.fillRect(0, 0, 64, 64);
      ctx.fillStyle = "#5e381e"; ctx.fillRect(0, 0, 12, 64);
      const request = indexedDB.open("imperio-v2-melamine-images", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("images", { keyPath: "key" });
      request.onerror = reject;
      request.onsuccess = () => {
        const tx = request.result.transaction("images", "readwrite");
        tx.objectStore("images").put({ key: "ROBLE ENSAYO AGLOMERADO", imageUrl: canvas.toDataURL(), sampleWidth: 300, sampleHeight: 300 });
        tx.oncomplete = resolve; tx.onerror = reject;
      };
    }));
    const initialGuide = page.getByRole("button", { name: "Entendido", exact: true });
    if (await initialGuide.isVisible()) await initialGuide.click();
    if (mobileEditor) await page.getByRole("button", { name: "Abrir navegacion" }).click();
    await page.locator(".program-menu-button").filter({ hasText: /^Proyecto$/ }).click();
    await page.locator(".program-menu-panel").getByRole("button", { name: "Editor", exact: true }).click();
    const guide = page.getByRole("button", { name: "Entendido", exact: true });
    if (await guide.isVisible()) await guide.click();
    if (process.env.QA_BASE_DRAWERS === "1") {
      await page.locator(".kitchen-module-block").filter({ hasText: "Bajo principal QA" }).click();
      const inspector = page.locator("#kitchen-properties");
      await inspector.getByRole("button", { name: "Cajones", exact: true }).click();
      for (const [label, count] of [["2 grandes + 1 chico", 3], ["1 grande + 3 chicos", 4], ["5 chicos", 5]]) {
        const preset = inspector.getByRole("button", { name: label, exact: true });
        await preset.click();
        assert.equal(await preset.getAttribute("aria-pressed"), "true");
        assert.equal(await page.locator(".kitchen-module-block.selected .module-drawer-stack i").count(), count);
      }
      const pulls = inspector.locator("label").filter({ hasText: /^Tirador/ }).locator("select");
      await pulls.selectOption("none");
      assert.equal(await pulls.inputValue(), "none");
      await inspector.getByRole("button", { name: "Luces", exact: true }).click();
      assert.ok(await inspector.locator("#kitchen-lighting").isVisible());
      await page.locator('button[data-guide="room-view"]').click();
      const viewer = page.locator(".room-model-preview");
      const scene = viewer.locator("canvas");
      const closed = await scene.screenshot();
      await viewer.getByRole("button", { name: "Abrir puertas y cajones" }).click();
      await page.waitForTimeout(550);
      assert.notDeepEqual(await scene.screenshot(), closed);
      await page.close();
      console.log("Editor real: presets de cajones, sin tirador y luces OK");
      return;
    }
    await page.getByText("Cocina completa en 3D", { exact: true }).click();
    const viewer = page.locator(".room-model-preview");
    const canvas = viewer.locator("canvas");
    await canvas.waitFor();
    const closed = await canvas.screenshot();
    if (mobileEditor) {
      const session = await page.context().newCDPSession(page);
      const box = await canvas.boundingBox();
      const x = Math.round(box.x + box.width / 2), y = Math.round(box.y + box.height / 2);
      const pair = distance => [{ x: x - distance, y, id: 1 }, { x: x + distance, y, id: 2 }];
      for (const [type, points] of [["touchStart", pair(24)], ["touchMove", pair(50)], ["touchMove", pair(75)], ["touchEnd", []]]) {
        await session.send("Input.dispatchTouchEvent", { type, touchPoints: points });
      }
      assert.notDeepEqual(await canvas.screenshot(), closed, "two fingers zoom the complete kitchen");
    }
    await viewer.getByRole("button", { name: "Abrir puertas y cajones" }).click();
    await page.waitForTimeout(650);
    assert.notDeepEqual(await canvas.screenshot(), closed);
    await viewer.getByRole("button", { name: "Acabados", exact: true }).click();
    await viewer.locator('select:has(option[value="qa-drawer"])').selectOption("qa-drawer");
    await viewer.getByLabel("Superficie").selectOption("exteriorColor");
    await viewer.getByLabel("Muestra de melamina").selectOption("ROBLE ENSAYO AGLOMERADO");
    await page.waitForTimeout(650);
    const preview = await canvas.screenshot();
    const camera = await canvas.boundingBox();
    await viewer.getByRole("button", { name: "Aplicar al módulo" }).click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("imperio-v2-ficha-trabajo")).kitchenLayout.modules.some(m => m.id === "qa-drawer" && m.frontColor.startsWith("Roble Ensayo")));
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("imperio-v2-ficha-trabajo")).kitchenLayout.modules);
    assert.equal(saved.length, 2);
    assert.equal(saved.find(m => m.id === "qa-drawer").wallId, "lateral");
    assert.equal(saved.find(m => m.id === "qa-base").wallId, "principal");
    assert.ok(!saved.find(m => m.id === "qa-base").frontColor.startsWith("Roble Ensayo"));
    await page.waitForTimeout(650);
    const applied = await canvas.screenshot();
    const appliedBounds = await canvas.boundingBox();
    assert.equal(appliedBounds.width, camera.width);
    assert.equal(appliedBounds.height, camera.height);
    const difference = await page.evaluate(async ([a, b]) => {
      const pixels = async value => {
        const image = await createImageBitmap(await (await fetch("data:image/png;base64," + value)).blob());
        const canvas = new OffscreenCanvas(image.width, image.height);
        const context = canvas.getContext("2d");
        context.drawImage(image, 0, 0);
        // The editor's fixed status bar can overlap the bottom of a scrolled canvas.
        return context.getImageData(0, 0, image.width, Math.floor(image.height * .88)).data;
      };
      const [first, second] = await Promise.all([pixels(a), pixels(b)]);
      let changed = 0;
      for (let i = 0; i < first.length; i += 4) {
        if (Math.max(...[0, 1, 2].map(channel => Math.abs(first[i + channel] - second[i + channel]))) > 12) changed++;
      }
      return changed / (first.length / 4);
    }, [preview.toString("base64"), applied.toString("base64")]);
    assert.ok(difference < .002, `applying keeps the textured open view (pixel difference ${difference})`);
    console.log("Editor real: cocina en L, muestra y guardado por modulo OK");
    const measureForm = page.getByRole("form", { name: "Medidas del módulo seleccionado" });
    await measureForm.locator('[name="width"]').fill("800");
    await measureForm.locator('[name="height"]').fill("700");
    await measureForm.locator('[name="depth"]').fill("540");
    await measureForm.getByRole("button", { name: "Aplicar medidas" }).click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("imperio-v2-ficha-trabajo")).kitchenLayout.modules
      .some(module => module.id === "qa-base" && module.width === 800 && module.height === 700 && module.depth === 540));
    await page.getByLabel("Mueble para agregar").selectOption("lift-upper");
    await page.locator('[name="newWidth"]').fill("750");
    await page.locator('[name="newHeight"]').fill("400");
    await page.getByRole("button", { name: "Agregar mueble", exact: true }).click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("imperio-v2-ficha-trabajo")).kitchenLayout.modules
      .some(module => module.type === "sobreArmario" && module.width === 750 && module.height === 400));
    console.log("Editor real: medidas aplicadas y mueble nuevo con medidas propias");
    await page.locator("summary").filter({ hasText: "Distribución" }).click();
    await page.getByRole("button", { name: "Regenerar las dos paredes" }).click();
    const joined = await page.evaluate(() => JSON.parse(localStorage.getItem("imperio-v2-ficha-trabajo")).kitchenLayout.modules);
    for (const [tier, type, depth, width] of [["base", "bajoMesada", 560, 1145], ["upper", "alacena", 330, 685]]) {
      const corner = joined.find(module => module.modelId === "blind-" + tier + "-right");
      assert.equal(corner?.width, width);
      assert.equal(corner.wallId, "lateral");
      assert.ok(joined.filter(module => module.wallId === "principal" && module.type === type).every(module => module.x + module.width <= 3000 - depth));
      assert.ok(joined.filter(module => module.wallId === "lateral" && module.type === type && module !== corner).every(module => module.x >= width));
    }
    console.log("Editor real: bajo y alacena esquineros colocados sin invadir la otra pared");
    const selectedModule = joined.find(module => module.wallId === "principal");
    await page.locator("summary").filter({ hasText: "Módulo seleccionado" }).click();
    await page.getByRole("button", { name: "Eliminar modulo" }).click();
    await page.waitForFunction(id => !JSON.parse(localStorage.getItem("imperio-v2-ficha-trabajo")).kitchenLayout.modules.some(m => m.id === id), selectedModule.id);
    await page.getByLabel("Mueble para agregar").selectOption("base-doors");
    await page.locator('[name="newWidth"]').fill("500");
    await page.getByRole("button", { name: "Agregar mueble", exact: true }).click();
    await page.waitForFunction(() => {
      const layout = JSON.parse(localStorage.getItem("imperio-v2-ficha-trabajo")).kitchenLayout;
      return layout.modules.some(m => m.modelId === "base-doors" && m.width === 500 && m.x === 1250 && m.y === 840 && m.id === layout.selectedModuleId);
    });
    console.log("Editor real: recomendado eliminado y bajo agregado y seleccionado en el centro");
    if (mobileEditor) {
      const module = page.locator(".kitchen-module-block.selected");
      await module.scrollIntoViewIfNeeded();
      const box = await module.boundingBox();
      const x = Math.round(box.x + box.width / 2), y = Math.round(box.y + box.height / 2);
      const session = await page.context().newCDPSession(page);
      for (const [type, points] of [["touchStart", [{ x, y }]], ["touchMove", [{ x: x + 30, y: y + 28 }]], ["touchEnd", []]]) {
        await session.send("Input.dispatchTouchEvent", { type, touchPoints: points });
      }
      await page.waitForFunction(() => {
        const layout = JSON.parse(localStorage.getItem("imperio-v2-ficha-trabajo")).kitchenLayout;
        const selected = layout.modules.find(m => m.id === layout.selectedModuleId);
        return selected?.modelId === "base-doors" && selected.x !== 1250;
      });
      await page.locator(".kitchen-wall-overview").getByRole("button", { name: "Pared lateral" }).click();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem("imperio-v2-ficha-trabajo")).kitchenLayout.wallView === "lateral");
      assert.ok(await measureForm.isVisible());
      if (process.env.QA_MOBILE_SCREENSHOT) {
        await measureForm.scrollIntoViewIfNeeded();
        await page.screenshot({ path: process.env.QA_MOBILE_SCREENSHOT });
      }
      console.log("Editor táctil: arrastre, cambio de pared y medidas visibles");
    }
    if (process.env.QA_WARDROBE_ZIP) {
      const wardrobe = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
      await wardrobe.route("**/src/state/cloud.js*", route => route.fulfill({
        contentType: "text/javascript", body: "export const cloud = null; export const cloudUser = () => null;"
      }));
      await wardrobe.addInitScript(() => {
        const form = { projectNumber: "0099", projectName: "Vestidor QA", selectedFurnitureType: "placard",
          furniture: { type: "Placard", width: 1800, height: 2200, depth: 600 },
          placard: { width: 1800, height: 2200, depth: 600, doors: "sin", cells: [
            { id: "left", width: 900, shelves: [{ id: "s-1", y: 400 }, { id: "s-2", y: 1750 }], percheros: [{ id: "p-1", y: 490 }] },
            { id: "right", width: 845, shelves: [{ id: "s-3", y: 700 }, { id: "s-4", y: 1100 }], drawers: [{ id: "d-1", y: 1400, height: 180 }] }
          ] } };
        localStorage.setItem("imperio-v2-ficha-trabajo", JSON.stringify(form));
        localStorage.setItem("imperio-v2-library-furniture", JSON.stringify([{ id: "qa-second", name: "Segundo placard QA", form }]));
        for (const view of ["home", "placardEditor"]) localStorage.setItem("imperio-v2-section-guide:desarrollo@imperiomuebles.local:" + view, "seen");
      });
      await wardrobe.goto(url);
      await wardrobe.getByRole("button", { name: "Proyecto", exact: true }).click();
      await wardrobe.getByRole("button", { name: "Abrir editor activo" }).click();
      await wardrobe.getByRole("button", { name: "Vestidor en 3D", exact: true }).click();
      const room = wardrobe.locator("#wardrobe-room-3d");
      const initial = await room.locator("canvas").screenshot();
      await room.getByRole("button", { name: "Segundo placard QA" }).click();
      await wardrobe.waitForFunction(() => JSON.parse(localStorage.getItem("imperio-v2-ficha-trabajo")).wardrobePlacements?.some(item => item.id === "qa-second" && item.wall === "lateral"));
      await room.getByRole("button", { name: "Perspectiva", exact: true }).click();
      assert.notDeepEqual(await room.locator("canvas").screenshot(), initial);
      const downloaded = wardrobe.waitForEvent("download", { timeout: 45000 });
      await wardrobe.getByRole("button", { name: "Archivo", exact: true }).click();
      await wardrobe.getByRole("button", { name: "Descargar proyecto", exact: true }).click();
      await (await downloaded).saveAs(process.env.QA_WARDROBE_ZIP);
      console.log("Editor real: vestidor con segundo placard y ZIP exportado");
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
