import { BOARD } from "../domain.js";
import { cabinetSurveyPieces, overlapsSurveyRect } from "./siteSurvey.js";

export function lateralCornerClearance(modules, side, principalWidth, lateralWidth) {
  const intoRoom = modules.filter(module => {
    if ((module.wallId || "principal") !== "principal") return false;
    const x = Number(module.x), width = Number(module.width);
    return side === "izquierda" ? x < 600 : x + width > principalWidth - 600;
  });
  const reserve = intoRoom.length ? Math.ceil(Math.max(...intoRoom.map(module => Number(module.depth) || 0)) + 20) : 0;
  return { start: side === "izquierda" ? 0 : reserve, width: Math.max(0, lateralWidth - reserve), reserve };
}

export function photoFinishPreference(pixels) {
  let light = 0;
  let count = 0;
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue;
    light += .2126 * pixels[i] + .7152 * pixels[i + 1] + .0722 * pixels[i + 2];
    count++;
  }
  return count ? (light / count < 145 ? "Blanco luminoso" : "Madera calida") : null;
}

export async function suggestPhotoFinish(blob) {
  if (!blob) return null;
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 48;
    const context = canvas.getContext("2d");
    context.drawImage(bitmap, 0, 0, 48, 48);
    return photoFinishPreference(context.getImageData(0, 0, 48, 48).data);
  } finally {
    bitmap.close();
  }
}

export function proposeBaseCabinets(environment, zones = [], { includeUpper = false, includeTall = false, cornerSide = null, preferWide = false } = {}) {
  const width = Math.floor(Number(environment.totalWidth));
  const wallHeight = Number(environment.totalHeight);
  const availableDepth = Math.floor(Number(environment.availableDepth));
  if (!Number.isFinite(wallHeight) || !Number.isFinite(availableDepth) ||
      !(width >= 300 && width <= 15000 && wallHeight >= 900 && availableDepth >= 350)) return [];
  const height = 720;
  const depth = Math.min(560, availableDepth);
  const y = wallHeight - 900;
  const blocked = (piece) => zones.some(zone => overlapsSurveyRect(piece, zone));
  const variants = [
    { name: "Blanco luminoso", color: "Blanco - Aglomerado 18mm", swatch: "#f1eee8", drawers: false },
    { name: "Madera calida", color: "Roble Dakar - Aglomerado 18mm", swatch: "#aa7852", drawers: true }
  ].flatMap(variant => {
    const choice = new Map([[width, null]]);
    for (let x = width - 1; x >= 0; x--) {
      const remaining = width - x;
      const candidates = new Set(preferWide ? [Math.min(remaining, 1200), 1200, 1100, 1000, 900, 800, 600, 450, 300] :
        [600, 800, 450, 900, 300, remaining]);
      for (let span = 350; span <= 1200; span += 50) candidates.add(span);
      if (preferWide && remaining > 1200) {
        candidates.delete(remaining);
      }
      for (const span of candidates) {
        if (span < 300 || span > 1200 || !choice.has(x + span)) continue;
        const module = { x, y, width: span, height, depth, shelves: 0, contentMode: "doors",
          doorCount: span > 603 ? 2 : 1 };
        if (cabinetSurveyPieces(module, BOARD.thickness).some(blocked)) continue;
        choice.set(x, module);
        break;
      }
    }
    if (!choice.has(0)) return [];
    const modules = [];
    for (let x = 0; x < width;) {
      const module = choice.get(x);
      if (variant.drawers && module.width <= 900 && !blocked(module) && !modules.some(item => item.contentMode === "drawers")) {
        Object.assign(module, { contentMode: "drawers", doorCount: 0, drawerSmall: 3, drawerLarge: 0 });
      }
      modules.push({ ...module, type: "bajoMesada", frontColor: variant.color, exteriorColor: variant.color });
      x += module.width;
    }
    if (includeUpper && wallHeight >= 1900) {
      const upperHeight = Math.min(600, wallHeight - 1500);
      for (const base of [...modules]) {
        const upper = {
          type: "alacena", x: base.x, y: wallHeight - 1500 - upperHeight,
          width: base.width, height: upperHeight, depth: Math.min(330, availableDepth),
          shelves: 1, contentMode: "doors", doorCount: base.width > 603 ? 2 : 1,
          frontColor: variant.color, exteriorColor: variant.color
        };
        if (!blocked(upper)) modules.push(upper);
      }
    }
    return [{ ...variant, modules }];
  });
  if (!includeTall && !cornerSide) return variants;
  const alternatives = [];
  const finish = variants[0];
  if (!finish) return variants;
  const tallSpecs = [
    { type: "despensero", label: "Despensero", height: 1900, shelves: 4, contentMode: "doors", doorCount: 1 },
    { type: "portaHorno", label: "Porta horno", height: 1900, shelves: 0, contentMode: "doors", doorCount: 1 }
  ];
  if (includeTall) for (const spec of tallSpecs) {
    if (wallHeight < spec.height || availableDepth < 560) continue;
    const bases = finish.modules.filter(module => module.type === "bajoMesada" && module.width >= 600 && (module.width === 600 || module.width >= 900));
    const base = [...bases].sort((a, b) => Math.min(a.x, width - a.x - a.width) - Math.min(b.x, width - b.x - b.width))
      .find(module => !blocked({ ...module, width: 600, depth: 560, y: wallHeight - spec.height, height: spec.height })
        && (module.width === 600 || !cabinetSurveyPieces({ ...module, x: module.x + 600, width: module.width - 600 }, BOARD.thickness).some(blocked)));
    if (!base) continue;
    const { label, ...fields } = spec;
    const modules = finish.modules.filter(module => module !== base && !(module.type === "alacena" && module.x === base.x));
    if (base.width > 600) modules.push({ ...base, x: base.x + 600, width: base.width - 600, doorCount: 1 });
    alternatives.push({ ...finish, name: label, modules: [...modules, { ...base, ...fields, width: 600, depth: 560, y: wallHeight - spec.height }] });
  }
  if (cornerSide && availableDepth >= 900 && width >= 900) {
    const start = cornerSide === "izquierda" ? 0 : width - 900;
    const corner = { type: "esquinero", x: start, y, width: 900, height, depth: 900, shelves: 1, contentMode: "doors", doorCount: 1,
      frontColor: finish.color, exteriorColor: finish.color };
    if (!blocked(corner)) {
      const remaining = width - 900;
      const offset = cornerSide === "izquierda" ? 900 : 0;
      const run = remaining === 0 ? [] : proposeBaseCabinets({ ...environment, totalWidth: remaining },
        zones.map(zone => ({ ...zone, x: zone.x - offset })), { includeUpper })[0]?.modules;
      if (run) alternatives.push({ ...finish, name: "Con esquinero", modules: [corner, ...run.map(module => ({ ...module, x: module.x + offset }))] });
    }
  }
  return [...variants, ...alternatives];
}
