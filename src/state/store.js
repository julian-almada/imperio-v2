import { createProject, createLinearGroup, FURNITURE_PRESETS } from "../domain.js";

const STORAGE_KEY = "imperio-v2-project";

export function loadProject() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? JSON.parse(saved) : createProject();
  } catch {
    return createProject();
  }
}

export function saveProject(project) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
}

export function updateGroup(project, groupId, patch) {
  return {
    ...project,
    rooms: project.rooms.map(room => ({
      ...room,
      groups: room.groups.map(group => {
        if (group.id !== groupId) return group;
        return { ...group, ...patch };
      })
    }))
  };
}

export function updateModule(project, moduleId, patch) {
  return {
    ...project,
    rooms: project.rooms.map(room => ({
      ...room,
      groups: room.groups.map(group => ({
        ...group,
        modules: group.modules.map(module => module.id === moduleId ? { ...module, ...patch } : module)
      }))
    }))
  };
}

export function addLinearGroup(project, { furnitureType, quantity = 1, name }) {
  const preset = FURNITURE_PRESETS[furnitureType] ?? FURNITURE_PRESETS.libre;
  const group = createLinearGroup({
    name: name || `Nuevo ${preset.label.toLowerCase()}`,
    furnitureType,
    quantity,
    width: preset.width,
    height: preset.height,
    depth: preset.depth
  });

  return {
    ...project,
    rooms: project.rooms.map((room, index) => index === 0 ? { ...room, groups: [...room.groups, group] } : room)
  };
}

export function addKitchenWallCabinets(project, quantity) {
  return addLinearGroup(project, { furnitureType: "alacena", quantity, name: "Nuevo tramo de alacenas" });
}

export function removeGroup(project, groupId) {
  return {
    ...project,
    rooms: project.rooms.map(room => ({
      ...room,
      groups: room.groups.filter(group => group.id !== groupId)
    }))
  };
}
