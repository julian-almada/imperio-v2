export const BOARD = {
  thickness: 18.5,
  sheetLength: 2700,
  sheetWidth: 1800
};

export const DEFAULT_COLORS = {
  base: "Blanco - Aglomerado 18mm",
  interior: "Blanco - Aglomerado 18mm",
  exterior: "Roble - Aglomerado 18mm",
  front: "Roble - Aglomerado 18mm",
  back: "Fondo blanco 3mm"
};

export const DEFAULT_COLOR_OPTIONS = [
  "Blanco - Aglomerado 18mm",
  "Roble - Aglomerado 18mm",
  "Negro - MDF 18mm",
  "Gris humo - Aglomerado 18mm",
  "Nogal - Aglomerado 18mm"
];

export const FURNITURE_PRESETS = {
  placard: { label: "Placard", width: 1800, height: 2200, depth: 600, shelves: 3, doors: 2 },
  bajo: { label: "Bajo mesada", width: 800, height: 720, depth: 560, shelves: 1, doors: 2 },
  alacena: { label: "Alacena", width: 600, height: 600, depth: 330, shelves: 1, doors: 1 },
  alacenaAlta: { label: "Alacena alta", width: 600, height: 900, depth: 330, shelves: 2, doors: 1 },
  alacenaProfunda: { label: "Alacena profunda", width: 600, height: 600, depth: 500, shelves: 1, doors: 1 },
  portaMicroondas: { label: "Porta microondas", width: 600, height: 400, depth: 500, shelves: 0, doors: 0 },
  portaHorno: { label: "Porta horno", width: 600, height: 720, depth: 560, shelves: 0, doors: 0 },
  despensero: { label: "Despensero", width: 600, height: 1900, depth: 560, shelves: 4, doors: 1 },
  escobero: { label: "Escobero", width: 400, height: 1900, depth: 560, shelves: 1, doors: 1 },
  repisa: { label: "Repisa", width: 800, height: 600, depth: 300, shelves: 3, doors: 0 },
  libre: { label: "Mueble libre", width: 1000, height: 800, depth: 450, shelves: 0, doors: 0 }
};

export function createProject() {
  return {
    id: crypto.randomUUID(),
    number: "0001",
    name: "Cocina demostracion",
    client: "",
    projectData: createEmptyProjectData(),
    rooms: [
      {
        id: crypto.randomUUID(),
        name: "Cocina",
        groups: [
          createLinearGroup({
            name: "Alacenas superiores",
            furnitureType: "alacena",
            quantity: 4,
            width: 600,
            height: 600,
            depth: 330,
            leftAgainstWall: false,
            rightAgainstWall: false
          }),
          createLinearGroup({
            name: "Despensero",
            furnitureType: "despensero",
            quantity: 1,
            width: 600,
            height: 1900,
            depth: 560,
            separated: true,
            leftAgainstWall: false,
            rightAgainstWall: false
          })
        ]
      }
    ],
    colorPlan: {
      mode: "front-color-interior-white",
      base: DEFAULT_COLORS.base,
      interior: DEFAULT_COLORS.interior,
      exterior: DEFAULT_COLORS.exterior,
      front: DEFAULT_COLORS.front,
      back: DEFAULT_COLORS.back
    },
    availableColors: DEFAULT_COLOR_OPTIONS,
    inventory: [
      { id: crypto.randomUUID(), item: "Blanco - Aglomerado 18mm", unit: "placa", stock: 3, min: 2 },
      { id: crypto.randomUUID(), item: "Roble - Aglomerado 18mm", unit: "placa", stock: 1, min: 2 },
      { id: crypto.randomUUID(), item: "Bisagra codo 9", unit: "unidad", stock: 20, min: 30 }
    ]
  };
}

export function createEmptyProjectData() {
  return {
    phone: "",
    address: "",
    environmentType: "Cocina",
    totalHeight: "",
    totalWidth: "",
    availableDepth: "",
    floorLevel: "",
    installations: {
      tomaCorriente: false,
      llaveLuz: false,
      gas: false,
      agua: false,
      desague: false
    },
    obstacles: {
      columna: false,
      viga: false,
      cano: false,
      moldura: false,
      zocalo: false
    },
    furnitureNotes: {
      type: "",
      height: "",
      width: "",
      depth: "",
      color: "",
      doors: "",
      handles: "",
      interior: ""
    },
    observations: "",
    photos: []
  };
}

export function createLinearGroup({
  name,
  furnitureType,
  quantity,
  width,
  height,
  depth,
  separated = false,
  leftAgainstWall = false,
  rightAgainstWall = false
}) {
  return {
    id: crypto.randomUUID(),
    name,
    type: "linear",
    furnitureType,
    separated,
    leftAgainstWall,
    rightAgainstWall,
    modules: Array.from({ length: quantity }, (_, index) => createFurniture({
      name: `${name} ${index + 1}`,
      type: furnitureType,
      width,
      height,
      depth,
      index
    }))
  };
}

export function createFurniture({ name, type, width, height, depth, index = 0 }) {
  const preset = FURNITURE_PRESETS[type] ?? FURNITURE_PRESETS.libre;

  return {
    id: crypto.randomUUID(),
    name,
    type,
    width,
    height,
    depth,
    index,
    placement: {
      zone: type === "alacena" || type === "alacenaAlta" || type === "alacenaProfunda" || type === "portaMicroondas" ? "upper" : "base",
      order: index,
      x: index * width,
      y: 0
    },
    shelves: preset.shelves,
    doors: preset.doors ?? (width >= 700 ? 2 : 1),
    drawers: [],
    manualPieces: [],
    pieceColors: {},
    overrides: {}
  };
}
