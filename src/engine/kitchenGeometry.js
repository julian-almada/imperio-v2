import { kitchenSupportHeight } from "./baseCabinet.js";

const MAGNET = 24;
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
const near = (a, b, c, d) => a <= d + MAGNET && b >= c - MAGNET;

function snap(value, candidates, min, max) {
  const best = candidates.filter(target => target >= min && target <= max && Math.abs(target - value) <= MAGNET)
    .sort((a, b) => Math.abs(a - value) - Math.abs(b - value))[0];
  return clamp(best ?? value, min, max);
}

export function snapKitchenModulePosition(position, module, siblings, wall) {
  const { width, height } = module;
  const maxX = Math.max(0, wall.width - width);
  const maxY = Math.max(0, wall.height - height - kitchenSupportHeight(module.type));
  const xs = [0, maxX];
  const ys = [0, maxY];
  for (const neighbor of siblings) {
    if (near(position.y, position.y + height, neighbor.y, neighbor.y + neighbor.height))
      xs.push(neighbor.x, neighbor.x + neighbor.width, neighbor.x - width, neighbor.x + neighbor.width - width);
    if (near(position.x, position.x + width, neighbor.x, neighbor.x + neighbor.width))
      ys.push(neighbor.y, neighbor.y + neighbor.height, neighbor.y - height, neighbor.y + neighbor.height - height);
  }
  return { x: snap(position.x, xs, 0, maxX), y: snap(position.y, ys, 0, maxY) };
}

export function resizeKitchenModule(module, edge, delta, siblings, wall) {
  const horizontal = edge === "left" || edge === "right";
  const start = horizontal ? module.x : module.y;
  const size = horizontal ? module.width : module.height;
  const limit = horizontal ? wall.width : wall.height - kitchenSupportHeight(module.type);
  const leading = edge === "left" || edge === "top";
  const fixed = leading ? start + size : start;
  const moving = leading ? start : start + size;
  const minimum = Math.min(150, size);
  const targets = [0, limit];
  for (const neighbor of siblings) {
    if (horizontal && near(module.y, module.y + module.height, neighbor.y, neighbor.y + neighbor.height))
      targets.push(neighbor.x, neighbor.x + neighbor.width);
    if (!horizontal && near(module.x, module.x + module.width, neighbor.x, neighbor.x + neighbor.width))
      targets.push(neighbor.y, neighbor.y + neighbor.height);
  }
  const next = snap(Math.round(moving + delta), targets, leading ? 0 : fixed + minimum, leading ? fixed - minimum : limit);
  const offset = leading ? next : fixed;
  const length = Math.abs(next - fixed);
  return horizontal ? { x: offset, width: length } : { y: offset, height: length };
}
