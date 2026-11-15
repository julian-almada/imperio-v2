import { BOARD } from "../domain.js";
import { cabinetSurveyPieces, overlapsSurveyRect } from "./siteSurvey.js";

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

export function proposeBaseCabinets(environment, zones = []) {
  const width = Math.floor(Number(environment.totalWidth));
  const wallHeight = Number(environment.totalHeight);
  const availableDepth = Math.floor(Number(environment.availableDepth));
  if (!Number.isFinite(wallHeight) || !Number.isFinite(availableDepth) ||
      !(width >= 300 && width <= 15000 && wallHeight >= 900 && availableDepth >= 350)) return [];
  const height = 720;
  const depth = Math.min(560, availableDepth);
  const y = wallHeight - 900;
  const blocked = (piece) => zones.some(zone => overlapsSurveyRect(piece, zone));
  return [
    { name: "Blanco luminoso", color: "Blanco - Aglomerado 18mm", swatch: "#f1eee8", drawers: false },
    { name: "Madera calida", color: "Roble Dakar - Aglomerado 18mm", swatch: "#aa7852", drawers: true }
  ].flatMap(variant => {
    const choice = new Map([[width, null]]);
    for (let x = width - 1; x >= 0; x--) {
      const candidates = new Set([600, 800, 450, 900, 300, width - x]);
      for (let span = 350; span <= 1200; span += 50) candidates.add(span);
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
      modules.push({ ...module, frontColor: variant.color, exteriorColor: variant.color });
      x += module.width;
    }
    return [{ ...variant, modules }];
  });
}
