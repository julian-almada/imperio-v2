import { BOARD } from "../domain.js";

export function hasDrawerBaseShelf(drawer, usefulHeight) {
  const bottom = Number(drawer.y || 0) + Number(drawer.height || 0);
  return bottom < Number(usefulHeight) - BOARD.thickness - 2;
}
