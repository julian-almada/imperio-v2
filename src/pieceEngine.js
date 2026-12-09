import { BOARD } from "../domain.js";
import { resolvePieceColor } from "./colorEngine.js";

function addPiece(list, base) {
  list.push({
    id: crypto.randomUUID(),
    quantity: 1,
    thickness: base.role === "back" ? 3 : BOARD.thickness,
    ...base
  });
}

function applyManualColor(module, piece) {
  const color = module.pieceColors?.[piece.role] || module.pieceColors?.all;
  if (!color) return piece;
  return {
    ...piece,
    color,
    colorReason: module.pieceColors?.[piece.role] ? "color elegido para esta pieza" : "color elegido para todo el mueble"
  };
}

export function calculateFurniturePieces(project) {
  const pieces = [];

  project.rooms.forEach(room => {
    room.groups.forEach(group => {
      group.modules.forEach((module, moduleIndex) => {
        const internalWidth = Math.max(1, module.width - BOARD.thickness * 2);
        const internalHeight = Math.max(1, module.height - BOARD.thickness * 2);
        const shelfDepth = Math.max(1, module.depth - 20);

        addPiece(pieces, {
          projectRoom: room.name,
          groupName: group.name,
          furnitureName: module.name,
          item: "Lateral izquierdo",
          role: "left-side",
          length: module.height,
          width: module.depth
        });
        addPiece(pieces, {
          projectRoom: room.name,
          groupName: group.name,
          furnitureName: module.name,
          item: "Lateral derecho",
          role: "right-side",
          length: module.height,
          width: module.depth
        });
        addPiece(pieces, {
          projectRoom: room.name,
          groupName: group.name,
          furnitureName: module.name,
          item: "Piso/techo",
          role: "floor-top",
          length: internalWidth,
          width: module.depth,
          quantity: 2
        });
        addPiece(pieces, {
          projectRoom: room.name,
          groupName: group.name,
          furnitureName: module.name,
          item: "Fondo",
          role: "back",
          length: Math.max(1, module.width - 2),
          width: Math.max(1, module.height - 2)
        });

        for (let shelf = 0; shelf < module.shelves; shelf++) {
          addPiece(pieces, {
            projectRoom: room.name,
            groupName: group.name,
            furnitureName: module.name,
            item: "Estante",
            role: "shelf",
            length: internalWidth,
            width: shelfDepth
          });
        }

        const doorWidth = module.doors > 1 ? Math.floor((module.width - 6) / module.doors) : module.width - 6;
        for (let door = 0; door < module.doors; door++) {
          addPiece(pieces, {
            projectRoom: room.name,
            groupName: group.name,
            furnitureName: module.name,
            item: "Puerta",
            role: "front",
            length: Math.max(1, doorWidth),
            width: Math.max(1, module.height - 6)
          });
        }

        (module.manualPieces || []).forEach(piece => {
          addPiece(pieces, {
            projectRoom: room.name,
            groupName: group.name,
            furnitureName: module.name,
            item: piece.item || "Pieza manual",
            role: piece.role || "interior",
            length: Number(piece.length) || 1,
            width: Number(piece.width) || 1,
            quantity: Number(piece.quantity) || 1,
            color: piece.color || undefined,
            colorReason: piece.color ? "color manual" : undefined
          });
        });

        pieces
          .filter(piece => piece.furnitureName === module.name)
          .forEach(piece => {
            Object.assign(piece, applyManualColor(module, piece));
            if (piece.color) return;
            const resolved = resolvePieceColor(project, group, moduleIndex, piece);
            piece.color = resolved.color;
            piece.colorReason = resolved.reason;
          });
      });
    });
  });

  return groupEqualPieces(pieces);
}

export function groupEqualPieces(pieces) {
  const map = new Map();

  pieces.forEach(piece => {
    const key = [piece.item, piece.length, piece.width, piece.thickness, piece.color].join("|");
    const current = map.get(key);
    if (current) {
      current.quantity += piece.quantity || 1;
      current.sources.push(piece.furnitureName);
    } else {
      map.set(key, { ...piece, quantity: piece.quantity || 1, sources: [piece.furnitureName] });
    }
  });

  return [...map.values()];
}
