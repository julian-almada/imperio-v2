export function calculateHardware(project) {
  const hardware = [];

  project.rooms.forEach(room => {
    room.groups.forEach(group => {
      group.modules.forEach(module => {
        hardware.push({
          item: "Bisagras",
          detail: module.type === "alacena" ? "2 por puerta" : "4 por puerta",
          quantity: module.doors * (module.type === "alacena" ? 2 : 4)
        });
        hardware.push({
          item: "Colgadores de alacena",
          detail: module.type === "alacena" ? module.name : "no aplica",
          quantity: module.type === "alacena" ? 2 : 0
        });
      });
    });
  });

  return groupHardware(hardware.filter(item => item.quantity > 0));
}

function groupHardware(items) {
  const map = new Map();
  items.forEach(item => {
    const key = item.item;
    const current = map.get(key);
    if (current) current.quantity += item.quantity;
    else map.set(key, { ...item });
  });
  return [...map.values()];
}
