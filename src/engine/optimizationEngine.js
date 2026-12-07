import { BOARD } from "../domain.js";
import { cutDimension } from "./cutDimensions.js";

const SHEET_LENGTH = BOARD.sheetLength;
const SHEET_WIDTH = BOARD.sheetWidth;

// Optimiza piezas por color/material. Respeta la orientacion elegida para veta.
export function calculateBoardOptimization(materials, settings = {}) {
  return {
    pieces: optimizeGroup(materials.pieces || [], "Placas 18mm", settings),
    backs: optimizeGroup(materials.backs || [], "Fondos 3mm", settings)
  };
}

function optimizeGroup(items, label, settings) {
  const boardItems = expandBoardItems(items);
  const byColor = groupByColor(boardItems);
  const groups = [...byColor.entries()].map(([color, pieces]) => ({
    color,
    label,
    orientation: orientationForColor(pieces[0].color, settings),
    ...packPieces(pieces, orientationForColor(pieces[0].color, settings))
  }));

  return {
    label,
    groups,
    totalBoards: groups.reduce((sum, group) => sum + group.boards.length, 0),
    totalPieces: groups.reduce((sum, group) => sum + group.placedCount, 0),
    totalCuts: groups.reduce((sum, group) => sum + group.cuts, 0),
    oversized: groups.flatMap(group => group.oversized.map(piece => ({ ...piece, color: group.color })))
  };
}

function expandBoardItems(items) {
  return items
    .filter(item => isBoardPiece(item))
    .flatMap(item => Array.from({ length: Math.max(0, Math.ceil(Number(item.quantity || 0))) }).map((_, index) => ({
      id: `${item.key}-${index}`,
      item: item.item,
      length: cutDimension(item.length),
      width: cutDimension(item.width),
      color: item.color || "Blanco - Aglomerado 18mm",
      thickness: item.thickness
    })))
    .sort((a, b) => (b.length * b.width) - (a.length * a.width));
}

function isBoardPiece(item) {
  const name = String(item.item || "").toLowerCase();
  const length = Number(item.length);
  const width = Number(item.width);
  if (!Number.isFinite(length) || !Number.isFinite(width)) return false;
  if (name.includes("caño") || name.includes("cano") || name.includes("filo")) return false;
  return cutDimension(length) > 0 && cutDimension(width) > 0;
}

function groupByColor(items) {
  const map = new Map();
  items.forEach(item => {
    const material = item.color || "Sin color";
    const color = item.thickness && Number(item.thickness) !== 18 ? `${material} · ${item.thickness} mm` : material;
    if (!map.has(color)) map.set(color, []);
    map.get(color).push(item);
  });
  return map;
}

function packPieces(pieces, orientation) {
  const boards = [];
  const oversized = [];

  pieces.forEach(piece => {
    const oriented = orientation === "free"
      ? [piece, { ...piece, length: piece.width, width: piece.length, rotated: true }]
        .filter(fitsSheet)
        .sort((a, b) => b.length - a.length)
        .map(option => ({ ...option, rotated: Boolean(option.rotated) }))
      : [orientPiece(piece, orientation)].filter(Boolean);

    if (!oriented.length) {
      oversized.push(piece);
      return;
    }

    let placed = false;
    for (const board of boards) {
      placed = placeInBoard(board, oriented);
      if (placed) break;
    }

    if (!placed) {
      const board = createBoard(boards.length + 1);
      placeInBoard(board, oriented);
      boards.push(board);
    }
  });

  boards.forEach(board => {
    board.usedArea = board.placements.reduce((sum, item) => sum + item.length * item.width, 0);
    board.wasteArea = SHEET_LENGTH * SHEET_WIDTH - board.usedArea;
    board.efficiency = board.usedArea / (SHEET_LENGTH * SHEET_WIDTH);
  });

  const placedCount = boards.reduce((sum, board) => sum + board.placements.length, 0);

  return {
    boards,
    oversized,
    placedCount,
    cuts: placedCount * 2
  };
}

function orientPiece(piece, orientation) {
  const normal = { ...piece, rotated: false };
  const rotated = { ...piece, length: piece.width, width: piece.length, rotated: true };

  if (orientation === "grain-horizontal") {
    const chosen = piece.length >= piece.width ? normal : rotated;
    return fitsSheet(chosen) ? chosen : null;
  }

  if (orientation === "grain-vertical") {
    const chosen = piece.length >= piece.width ? rotated : normal;
    return fitsSheet(chosen) ? chosen : null;
  }

  return fitsSheet(normal) ? normal : null;
}

function fitsSheet(piece) {
  return piece.length <= SHEET_LENGTH && piece.width <= SHEET_WIDTH;
}

function orientationForColor(color, settings) {
  if (settings[color]) return settings[color];
  const normalized = String(color || "").toLowerCase();
  if (normalized.includes("blanco") || normalized.includes("fondo")) return "free";
  return "preserve";
}

function createBoard(number) {
  return {
    number,
    length: SHEET_LENGTH,
    width: SHEET_WIDTH,
    shelves: [{ y: 0, height: 0, usedLength: 0, placements: [] }],
    placements: []
  };
}

function placeInBoard(board, options) {
  for (const shelf of board.shelves) {
    const usedHeightWithoutShelf = board.shelves.reduce((sum, item) => sum + (item === shelf ? 0 : item.height), 0);
    const piece = options.find(option =>
      usedHeightWithoutShelf + Math.max(shelf.height, option.width) <= SHEET_WIDTH
      && shelf.usedLength + option.length <= SHEET_LENGTH
    );
    if (piece) {
      const placement = {
        ...piece,
        x: shelf.usedLength,
        y: shelf.y,
        board: board.number
      };
      shelf.height = Math.max(shelf.height, piece.width);
      shelf.usedLength += piece.length;
      shelf.placements.push(placement);
      board.placements.push(placement);
      recalculateShelfY(board);
      return true;
    }
  }

  const usedHeight = board.shelves.reduce((sum, shelf) => sum + shelf.height, 0);
  const piece = options.find(option => usedHeight + option.width <= SHEET_WIDTH);
  if (!piece) return false;

  const shelf = { y: usedHeight, height: piece.width, usedLength: piece.length, placements: [] };
  const placement = {
    ...piece,
    x: 0,
    y: shelf.y,
    board: board.number
  };
  shelf.placements.push(placement);
  board.shelves.push(shelf);
  board.placements.push(placement);
  return true;
}

function recalculateShelfY(board) {
  let y = 0;
  board.shelves.forEach(shelf => {
    shelf.y = y;
    shelf.placements.forEach(piece => {
      piece.y = y;
    });
    y += shelf.height;
  });
}
