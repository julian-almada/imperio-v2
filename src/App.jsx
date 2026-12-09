import React, { useEffect, useReducer, useRef, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createPortal } from "react-dom";
import { calculateMaterialsFromForm } from "./engine/materialEngine.js";
import { calculateBoardOptimization } from "./engine/optimizationEngine.js";
import {
  calculateBudget,
  findProductForMaterial,
  loadStoredCatalog,
  loadStoredPriceMap,
  loadStoredPriceFavorites,
  materialPreferenceGroup,
  materialKey,
  parsePriceXlsx,
  saveStoredCatalog,
  saveStoredPriceMap,
  saveStoredPriceFavorites,
  searchCatalog
} from "./engine/priceEngine.js";
import { findMountingHoleConflicts, generatePiecePlans } from "./engine/planEngine.js";
import { checkCabinetMountingSpace, findCabinetOpeningConflicts, fittingGuideLength } from "./engine/mountingHardware.js";
import { cabinetSurveyPieces, cornerNotch, overlapsSurveyRect, suggestShelfPosition, suggestSurveyResize, suggestSurveyShift, suggestVerticalClearance, surveyRect, surveyPosition, resizeSurveyRect, wallSurveyPoints } from "./engine/siteSurvey.js";
import { exportSurveyPhotos, importSurveyPhotos, saveSurveyPhotos, loadSurveyPhoto, withPhotoAlignments } from "./engine/surveyPhotos.js";
import { buildAiImagePrompt, buildProjectReferenceSvg, createProjectPackageBlob, groupOrderPieces } from "./engine/exportEngine.js";
import { readProjectBackup } from "./engine/projectImport.js";
import { blindCornerFront, blindCornerRun, kitchenCornerOverlap, splitKitchenDoorModule, widestKitchenRun } from "./engine/kitchenDoors.js";
import { foldingLiftFront } from "./engine/foldingLift.js";
import { baseDrawerLayout, hiddenCutlerySlot } from "./engine/baseDrawers.js";
import { baseFrontHeight, HOB_SHELF_DROP } from "./engine/baseCabinet.js";
import { lateralCornerClearance, proposeBaseCabinets, suggestPhotoFinish } from "./engine/photoDesign.js";
import { cabinetSideExposed } from "./engine/cabinetFinishes.js";
import { BASE_LEG_HEIGHT, BREAKFAST_GLIDE_HEIGHT, baseLegPositions, breakfastGeometry, kitchenPlinths, kitchenSupportHeight, pantryDrawerLayout, pulloutAccessory, fridgeRailLevels, OVEN_LOWER_TOP, OVEN_UPPER_TOP, MICROWAVE_FLOOR_DEPTH } from "./engine/baseCabinet.js";
import { counterFixtureRect, islandCounterDepth, islandCounterEdges, islandCounterOffset, islandFloorBounds, islandSinkRuns, islandWorkspaceWidth, kitchenFloorRect, kitchenIslandPlacement, kitchenRenderScope, moveBreakfastToIslandSide, moveKitchenFloorRect, surveyFixtureParts } from "./engine/kitchenRoom.js";
import { ledPosition } from "./engine/cabinetLed.js";
import { HANDLE_FINISHES } from "./engine/doorHandle.js";
import { alignFreePanel, FREE_AXES, freePanel, freePanelBox } from "./engine/freeFurniture.js";
import { hasDrawerBaseShelf } from "./engine/placardDrawer.js";
import { createMelamineBackup, mergeMelamineLibrary, melamineSample, restoreMelamineBackup } from "./engine/melamineLibrary.js";
import { isIslandModule, islandAccess, islandBays, islandDoorSwing } from "./engine/island.js";
import { resizeKitchenModule, snapKitchenModulePosition } from "./engine/kitchenGeometry.js";
import CompanyView from "./CompanyView.jsx";
import { companyApi, companyForProjectSave } from "./state/company.js";
import CompanyChat from "./CompanyChat.jsx";

const BOARD_THICKNESS = 18.5;
const SECTION_GUIDES = {
  home: ["Inicia una ficha nueva para registrar un trabajo o abre un proyecto desde Biblioteca.", "El recorrido sigue por Editor, Produccion y Planos."],
  brief: ["Carga el cliente y agrega los ambientes con sus medidas y fotos.", "En Instalaciones y Obstaculos, agrega una ubicacion por elemento y elige la pared correspondiente."],
  newFurniture: ["Selecciona el tipo de mueble. Para varios modulos de cocina, elige Cocina completa.", "Confirma las medidas iniciales y abre el editor para hacer los ajustes."],
  placardEditor: ["Define las medidas y las celdas. Selecciona un espacio para agregar piezas o una pieza para modificarla.", "Consulta Relevamiento de pared para ver interferencias, o Conjunto de placares en 3D para ubicar muebles guardados."],
  genericEditor: ["En cocina, elige una pared y agrega un modelo estandar. Selecciona el modulo para cambiar sus medidas, frente o posicion.", "Abre Cocina completa en 3D para revisar el conjunto. Los muebles con editor simple se configuran desde sus medidas y terminaciones."],
  production: ["Carga la lista de precios y revisa los productos elegidos y las cantidades a comprar.", "Ajusta la veta y la mano de obra antes de guardar o descargar."],
  plans: ["Elige una pieza y revisa sus cotas y operaciones. Guarda el plano o usa Guardar todo para que los cambios salgan en el PDF.", "Las marcas de mocheta son cortes manuales; el pedido conserva el rectangulo completo."],
  libraryFurniture: ["Busca por nombre o numero para abrir un mueble guardado.", "En un proyecto de cocina, usa Agregar mueble guardado para incorporarlo al conjunto."],
  libraryPrices: ["Carga tu lista y busca por codigo o descripcion.", "Marca prioridades para sugerir productos dentro de su grupo."],
  libraryColors: ["Busca un material, carga su imagen y define si tiene veta.", "Produccion usa esa orientacion como valor inicial de optimizacion."]
};
const CONTROL_GUIDES = {
  brief: [["brief-client", "Cargá acá el nombre y los datos del cliente."], ["survey-fields", "Marcá la instalación y agregá su ubicación en la pared."]],
  genericEditor: [["kitchen-add", "Elegí un modelo y sus medidas para agregarlo a la pared activa."], ["kitchen-dimensions", "Seleccioná un módulo en el dibujo y abrí Editar para cambiar medidas, puertas, cajones y colores."], ["kitchen-led-tool", "Seleccioná un mueble y abrí Iluminación. Podés elegir qué lateral iluminar o activar el LED inferior si es una alacena."], ["island-tool", "Creá una isla o abrí su planta para arrastrarla y ajustar sus distancias."], ["room-view", "Abrí el visor para revisar frentes, acabados e iluminación."]],
  placardEditor: [["room-view", "Abrí el visor para revisar el placard y sus acabados."]],
  production: [["price-file", "Cargá acá el Excel de precios del proveedor."]],
  plans: [["save-plans", "Guardá todas las cotas y ajustes para que salgan en el PDF."]],
  libraryFurniture: [["furniture-search", "Buscá por nombre, cliente o número de proyecto."]]
};
const RoomScene = React.lazy(() => import("./RoomScene.jsx"));
const DEFAULT_COLOR = "Blanco - Aglomerado 18mm";
const SESSION_KEY = "imperio-v2-session";
const USERS_KEY = "imperio-v2-users";
const LEGACY_USERS_KEY = "imperioUsuariosLocales";
const LEGACY_SESSION_KEY = "imperioSesionLocal";
const LIBRARY_PROJECTS_KEY = "imperio-v2-library-projects";
const LIBRARY_FURNITURE_KEY = "imperio-v2-library-furniture";
const PROJECT_COUNTER_KEY = "imperio-v2-project-counter";
const MELAMINE_IMAGE_DB = "imperio-v2-melamine-images";
const MELAMINE_IMAGE_STORE = "images";
const MELAMINE_META_KEY = "imperio-v2-melamine-meta";
const MELAMINE_LIBRARY_KEY = "imperio-v2-melamine-library";
const PLAN_DIMENSION_MODE_PREFIX = "imperio-v2-plan-dimension-mode";
const PLAN_DIMENSION_MODES = ["chain", "origin", "iram", "compact", "table", "none"];
import { cloud, cloudUser } from "./state/cloud.js";
import { KEEP_SESSION_KEY, RECOVERY_KEY, REMEMBER_EMAIL_KEY } from "./state/authStorage.js";

const DEV_AUTH_BYPASS = import.meta.env.DEV && !cloud;
const DEV_SESSION = {
  email: "desarrollo@imperiomuebles.local",
  firstName: "Julian",
  lastName: "Almada",
  phone: "",
  development: true
};
const MASISA_SWATCH_BASE = "https://www.masisa.com/hs-fs/hubfs/Sitio%20web%202024/P%C3%A1gina%20Melaminas/Colores%20con%20sellos";
const MELAMINE_SWATCHES = [
  ["Acacia Arena", "Acacia-Arena"],
  ["Aluminio", "Aluminio"],
  ["Azul Acero", "Azul-Acero"],
  ["Blanco", "Blanco-SW"],
  ["Boreal", "Boreal"],
  ["Bosco", "Bosco"],
  ["Carvalo", "Carvalo"],
  ["Castaño Blanco", "Castano-Blanco"],
  ["Cava", "Cava"],
  ["Cedro", "Cedro"],
  ["Cerezo", "Cerezo"],
  ["Ciprés Dorado", "Cipres-Dorado"],
  ["Coigüe Chocolate", "Coigue-Chocolate"],
  ["Coigüe", "Coigue"],
  ["Colina", "Colina"],
  ["Concreto Metropolitan", "concreto"],
  ["Cumbre", "Cumbre"],
  ["Enigma", "Enigma"],
  ["Fresno Humo", "Fresno-Humo"],
  ["Grafito", "Grafito"],
  ["Gres", "Gres"],
  ["Gris Ceniza", "Gris-Ceniza"],
  ["Gris Grafito", "Gris-Grafito"],
  ["Laricina", "Laricina"],
  ["Lino Textil", "Lino"],
  ["Lino", "Lino"],
  ["Magma", "Magma"],
  ["Manglar", "Manglar"],
  ["Negro", "Negro"],
  ["Nogal Africano", "Nogal-africano"],
  ["Nogal Amazónico", "Nogal-amazonico"],
  ["Nogal Biloba", "Nogal-Biloba"],
  ["Olmo Alpino", "Olmo-Alpino"],
  ["Pacífico", "Pacifico"],
  ["Peral", "Peral-1"],
  ["Roble Antracita", "Roble-Antracita-"],
  ["Roble Moro", "Roble-Moro"],
  ["Roble Santana", "Roble-Santana"],
  ["Rojo", "Rojo"],
  ["Sahara", "Sahara"],
  ["Santorini", "Santorini"],
  ["Savia", "Savia"],
  ["Sierra", "Sierra"],
  ["Terracota Charyn", "Terracota-Charyn"],
  ["Uyuni", "Uyuni"],
  ["Valle", "Valle"],
  ["Verde Glaciar", "Verde-glaciar"],
  ["Visón", "Vison"]
].map(([name, slug]) => ({ name, slug, key: normalizeLooseText(name) }));

const TUTORIAL_STEPS = [
  ["01", "Crea la ficha", "Carga cliente, ambiente, medidas generales, instalaciones, obstaculos, fotos y observaciones."],
  ["02", "Describe el mueble", "Anota si sera placard, bajo mesada, alacena u otro mueble, con medidas, puertas, tiradores, color e interior."],
  ["03", "Modula jugando", "Despues de la ficha, el editor debe permitir elegir piezas en el plano, moverlas, cambiar medidas y asignar colores."],
  ["04", "Revisa produccion", "Al final se calculan piezas, herrajes, placas, fondos, filos, presupuesto y planillas de corte."]
];

const EMPTY_ENVIRONMENT = {
  id: "ambiente-1",
  name: "Ambiente 1",
  type: "",
  totalHeight: "",
  totalWidth: "",
  availableDepth: "",
  floorLevel: "",
  photos: []
};

const DEFAULT_FORM = {
  client: {
    firstName: "",
    lastName: "",
    phone: "",
    address: ""
  },
  environments: [EMPTY_ENVIRONMENT],
  installations: {
    tomaCorriente: { active: false, measurements: "" },
    llaveLuz: { active: false, measurements: "" },
    gas: { active: false, measurements: "" },
    agua: { active: false, measurements: "" },
    desague: { active: false, measurements: "" },
    extractor: { active: false, measurements: "" },
    rejilla: { active: false, measurements: "" },
    foco: { active: false, measurements: "" }
  },
  obstacles: {
    columna: { active: false, measurements: "" },
    viga: { active: false, measurements: "" },
    cano: { active: false, measurements: "" },
    moldura: { active: false, measurements: "" },
    zocalo: { active: false, measurements: "" },
    ventana: { active: false, measurements: "" },
    tragaluz: { active: false, measurements: "" },
    puerta: { active: false, measurements: "" },
    otro: { active: false, measurements: "" }
  },
  furniture: {
    type: "",
    height: "",
    width: "",
    depth: "",
    color: "",
    doors: "",
    handles: "",
    interior: "",
    details: ""
  },
  kitchenLayout: {
    mode: "lineal",
    wallView: "principal",
    plannerWidth: 3000,
    plannerHeight: 2400,
    plannerSideWidth: 2400,
    plannerSideHeight: 2400,
    sideWallPosition: "derecha",
    includeIsland: false,
    islandWidth: 1200,
    islandDepth: 560,
    islandHeight: 900,
    plannerBase: true,
    plannerUpper: true,
    plannerPantry: false,
    plannerEscobero: false,
    plannerCorner: false,
    plannerBaseCount: 0,
    plannerUpperCount: 0,
    plannerPantryCount: 0,
    plannerEscoberoCount: 0,
    plannerArmarioCount: 0,
    plannerMicrowaveCount: 0,
    plannerOvenCount: 0,
    selectedModuleId: "",
    modules: []
  },
  selectedFurnitureType: "",
  placard: {
    width: 1800,
    height: 2200,
    depth: 600,
    doors: "corredizas",
    doorCount: 2,
    batienteHardware: "manijon",
    banquina: true,
    ajuste: true,
    selectedPieceId: "",
    pieceColors: {},
    cells: [
      { id: "celda-1", width: 600, shelves: [{ id: "baulera-1", y: 400, role: "baulera" }], drawers: [], percheros: [], organizers: [], shoeShelves: [], pulloutShelves: [] },
      { id: "celda-2", width: 600, shelves: [{ id: "baulera-2", y: 400, role: "baulera" }], drawers: [], percheros: [{ id: "perchero-1", y: 460 }], organizers: [], shoeShelves: [], pulloutShelves: [] },
      { id: "celda-3", width: 600, shelves: [{ id: "baulera-3", y: 400, role: "baulera" }, { id: "estante-1", y: 1000 }, { id: "estante-2", y: 1600 }], drawers: [], percheros: [], organizers: [], shoeShelves: [], pulloutShelves: [] }
    ]
  },
  observations: ""
};

const INSTALLATION_LABELS = {
  tomaCorriente: "Toma corriente",
  llaveLuz: "Llave de luz",
  gas: "Llave / caño de gas",
  agua: "Conexión de agua / grifería",
  desague: "Desagüe",
  extractor: "Extractor / campana",
  rejilla: "Rejilla de ventilación",
  foco: "Foco / luminaria"
};

const OBSTACLE_LABELS = {
  ventana: "Ventana",
  tragaluz: "Tragaluz",
  puerta: "Puerta / abertura",
  otro: "Otro obstáculo",
  columna: "Columna",
  viga: "Viga",
  cano: "Caño",
  moldura: "Moldura",
  zocalo: "Zocalo"
};

const FURNITURE_TYPES = [
  { id: "sobreArmario", title: "Sobrearmario", description: "Modulo superior de 500 mm para armario.", parts: ["Puerta elevable", "Estante"] },
  { id: "sobreDespensero", title: "Sobredespensero", description: "Modulo superior de 350 mm para completar una columna.", parts: ["Puerta elevable", "Estante"] },
  {
    id: "placard",
    title: "Placard",
    description: "Para dormitorio, pasillo o vestidor. Celdas, puertas, cajones, percheros, baulera y organizadores.",
    parts: ["Celdas", "Puertas", "Cajones", "Percheros"]
  },
  {
    id: "cocina",
    title: "Cocina completa",
    description: "Para armar bajos, alacenas, despenseros, escoberos, islas y varias paredes dentro del mismo ambiente.",
    parts: ["Modulos", "Paredes", "Isla", "Colores"]
  },
  {
    id: "bajoMesada",
    title: "Bajo mesada",
    description: "Modulo bajo de cocina o lavadero. Puede llevar puertas, cajones, patas, zocalo y estantes.",
    parts: ["Puertas", "Cajones", "Estante", "Patas"]
  },
  {
    id: "alacena",
    title: "Alacena",
    description: "Modulo superior. Puede ser estandar, alta, baja o profunda, con puertas y colgadores.",
    parts: ["Superior", "Puertas", "Estantes", "Colgadores"]
  },
  {
    id: "despensero",
    title: "Despensero",
    description: "Modulo alto o bajo para guardado. Puede llevar puertas, estantes y cajones internos.",
    parts: ["Alto", "Estantes", "Puertas", "Cajones"]
  },
  {
    id: "escobero",
    title: "Escobero",
    description: "Modulo alto para elementos de limpieza, con estantes, division interna y puerta batiente.",
    parts: ["Alto", "Division", "Puerta", "Estantes"]
  },
  {
    id: "escritorio",
    title: "Escritorio",
    description: "Mesa de trabajo, modulo con cajonera o apoyo lateral. Lo armamos con reglas propias despues.",
    parts: ["Tapa", "Laterales", "Cajones", "Apoyos"]
  },
  {
    id: "repisa",
    title: "Repisa",
    description: "Mueble simple abierto, util para piezas rapidas con laterales y estantes.",
    parts: ["Abierto", "Laterales", "Estantes"]
  },
  {
    id: "libre",
    title: "Mueble libre",
    description: "Para armar desde cero cuando no entra en una regla fija. Ideal para muebles especiales.",
    parts: ["Libre", "Arrastrable", "Piezas"]
  }
];

const KITCHEN_EDITOR_TYPES = ["cocina"];
const KITCHEN_MODULE_TYPES = ["bajoMesada", "alacena", "despensero", "escobero", "armario", "esquinero", "portaMicroondas", "portaHorno", "sobreArmario", "sobreDespensero", "cubreHeladera", "campana", "desayunador"];
const isLiftUpper = type => ["sobreArmario", "sobreDespensero"].includes(type);
const COMPOSITION_FURNITURE_TYPES = [...KITCHEN_EDITOR_TYPES, ...KITCHEN_MODULE_TYPES];
const KITCHEN_MODULE_PRESETS = {
  isla: { title: "Isla", width: 600, height: 720, depth: 560, zone: "island", doors: 1, shelves: 1 },
  cubreHeladera: { title: "Cubre heladera", width: 737, height: 1898.5, depth: 650, zone: "tall", doors: 0, shelves: 0 },
  campana: { title: "Campana extractora", width: 600, height: 150, depth: 480, zone: "upper", doors: 0, shelves: 0 },
  desayunador: { title: "Desayunador", width: 900, height: 820, depth: 570, zone: "base", doors: 0, shelves: 0 },
  bajoMesada: { title: "Bajo mesada", width: 600, height: 720, depth: 570, zone: "base", doors: 1, shelves: 1 },
  alacena: { title: "Alacena", width: 600, height: 600, depth: 330, zone: "upper", doors: 1, shelves: 1 },
  sobreArmario: { title: "Sobrearmario", width: 600, height: 500, depth: 560, zone: "upper", doors: 1, shelves: 1 },
  sobreDespensero: { title: "Sobredespensero", width: 600, height: 350, depth: 560, zone: "upper", doors: 1, shelves: 1 },
  despensero: { title: "Despensero", width: 600, height: 1990, depth: 570, zone: "tall", doors: 1, shelves: 4 },
  escobero: { title: "Escobero", width: 400, height: 1900, depth: 560, zone: "tall", doors: 1, shelves: 1 },
  armario: { title: "Armario", width: 600, height: 1400, depth: 560, zone: "tall", doors: 1, shelves: 3 },
  esquinero: { title: "Mueble esquinero", width: 900, height: 720, depth: 900, zone: "base", doors: 1, shelves: 1 },
  portaMicroondas: { title: "Porta microondas", width: 600, height: 400, depth: 330, zone: "upper", doors: 0, shelves: 1 },
  portaHorno: { title: "Porta horno", width: 600, height: 1990, depth: 570, zone: "tall", doors: 1, shelves: 0 }
};
const KITCHEN_STANDARD_WIDTHS = [1200, 1000, 900, 800, 700, 600, 500, 450, 400, 300, 250, 200];
const KITCHEN_MODELS = [
  { id: "blind-base-right", type: "bajoMesada", label: "Bajo esquinero ciego derecho", width: 1145, depth: 560, shelves: 1 },
  { id: "blind-base-left", type: "bajoMesada", label: "Bajo esquinero ciego izquierdo", width: 1145, depth: 560, shelves: 1 },
  { id: "blind-upper-right", type: "alacena", label: "Alacena rinconera ciega derecha", width: 685, depth: 330, shelves: 1 },
  { id: "blind-upper-left", type: "alacena", label: "Alacena rinconera ciega izquierda", width: 685, depth: 330, shelves: 1 },
  { id: "lift-upper", type: "sobreArmario", label: "Sobrearmario elevable" },
  { id: "pantry-upper", type: "sobreDespensero", label: "Sobredespensero elevable" },
  { id: "base-doors", type: "bajoMesada", label: "Bajo con puertas" },
  { id: "base-drawers", type: "bajoMesada", label: "Bajo cajonera", contentMode: "drawers", doorCount: 0, shelves: 0, drawerSmall: 3, drawerLarge: 1 },
  { id: "base-bin", type: "bajoMesada", label: "Bajo portacesto", width: 450, contentMode: "drawers", doorCount: 0, shelves: 0, drawerLarge: 1 },
  { id: "base-spice", type: "bajoMesada", label: "Bajo especiero", width: 300, contentMode: "drawers", doorCount: 0, shelves: 0, drawerLarge: 1 },
  { id: "base-hob", type: "bajoMesada", label: "Bajo porta anafe", shelves: 0 },
  { id: "fridge", type: "cubreHeladera", label: "Cubre heladera", contentMode: "open" },
  { id: "sink", type: "bajoMesada", label: "Bajo para pileta", width: 800, doorCount: 2, shelves: 1 },
  { id: "upper-doors", type: "alacena", label: "Alacena con puertas" },
  { id: "upper-open", type: "alacena", label: "Alacena abierta", contentMode: "open", doorCount: 0 },
  { id: "hood", type: "campana", label: "Campana extractora", contentMode: "open" },
  { id: "hood-upper", type: "alacena", label: "Alacena sobre campana", height: 400, shelves: 0 },
  { id: "microwave", type: "portaMicroondas", label: "Alacena porta microondas" },
  { id: "pantry", type: "despensero", label: "Despensero completo" },
  { id: "broom", type: "escobero", label: "Escobero" },
  { id: "short", type: "armario", label: "Armario bajo", height: 900 },
  { id: "oven", type: "portaHorno", label: "Columna porta horno" },
  { id: "corner", type: "esquinero", label: "Esquinero básico" }
];
const KITCHEN_WIDTH_OPTIONS = [200, 250, 300, 400, 450, 500, 600, 700, 800, 900, 1000, 1200];
const KITCHEN_HEIGHT_OPTIONS = {
  sobreArmario: [150, 200, 250, 300, 350, 400, 450, 500],
  sobreDespensero: [150, 200, 250, 300, 350, 400, 450, 500],
  bajoMesada: [720],
  alacena: [300, 600, 900],
  despensero: [1500, 1990],
  escobero: [1900],
  armario: [900, 1200, 1400],
  esquinero: [720],
  portaMicroondas: [400],
  portaHorno: [1990]
};
const KITCHEN_DEPTH_OPTIONS = {
  sobreArmario: [300, 560],
  sobreDespensero: [560],
  bajoMesada: [300, 570],
  alacena: [330, 500],
  despensero: [300, 570],
  escobero: [300, 560],
  armario: [300, 560],
  esquinero: [560, 900],
  portaMicroondas: [330, 500],
  portaHorno: [570]
};
const KITCHEN_DRAWER_PRESETS = [
  { id: "doors", label: "Puertas", small: 0, large: 0, mode: "doors" },
  { id: "1g3c", label: "1 grande + 3 chicos", small: 3, large: 1, mode: "drawers" },
  { id: "2g1c", label: "2 grandes + 1 chico", small: 1, large: 2, mode: "drawers" },
  { id: "2g", label: "2 grandes", small: 0, large: 2, mode: "drawers" },
  { id: "5c", label: "5 chicos", small: 5, large: 0, mode: "drawers" }
];
const KITCHEN_CONTENT_MODES = {
  cubreHeladera: ["open"],
  campana: [],
  desayunador: [],
  sobreArmario: ["doors", "open"],
  sobreDespensero: ["doors", "open"],
  bajoMesada: ["doors", "drawers", "open"],
  alacena: ["doors", "open"],
  despensero: ["doors", "drawers", "open"],
  escobero: ["doors", "open"],
  armario: ["doors", "drawers", "open"],
  esquinero: ["doors", "open"],
  portaMicroondas: ["open"],
  portaHorno: ["doors", "drawers"]
};
const KITCHEN_CONTENT_MODE_LABELS = {
  doors: "Puertas",
  drawers: "Cajones",
  open: "Abierto / estantes"
};
const KITCHEN_ROOM_HEIGHT = 2400;
const KITCHEN_UPPER_BOTTOM_MIN = 1500;
const VIEW_LABELS = {
  home: "Inicio",
  brief: "Ficha de trabajo",
  newFurniture: "Nuevo mueble",
  placardEditor: "Editor de placard",
  genericEditor: "Editor de modulos",
  production: "Produccion",
  plans: "Planos",
  libraryFurniture: "Biblioteca de muebles",
  libraryPrices: "Precios y materiales",
  libraryColors: "Colores de melamina"
};
function furnitureTitleFor(typeId, fallback = "mueble") {
  return FURNITURE_TYPES.find(type => type.id === typeId)?.title || KITCHEN_MODULE_PRESETS[typeId]?.title || fallback;
}

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error) {
    console.error(error);
  }

  componentDidUpdate(prevProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    const loadFailed = /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|unable to preload css/i.test(this.state.error.message);
    return (
      <section className="app-error-panel">
        <span className="kicker">Error del editor</span>
        <h2>No se pudo mostrar esta vista</h2>
        <p>{loadFailed ? "No se pudo cargar un archivo de la app. Recargá la aplicación para volver a pedirlo sin deshacer cambios."
          : "El proyecto sigue guardado. Podés volver un paso atrás o reiniciar solo la vista para seguir trabajando."}</p>
        <pre>{this.state.error.message}</pre>
        <div className="hero-actions">
          {!loadFailed && <button type="button" onClick={this.props.onUndo}>Volver un paso</button>}
          <button type="button" className="secondary" onClick={() => loadFailed ? window.location.reload() : this.setState({ error: null })}>
            {loadFailed ? "Recargar aplicación" : "Reintentar"}
          </button>
        </div>
      </section>
    );
  }
}

export default function App() {
  const [view, setView] = useState("home");
  const [viewHistory, setViewHistory] = useState([]);
  const [session, setSession] = useState(() => cloud ? null : loadSession() || (DEV_AUTH_BYPASS ? DEV_SESSION : null));
  const [recovering, setRecovering] = useState(() => Boolean(cloud && sessionStorage.getItem(RECOVERY_KEY)));
  useEffect(() => {
    if (!cloud) return;
    const { data: { subscription } } = cloud.auth.onAuthStateChange((event, current) => {
      if (event === "PASSWORD_RECOVERY") {
        sessionStorage.setItem(RECOVERY_KEY, "yes");
        setRecovering(true);
      } else if (event === "SIGNED_OUT" || (event === "INITIAL_SESSION" && !current)) {
        sessionStorage.removeItem(RECOVERY_KEY);
        setRecovering(false);
      }
      setSession(cloudUser(current));
    });
    return () => subscription.unsubscribe();
  }, []);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [sectionHelp, setSectionHelp] = useState("");
  const [controlGuide, setControlGuide] = useState("");
  const [dismissedGuides, setDismissedGuides] = useState({});
  const [darkTheme, setDarkTheme] = useState(() => localStorage.getItem("imperio-v2-theme") === "dark");
  const [openMenu, setOpenMenu] = useState(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [saveAsDraft, setSaveAsDraft] = useState(null);
  const [appDialog, setAppDialog] = useState(null);
  const downloadInProgress = React.useRef(false);
  const [form, setForm] = useState(() => loadForm());
  const latestProject = React.useRef(form);
  const cloudSaveInProgress = React.useRef(false);
  const [projectSaveNotice, setProjectSaveNotice] = useState("");
  const [undoStack, setUndoStack] = useState([]);
  const selectedFurnitureTitle = furnitureTitleFor(form.selectedFurnitureType);

  useEffect(() => {
    localStorage.setItem("imperio-v2-theme", darkTheme ? "dark" : "light");
  }, [darkTheme]);

  useEffect(() => {
    function closeMenus(event) {
      if (event.key && event.key !== "Escape") return;
      setOpenMenu(null);
    }

    window.addEventListener("click", closeMenus);
    window.addEventListener("keydown", closeMenus);
    return () => {
      window.removeEventListener("click", closeMenus);
      window.removeEventListener("keydown", closeMenus);
    };
  }, []);

  useEffect(() => {
    function showNotice(event) {
      setAppDialog({
        title: event.detail?.title || "Atencion",
        message: event.detail?.message || "No se pudo completar la accion.",
        confirmLabel: "Entendido"
      });
    }

    window.addEventListener("imperio:notice", showNotice);
    return () => window.removeEventListener("imperio:notice", showNotice);
  }, []);

  function navigate(nextView) {
    if (!nextView || nextView === view) {
      setOpenMenu(null);
      return;
    }
    setViewHistory(history => [...history.slice(-30), view]);
    setOpenMenu(null);
    setMobileNavOpen(false);
    setView(nextView);
  }

  function goBackView() {
    setViewHistory(history => {
      const nextHistory = [...history];
      const previous = nextHistory.pop();
      if (previous) {
        setOpenMenu(null);
        setView(previous);
      }
      return nextHistory;
    });
  }

  function save(nextForm, options = {}) {
    latestProject.current = nextForm;
    const shouldRecord = options.record !== false;
    if (shouldRecord) {
      setUndoStack(stack => [...stack.slice(-39), form]);
    }
    setForm(nextForm);
    try {
      localStorage.setItem("imperio-v2-ficha-trabajo", JSON.stringify(nextForm));
    } catch (error) {
      console.error(error);
    }
  }

  function undoLastAction() {
    setUndoStack(stack => {
      const previous = stack[stack.length - 1];
      if (!previous) return stack;
      latestProject.current = previous;
      setForm(previous);
      try {
        localStorage.setItem("imperio-v2-ficha-trabajo", JSON.stringify(previous));
      } catch (error) {
        console.error(error);
      }
      return stack.slice(0, -1);
    });
  }

  async function syncSavedProject(next, localSaved = true) {
    const localResult = localSaved ? "La copia de este dispositivo quedó guardada." : "No se pudo actualizar la biblioteca local. El proyecto sigue abierto.";
    if (!cloud || !session?.id || !next.selectedFurnitureType) {
      const reason = !next.selectedFurnitureType ? "Seleccioná un mueble antes de subir el proyecto." :
        !cloud ? "Esta versión no tiene conexión a Supabase configurada." : "Iniciá sesión para guardar en la nube.";
      setProjectSaveNotice(localResult);
      setAppDialog({ title: localSaved ? "Guardado solo en este dispositivo" : "No se pudo guardar", message: `${localResult} ${reason}` });
      return;
    }
    if (cloudSaveInProgress.current) {
      setProjectSaveNotice("Hay un guardado en curso. Vuelve a guardar para sincronizar los cambios nuevos.");
      return;
    }
    cloudSaveInProgress.current = true;
    setProjectSaveNotice("Guardando en la nube...");
    try {
      const api = companyApi(cloud);
      const linked = next.companyProject;
      const companyId = companyForProjectSave(await api.memberships(session.id), linked);
      const { companyProject, ...snapshot } = next;
      const surveyPhotos = await exportSurveyPhotos(snapshot.environments);
      const project = await api.saveProject(companyId, linked, snapshot.projectName, { form: snapshot, surveyPhotos });
      const link = { id: project.id, company_id: project.company_id, revision: project.revision };
      const current = latestProject.current;
      if (current.projectNumber === next.projectNumber && current.companyProject?.id === next.companyProject?.id) {
        save({ ...current, companyProject: link }, { record: false });
      }
      const projects = loadLibraryProjects();
      try {
        saveLibraryProjects(projects.map(record => record.number === next.projectNumber &&
          record.form?.companyProject?.id === next.companyProject?.id
          ? { ...record, form: { ...record.form, companyProject: link } } : record));
      } catch (error) { console.error(error); }
      setProjectSaveNotice("Guardado en la nube de tu empresa.");
      setAppDialog({ title: "Guardado en la nube", message: "El proyecto ya está disponible en Biblioteca → Proyectos y muebles guardados para tu empresa." });
    } catch (error) {
      setProjectSaveNotice(localResult);
      setAppDialog({ title: "No se guardó en la nube", message: `${localResult} ${error.message}`, confirmLabel: "Entendido" });
    } finally {
      cloudSaveInProgress.current = false;
    }
  }

  function saveLocalLibrary(next, summary) {
    let localSaved = false;
    try {
      if (!summary) {
        const materials = calculateMaterialsFromForm(next);
        const optimization = calculateBoardOptimization(materials, { ...buildOptimizationSettingsFromMelamine(materials, loadMelamineMetaSnapshot(), loadStoredCatalog()), ...next.productionSettings?.orientation });
        const budget = calculateBudget({ ...next.productionSettings, materials, optimization, catalog: loadStoredCatalog(), priceMap: loadStoredPriceMap(), priceFavorites: loadStoredPriceFavorites() });
        summary = { materials, optimization, budget };
      }
      saveProjectToLibrary(next, summary);
      localSaved = true;
      saveFurnitureToLibrary(next, summary);
    } catch (error) { console.error(error); }
    return localSaved;
  }

  function saveCurrentProject() {
    const next = ensureProjectIdentity({ ...form, environments: withPhotoAlignments(form.environments) });
    save(next, { record: false });
    void syncSavedProject(next, saveLocalLibrary(next));
  }

  function resetToNewProject() {
    save(cloneDefaultForm());
    setAppDialog(null);
    navigate("brief");
  }

  function newProject() {
    setOpenMenu(null);
    setMobileNavOpen(false);
    if (!hasProjectWork(form)) {
      resetToNewProject();
      return;
    }
    setAppDialog({
      title: "Crear un proyecto nuevo",
      message: "Hay un proyecto o mueble en curso. Si continuas, la ficha actual se reemplazara por una nueva.",
      confirmLabel: "Crear proyecto",
      cancelLabel: "Cancelar",
      tone: "warning",
      onConfirm: resetToNewProject
    });
  }

  function newStandaloneFurniture() {
    const next = cloneDefaultForm();
    next.projectName = "Mueble suelto";
    save(next);
    navigate("newFurniture");
  }

  function saveAsProject() {
    setOpenMenu(null);
    setSaveAsDraft({
      projectName: form.projectName || "",
      reference: form.projectReference || "",
      notes: form.saveNotes || ""
    });
  }

  function confirmSaveAsProject(values = {}) {
    const cleanName = String(values.projectName || "").trim();
    const next = ensureProjectIdentity({
      ...form,
      companyProject: null,
      environments: withPhotoAlignments(form.environments),
      projectNumber: "",
      projectName: cleanName || (form.projectName ? `Copia - ${form.projectName}` : "Copia de proyecto"),
      projectReference: String(values.reference || "").trim(),
      saveNotes: String(values.notes || "").trim()
    });
    save(next, { record: false });
    setSaveAsDraft(null);
    void syncSavedProject(next, saveLocalLibrary(next));
  }

  async function downloadFullProjectPackage(options) {
    if (downloadInProgress.current) return;
    downloadInProgress.current = true;
    try {
      await buildAndDownloadProjectPackage(options);
    } catch (error) {
      console.error(error);
      setAppDialog({
        title: "No se pudo descargar el proyecto",
        message: error instanceof Error ? error.message : "Intenta descargar el proyecto nuevamente.",
        confirmLabel: "Entendido"
      });
    } finally {
      downloadInProgress.current = false;
    }
  }

  async function buildAndDownloadProjectPackage({ saveToLibrary = true } = {}) {
    const packagedForm = ensureProjectIdentity({ ...form, environments: withPhotoAlignments(form.environments) });
    save(packagedForm, { record: false });
    const clientName = [packagedForm.client?.firstName, packagedForm.client?.lastName].filter(Boolean).join("-") || "sin-cliente";
    const materials = calculateMaterialsFromForm(packagedForm);
    const optimization = calculateBoardOptimization(materials, { ...buildOptimizationSettingsFromMelamine(materials, loadMelamineMetaSnapshot(), loadStoredCatalog()), ...packagedForm.productionSettings?.orientation });
    const catalog = loadStoredCatalog();
    const priceMap = loadStoredPriceMap();
    const budget = calculateBudget({ ...packagedForm.productionSettings, materials, optimization, catalog, priceMap, priceFavorites: loadStoredPriceFavorites() });
    const planEdits = packagedForm.planEdits || {};
    const dimensionMode = loadUserPlanDimensionMode(session);
    const plans = generatePiecePlans(packagedForm, materials, planEdits).map(plan => ({ ...plan, projectNumber: packagedForm.projectNumber }));
    const renderedPlanSvgs = renderPlanSvgsForExport(plans, packagedForm.placard || DEFAULT_FORM.placard, planEdits, dimensionMode);
    const aiClientImage = [loadAiClientRender(packagedForm.projectNumber), loadAiClientRender(form.projectNumber || "0")]
      .find(image => image?.dataUrl && (image.signature === aiRenderSignature(packagedForm) || image.signature === aiRenderSignature(form))) || null;
    if (saveToLibrary) {
      void syncSavedProject(packagedForm, saveLocalLibrary(packagedForm, { materials, optimization, budget }));
    }
    const surveyPhotos = await exportSurveyPhotos(packagedForm.environments).catch(() => {
      setAppDialog({ title: "Fotos no incluidas", message: "No se pudieron leer las fotos del relevamiento. El resto del proyecto se descargará normalmente.", confirmLabel: "Entendido" });
      return {};
    });
    const blob = await createProjectPackageBlob({ form: packagedForm, materials, optimization, budget, plans, renderedPlanSvgs, aiClientImage, surveyPhotos });
    const fileName = `imperio-proyecto-${packagedForm.projectNumber}-${clientName}-${new Date().toISOString().slice(0, 10)}.zip`.toLowerCase();
    downloadBlobFile(fileName, blob);
  }

  function downloadProjectOnly() {
    return downloadFullProjectPackage({ saveToLibrary: false });
  }

  function saveAndDownloadProject() {
    return downloadFullProjectPackage({ saveToLibrary: true });
  }

  async function importProjectJson(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const imported = await readProjectBackup(file);
      const packaged = imported?.schema === "imperio-v2-project-package";
      const source = packaged ? imported.form : imported;
      if (!source || typeof source !== "object" || Array.isArray(source) || !("selectedFurnitureType" in source || "client" in source)) {
        throw new Error("Proyecto no valido");
      }
      const next = normalizeImportedForm(source);
      delete next.companyProject;
      if (packaged && imported.surveyPhotos && typeof imported.surveyPhotos === "object") {
        next.environments = await importSurveyPhotos(next.environments, imported.surveyPhotos);
      }
      save(next);
      navigate("brief");
    } catch (error) {
      console.error(error);
      setAppDialog({
        title: "No se pudo importar",
        message: "Selecciona el ZIP original descargado de Imperio Muebles o el archivo proyecto.json.",
        confirmLabel: "Entendido"
      });
    }
  }

  function editorViewForCurrentFurniture(targetForm = form) {
    if (!targetForm.selectedFurnitureType) return "newFurniture";
    return targetForm.selectedFurnitureType === "placard" ? "placardEditor" : "genericEditor";
  }

  async function openCompanyProject(project) {
    const source = project.data?.form;
    if (!source || typeof source !== "object" || Array.isArray(source)) throw new Error("El proyecto compartido no contiene una ficha valida.");
    const next = normalizeImportedForm(source);
    next.environments = await importSurveyPhotos(next.environments, project.data.surveyPhotos || {});
    next.companyProject = { id: project.id, company_id: project.company_id, revision: project.revision };
    const open = () => { save(next); navigate("brief"); };
    if (!hasProjectWork(form)) return open();
    setAppDialog({
      title: "Abrir proyecto compartido",
      message: "Se reemplazara la ficha actual. Cancela si primero necesitas guardar sus cambios.",
      confirmLabel: "Abrir proyecto",
      cancelLabel: "Cancelar",
      onConfirm: open
    });
  }

  function openCurrentEditor() {
    navigate(editorViewForCurrentFurniture());
  }

  const isWorkspaceView = view !== "home";
  const currentViewLabel = VIEW_LABELS[view] || "Vista de trabajo";
  const guideKey = `imperio-v2-section-guide:${session?.email || "local"}:${view}`;
  const guideVisible = Boolean(SECTION_GUIDES[view] && !tutorialOpen && !appDialog && !saveAsDraft &&
    (sectionHelp === view || (!dismissedGuides[guideKey] && !localStorage.getItem(guideKey))));

  function closeSectionGuide() {
    setDismissedGuides(current => ({ ...current, [guideKey]: true }));
    try { localStorage.setItem(guideKey, "seen"); } catch {}
    setSectionHelp("");
  }

  if (recovering) return <PasswordChangeView onDone={() => {
    sessionStorage.removeItem(RECOVERY_KEY);
    setRecovering(false);
  }} />;
  if (!session) {
    return <AuthView onLogin={setSession} />;
  }

  return (
    <div className={darkTheme ? "app-shell theme-dark" : "app-shell"}>
      <header className="portal-header">
        <a className="portal-logo" href="#" aria-label="Imperio Muebles System" onClick={(event) => { event.preventDefault(); navigate("home"); }}>
          <img src="/assets/sin-fondo.png" alt="Imperio Muebles" />
        </a>
        <button
          type="button"
          className={mobileNavOpen ? "mobile-nav-toggle is-open" : "mobile-nav-toggle"}
          onClick={() => { setMobileNavOpen(value => !value); setOpenMenu(null); }}
          aria-expanded={mobileNavOpen}
          aria-label={mobileNavOpen ? "Cerrar navegacion" : "Abrir navegacion"}
        >
          <span />
          <span />
          <span />
        </button>
        <nav
          className={mobileNavOpen ? "portal-nav program-nav mobile-open" : "portal-nav program-nav"}
          aria-label="Principal"
          onClick={event => {
            if (event.target.closest(".program-menu-panel button")) setMobileNavOpen(false);
          }}
        >
          <button type="button" className="nav-button nav-back-button" onClick={goBackView} disabled={!viewHistory.length} title="Volver atras">←</button>
          <NavMenu id="archivo" title="Archivo" active={view === "home" || view === "brief"} openMenu={openMenu} setOpenMenu={setOpenMenu}>
            <span className="desktop-menu-label">Crear y abrir</span>
            <button type="button" onClick={newProject}>Nuevo proyecto</button>
            <button type="button" onClick={newStandaloneFurniture}>Nuevo mueble</button>
            <button type="button" onClick={() => navigate("libraryFurniture")}>Abrir desde biblioteca</button>
            <button type="button" onClick={() => document.getElementById("project-import-json")?.click()}>Importar proyecto</button>
            <span className="desktop-menu-label">Guardar y exportar</span>
            <button type="button" onClick={saveCurrentProject}>Guardar</button>
            <button type="button" onClick={saveAsProject}>Guardar como</button>
            <button type="button" onClick={downloadProjectOnly}>Descargar proyecto</button>
            <button type="button" onClick={saveAndDownloadProject}>Guardar y descargar</button>
            <input id="project-import-json" className="hidden-file-input" type="file" accept=".json,.zip,application/json,application/zip" onChange={importProjectJson} />
          </NavMenu>

          <NavMenu id="proyecto" title="Proyecto" active={["brief", "newFurniture", "placardEditor", "genericEditor", "production", "plans"].includes(view)} openMenu={openMenu} setOpenMenu={setOpenMenu}>
            <span className="desktop-menu-label">Proyecto activo</span>
            <button type="button" onClick={() => navigate("brief")}>Ficha de trabajo</button>
            <button type="button" onClick={() => navigate("newFurniture")}>Agregar mueble</button>
            <button type="button" onClick={openCurrentEditor}>Editor</button>
            <button type="button" onClick={() => navigate("production")}>Producción</button>
            <button type="button" onClick={() => navigate("plans")}>Planos</button>
          </NavMenu>

          <NavMenu id="biblioteca" title="Biblioteca" active={["libraryFurniture", "libraryPrices", "libraryColors"].includes(view)} openMenu={openMenu} setOpenMenu={setOpenMenu}>
            <button type="button" onClick={() => navigate("libraryFurniture")}>Proyectos y muebles guardados</button>
            <button type="button" onClick={() => navigate("libraryPrices")}>Precios y materiales</button>
            <button type="button" onClick={() => navigate("libraryColors")}>Colores de melamina</button>
          </NavMenu>

          <NavMenu id="empresa" title="Empresa" openMenu={openMenu} setOpenMenu={setOpenMenu}>
            <button type="button" onClick={() => navigate("companyProjects")}>Proyectos compartidos</button>
            <button type="button" onClick={() => navigate("companyMessages")}>Comunicaciones</button>
            <button type="button" onClick={() => navigate("companyInventory")}>Inventario</button>
            <button type="button" onClick={() => navigate("companyFinance")}>Finanzas</button>
            <button type="button" onClick={() => logout(setSession)}>Cerrar sesion</button>
          </NavMenu>

          <button type="button" className={darkTheme ? "nav-button theme-toggle is-dark" : "nav-button theme-toggle"} onClick={() => setDarkTheme(value => !value)} aria-label="Cambiar tema" title={darkTheme ? "Tema oscuro" : "Tema claro"}>
            <span className="theme-icon theme-sun" aria-hidden="true">☼</span>
            <span className="theme-toggle-track"><span className="theme-toggle-thumb" /></span>
            <span className="theme-icon theme-moon" aria-hidden="true">◐</span>
          </button>
        </nav>
      </header>

      {isWorkspaceView ? (
        <CommandToolbar
          view={view}
          currentViewLabel={currentViewLabel}
          form={form}
          selectedFurnitureTitle={selectedFurnitureTitle}
          canUndo={undoStack.length > 0}
          onUndo={undoLastAction}
          onSave={saveCurrentProject}
          onSaveAs={saveAsProject}
          onDownload={downloadProjectOnly}
          onSaveDownload={saveAndDownloadProject}
          onOpenEditor={openCurrentEditor}
          onGoProduction={() => navigate("production")}
          onGoPlans={() => navigate("plans")}
          onThemeToggle={() => setDarkTheme(value => !value)}
          onHelp={SECTION_GUIDES[view] ? () => setSectionHelp(view) : null}
          darkTheme={darkTheme}
        />
      ) : null}

      <main className={view === "home" ? "home-main" : "portal-main"}>
        {projectSaveNotice && <p role="status" className="section-back-row">{projectSaveNotice}</p>}
        {isWorkspaceView ? (
          <section className="professional-stage">
              {viewHistory.length ? (
                <div className="section-back-row">
                  <button type="button" className="section-back-button" onClick={goBackView} title="Volver a la pantalla anterior">
                    <span aria-hidden="true">‹</span>
                    Volver
                  </button>
                </div>
              ) : null}
              <AppErrorBoundary resetKey={`${view}-${undoStack.length}`} onUndo={undoLastAction}>
                {view === "brief" ? <WorkBrief form={form} save={save} onNext={() => navigate("newFurniture")}
                  onPhotoDesign={next => {
                    const open = () => { save(next); navigate("genericEditor"); };
                    if (!form.selectedFurnitureType) return open();
                    const sameKitchen = form.selectedFurnitureType === "cocina" && form.kitchenLayout?.surveyEnvironmentId === next.kitchenLayout.surveyEnvironmentId;
                    const wallId = next.kitchenLayout.wallView;
                    if (sameKitchen && !form.kitchenLayout.modules?.some(module => (module.wallId || "principal") === wallId)) return open();
                    setAppDialog({ title: sameKitchen ? "Reemplazar módulos de esta pared" : "Reemplazar el diseno actual", message: sameKitchen ? "Se conservan los módulos de las otras paredes." : "La propuesta reemplaza los muebles del editor actual.",
                      confirmLabel: "Abrir propuesta", cancelLabel: "Cancelar", onConfirm: open });
                  }} /> : null}
                {view === "newFurniture" ? <NewFurniture form={form} save={save} openEditor={openCurrentEditor} /> : null}
                {view === "placardEditor" ? <PlacardEditor form={form} save={save} onUndo={undoLastAction} canUndo={undoStack.length > 0} onBrief={() => navigate("brief")} onNext={() => navigate("production")} /> : null}
                {view === "genericEditor" ? <GenericFurnitureEditor form={form} save={save} onBrief={() => navigate("brief")} onNext={() => navigate("production")} onLibrary={() => navigate("libraryFurniture")} /> : null}
                {view === "production" ? <Production form={form} onSettings={productionSettings => save({ ...form, productionSettings }, { record: false })} onBrief={() => navigate("brief")} onBack={openCurrentEditor} onPlans={() => navigate("plans")} onDownloadProject={downloadProjectOnly} onSaveAndDownloadProject={saveAndDownloadProject} /> : null}
                {view === "plans" ? <PlansView form={form} session={session}
                  onSavePlans={(planEdits, savedPlanIds) => save({ ...form, planEdits, savedPlanIds }, { record: false })}
                  onBrief={() => navigate("brief")} onBack={() => navigate("production")} /> : null}
                {view.startsWith("library") ? <LibraryView view={view} form={form} save={save} setView={navigate}
                  user={session} onOpenShared={openCompanyProject} saveNotice={projectSaveNotice} onDialog={setAppDialog} /> : null}
                {view.startsWith("company") ? <CompanyView client={cloud} user={session}
                  section={view.slice("company".length).toLowerCase()} form={form} project={form.companyProject}
                  onOpen={openCompanyProject} onSaved={project => save({
                    ...form, companyProject: { id: project.id, company_id: project.company_id, revision: project.revision }
                  }, { record: false })} /> : null}
              </AppErrorBoundary>
          </section>
        ) : (
          <AppErrorBoundary resetKey={`${view}-${undoStack.length}`} onUndo={undoLastAction}>
            <Home onStart={() => navigate("brief")} onProjects={() => navigate("libraryFurniture")} onTutorial={() => setTutorialOpen(true)} />
          </AppErrorBoundary>
        )}
      </main>

      {isWorkspaceView ? <StatusBar form={form} view={view} currentViewLabel={currentViewLabel} selectedFurnitureTitle={selectedFurnitureTitle} /> : null}

      {tutorialOpen ? <Tutorial onClose={() => setTutorialOpen(false)} /> : null}
      {guideVisible ? <SectionGuide title={currentViewLabel} steps={SECTION_GUIDES[view]} onClose={() => {
        closeSectionGuide();
        if (CONTROL_GUIDES[view]) setControlGuide(view);
      }} /> : null}
      {!guideVisible && !tutorialOpen && !appDialog && controlGuide === view &&
        <ControlGuide key={view} steps={CONTROL_GUIDES[view]} onClose={() => setControlGuide("")} />}
      {saveAsDraft ? (
        <SaveAsModal
          draft={saveAsDraft}
          onChange={setSaveAsDraft}
          onClose={() => setSaveAsDraft(null)}
          onSave={confirmSaveAsProject}
        />
      ) : null}
      {cloud && session?.id && <CompanyChat key={session.id} client={cloud} user={session} />}
      {appDialog ? <AppDialog dialog={appDialog} onClose={() => setAppDialog(null)} /> : null}
    </div>
  );
}

function SectionGuide({ title, steps, onClose }) {
  return (
    <div className="app-modal-backdrop" role="presentation">
      <article className="app-modal app-dialog" role="dialog" aria-modal="true" aria-labelledby="section-guide-title"
        onKeyDown={event => {
          if (event.key === "Escape") onClose();
          if (event.key === "Tab") event.preventDefault();
        }}>
        <h2 id="section-guide-title">{title}</h2>
        <ol>{steps.map(step => <li key={step}>{step}</li>)}</ol>
        <div className="modal-actions"><button type="button" autoFocus onClick={onClose}>Entendido</button></div>
      </article>
    </div>
  );
}

function ControlGuide({ steps, onClose }) {
  const [step, setStep] = useState(0);
  const [box, setBox] = useState(null);
  const [id, description] = steps[step];
  useEffect(() => {
    const target = document.querySelector(`[data-guide="${id}"]`);
    for (let parent = target?.parentElement; parent; parent = parent.parentElement) {
      if (parent.matches("details.brief-fold")) parent.open = true;
    }
    if (!target || !target.getClientRects().length) {
      if (step + 1 < steps.length) setStep(step + 1);
      else onClose();
      return;
    }
    target.scrollIntoView({ block: "center", inline: "nearest" });
    const locate = () => setBox(target.getBoundingClientRect());
    locate();
    window.addEventListener("resize", locate);
    window.addEventListener("scroll", locate, true);
    return () => {
      window.removeEventListener("resize", locate);
      window.removeEventListener("scroll", locate, true);
    };
  }, [id]);
  if (!box) return null;
  const below = box.bottom + 145 < window.innerHeight;
  const left = Math.max(12, Math.min(box.left, window.innerWidth - Math.min(330, window.innerWidth - 24) - 12));
  return <div className="control-guide-layer">
    <div className="control-guide-outline" style={{ left: box.left, top: box.top, width: box.width, height: box.height }} />
    <aside className={`control-guide ${below ? "below" : "above"}`} role="dialog" aria-label="Ayuda de esta sección"
      style={{ left, ...(below ? { top: box.bottom + 10 } : { bottom: Math.max(12, window.innerHeight - box.top + 10) }) }}
      onKeyDown={event => { if (event.key === "Escape") onClose(); }}>
      <p>{description}</p>
      <div className="modal-actions">
        <button type="button" className="secondary" onClick={onClose}>Omitir</button>
        <button key={id} autoFocus type="button" onClick={() => step + 1 < steps.length ? setStep(step + 1) : onClose()}>
          {step + 1 < steps.length ? "Siguiente" : "Listo"}
        </button>
      </div>
    </aside>
  </div>;
}

function AppDialog({ dialog, onClose }) {
  function confirmDialog() {
    if (dialog.onConfirm) dialog.onConfirm();
    else onClose();
  }

  return (
    <div className="app-modal-backdrop" onClick={onClose} role="presentation">
      <article className={`app-modal app-dialog ${dialog.tone === "warning" ? "is-warning" : ""}`} onClick={event => event.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="app-dialog-title">
        <span className="kicker">Imperio Muebles</span>
        <h2 id="app-dialog-title">{dialog.title}</h2>
        <p>{dialog.message}</p>
        <div className="modal-actions">
          {dialog.cancelLabel ? <button type="button" className="secondary" onClick={onClose}>{dialog.cancelLabel}</button> : null}
          <button type="button" onClick={confirmDialog}>{dialog.confirmLabel || "Aceptar"}</button>
        </div>
      </article>
    </div>
  );
}

function SaveAsModal({ draft, onChange, onClose, onSave }) {
  function update(key, value) {
    onChange({ ...draft, [key]: value });
  }

  return (
    <div className="app-modal-backdrop" onClick={onClose}>
      <article className="app-modal save-as-modal" onClick={event => event.stopPropagation()}>
        <button type="button" className="app-modal-close" onClick={onClose} aria-label="Cerrar">×</button>
        <span className="kicker">Archivo</span>
        <h2>Guardar como</h2>
        <p>Guardá una copia con otro nombre. Los datos son útiles para encontrarla después, pero no son obligatorios.</p>
        <label>Nombre del proyecto
          <input value={draft.projectName} onChange={event => update("projectName", event.target.value)} placeholder="Ej: Cocina casa centro" autoFocus />
        </label>
        <label>Referencia
          <input value={draft.reference} onChange={event => update("reference", event.target.value)} placeholder="Cliente, ambiente, pedido o seña" />
        </label>
        <label>Notas
          <textarea value={draft.notes} onChange={event => update("notes", event.target.value)} placeholder="Detalle corto para reconocer esta copia." />
        </label>
        <div className="modal-actions">
          <button type="button" className="secondary" onClick={onClose}>Cancelar</button>
          <button type="button" onClick={() => onSave(draft)}>Guardar copia</button>
        </div>
      </article>
    </div>
  );
}

function loadForm() {
  try {
    const saved = JSON.parse(localStorage.getItem("imperio-v2-ficha-trabajo") || "null");
    if (!saved) return DEFAULT_FORM;
    return {
      ...DEFAULT_FORM,
      ...saved,
      wardrobePlacements: hydrateWardrobePlacements(saved.wardrobePlacements),
      client: { ...DEFAULT_FORM.client, ...(saved.client || {}) },
      furniture: { ...DEFAULT_FORM.furniture, ...(saved.furniture || {}) },
      kitchenLayout: normalizeKitchenLayout(saved.kitchenLayout, saved),
      placard: { ...DEFAULT_FORM.placard, ...(saved.placard || {}) },
      installations: { ...DEFAULT_FORM.installations, ...(saved.installations || {}) },
      obstacles: { ...DEFAULT_FORM.obstacles, ...(saved.obstacles || {}) },
      environments: saved.environments?.length ? saved.environments : [EMPTY_ENVIRONMENT]
    };
  } catch {
    return DEFAULT_FORM;
  }
}

function aiRenderStorageKey(projectNumber) {
  return `imperio-v2-ai-client-render-${formatProjectNumber(projectNumber || "0")}`;
}

function aiRenderSignature(form = {}) {
  const placard = form.placard || {};
  const furniture = form.furniture || {};
  return JSON.stringify({
    referenceVersion: 2,
    type: form.selectedFurnitureType || furniture.type || "",
    projectName: form.projectName || "",
    furniture,
    kitchenLayout: form.selectedFurnitureType === "placard" ? undefined : form.kitchenLayout,
    placard: {
      width: placard.width,
      height: placard.height,
      depth: placard.depth,
      doors: placard.doors,
      doorCount: placard.doorCount,
      cells: placard.cells
    }
  });
}

function loadAiClientRender(projectNumber) {
  try {
    return JSON.parse(localStorage.getItem(aiRenderStorageKey(projectNumber)) || "null");
  } catch {
    return null;
  }
}

function saveAiClientRender(projectNumber, payload) {
  localStorage.setItem(aiRenderStorageKey(projectNumber), JSON.stringify(payload));
}

async function generateAiClientRender(form, projectNumber, photoReferences) {
  const session = await cloud?.auth.getSession();
  const token = session?.data?.session?.access_token;
  const safeProjectNumber = formatProjectNumber(projectNumber || form?.projectNumber || "0");
  const prompt = buildAiImagePrompt({ form, projectNumber: safeProjectNumber });
  const referenceImage = photoReferences?.composition ||
    await svgToPngDataUrl(buildProjectReferenceSvg({ form, projectNumber: safeProjectNumber }));
  let response;
  try {
    response = await fetch("/.netlify/functions/generate-client-render", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({
        prompt,
        referenceImage,
        roomPhoto: photoReferences?.original,
        projectNumber: safeProjectNumber
      })
    });
  } catch {
    throw new Error("No se pudo conectar con la funcion de IA. En local usá Netlify Dev o probalo en la pagina subida con OPENAI_API_KEY configurada.");
  }
  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json") ? await response.json().catch(() => ({})) : {};
  if (!response.ok) {
    throw new Error(data.error || getAiRenderErrorMessage(response.status));
  }
  if (!data.imageDataUrl) {
    throw new Error("La funcion de IA respondio, pero no devolvio una imagen. Revisá la configuracion de OPENAI_API_KEY en Netlify.");
  }
  const payload = {
    dataUrl: data.imageDataUrl,
    prompt,
    model: data.model || "",
    createdAt: new Date().toISOString(),
    signature: aiRenderSignature(form)
  };
  saveAiClientRender(safeProjectNumber, payload);
  return payload;
}

function getAiRenderErrorMessage(status) {
  if (status === 404) {
    return "No se encontro la funcion de IA. Si estas en local con npm run dev, usá Netlify Dev para correr tambien las funciones.";
  }
  if (status === 503) {
    return "Falta configurar OPENAI_API_KEY en Netlify para generar la imagen IA.";
  }
  return "No se pudo generar la imagen IA. Revisá que la funcion de Netlify este publicada y que OPENAI_API_KEY este configurada.";
}

function svgToPngDataUrl(svg) {
  return new Promise((resolve, reject) => {
    const match = svg.match(/<svg[^>]*width="([\d.]+)"[^>]*height="([\d.]+)"/i);
    const width = Math.round(Number(match?.[1] || 900));
    const height = Math.round(Number(match?.[2] || 620));
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, width, height);
      context.drawImage(image, 0, 0, width, height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/png"));
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("No se pudo preparar la referencia visual."));
    };
    image.src = url;
  });
}

function cloneDefaultForm() {
  return JSON.parse(JSON.stringify(DEFAULT_FORM));
}

function hasProjectWork(form = {}) {
  const hasText = value => String(value ?? "").trim().length > 0;
  const clientHasData = Object.values(form.client || {}).some(hasText);
  const furnitureHasData = Object.values(form.furniture || {}).some(hasText);
  const environmentsHaveData = (form.environments || []).length > 1 || (form.environments || []).some((environment, index) => {
    const defaultName = `Ambiente ${index + 1}`;
    return hasText(environment.type)
      || hasText(environment.totalHeight)
      || hasText(environment.totalWidth)
      || hasText(environment.availableDepth)
      || hasText(environment.floorLevel)
      || (Array.isArray(environment.photos) && environment.photos.length > 0)
      || (hasText(environment.name) && environment.name !== defaultName);
  });
  const technicalDataExists = [form.installations, form.obstacles].some(group => (
    Object.values(group || {}).some(item => Boolean(item?.active) || hasText(item?.measurements))
  ));
  const kitchenHasData = Array.isArray(form.kitchenLayout?.modules) && form.kitchenLayout.modules.length > 0;
  const placardWasEdited = JSON.stringify(form.placard || {}) !== JSON.stringify(DEFAULT_FORM.placard);

  return Boolean(
    hasText(form.projectNumber)
    || hasText(form.projectName)
    || hasText(form.projectReference)
    || hasText(form.saveNotes)
    || hasText(form.selectedFurnitureType)
    || hasText(form.observations)
    || clientHasData
    || furnitureHasData
    || environmentsHaveData
    || technicalDataExists
    || kitchenHasData
    || placardWasEdited
  );
}

function showAppNotice(message, title = "Atencion") {
  window.dispatchEvent(new CustomEvent("imperio:notice", { detail: { title, message } }));
}

function normalizeImportedForm(imported) {
  const safe = imported && typeof imported === "object" ? imported : {};
  return {
    ...cloneDefaultForm(),
    ...safe,
    wardrobePlacements: hydrateWardrobePlacements(safe.wardrobePlacements),
    client: { ...DEFAULT_FORM.client, ...(safe.client || {}) },
    furniture: { ...DEFAULT_FORM.furniture, ...(safe.furniture || {}) },
    kitchenLayout: normalizeKitchenLayout(safe.kitchenLayout, safe),
    placard: { ...DEFAULT_FORM.placard, ...(safe.placard || {}) },
    installations: { ...DEFAULT_FORM.installations, ...(safe.installations || {}) },
    obstacles: { ...DEFAULT_FORM.obstacles, ...(safe.obstacles || {}) },
    environments: safe.environments?.length ? safe.environments : [EMPTY_ENVIRONMENT]
  };
}

function normalizeKitchenLayout(layout = {}, form = {}) {
  const rawModules = Array.isArray(layout.modules) ? layout.modules : [];
  const rawMode = layout.mode || "lineal";
  return {
    ...layout,
    mode: rawMode === "isla" ? "lineal" : rawMode,
    wallView: layout.wallView || "principal",
    surveyEnvironmentId: layout.surveyEnvironmentId || "",
    plannerWidth: Number(layout.plannerWidth || form.furniture?.width || 3000),
    plannerHeight: Number(layout.plannerHeight || form.furniture?.height || KITCHEN_ROOM_HEIGHT),
    plannerSideWidth: Number(layout.plannerSideWidth || 2400),
    plannerSideHeight: Number(layout.plannerSideHeight || layout.plannerHeight || form.furniture?.height || KITCHEN_ROOM_HEIGHT),
    sideWallPosition: layout.sideWallPosition || "derecha",
    includeIsland: Boolean(layout.includeIsland || rawMode === "isla" || rawModules.some(module => module.wallId === "island")),
    islandWidth: Number(layout.islandWidth || 1200),
    islandDepth: Number(layout.islandDepth || 560),
    islandHeight: Number(layout.islandHeight || 900),
    islandOffsetX: Number(layout.islandOffsetX || 0),
    islandOffsetZ: Number(layout.islandOffsetZ || 0),
    islandFrom: layout.islandFrom === "wall" ? "wall" : "bases",
    islandSide: layout.islandSide === "right" ? "right" : "left",
    islandSideGap: layout.islandSideGap == null ? null : Math.max(0, Number(layout.islandSideGap) || 0),
    islandFrontGap: layout.islandFrontGap == null ? null : Math.max(0, Number(layout.islandFrontGap) || 0),
    roomDepth: Math.max(1, Number(layout.roomDepth) || 2400),
    islandRoomDepth: Number(layout.islandRoomDepth) > 0 ? Number(layout.islandRoomDepth) : null,
    counters: layout.counters || {},
    plannerBase: layout.plannerBase !== false,
    plannerUpper: layout.plannerUpper !== false,
    plannerPantry: Boolean(layout.plannerPantry),
    plannerEscobero: Boolean(layout.plannerEscobero),
    plannerCorner: Boolean(layout.plannerCorner),
    plannerBaseCount: Math.max(0, Number(layout.plannerBaseCount || 0)),
    plannerUpperCount: Math.max(0, Number(layout.plannerUpperCount || 0)),
    plannerPantryCount: Math.max(0, Number(layout.plannerPantryCount || 0)),
    plannerEscoberoCount: Math.max(0, Number(layout.plannerEscoberoCount || 0)),
    plannerArmarioCount: Math.max(0, Number(layout.plannerArmarioCount || 0)),
    plannerMicrowaveCount: Math.max(0, Number(layout.plannerMicrowaveCount || 0)),
    plannerOvenCount: Math.max(0, Number(layout.plannerOvenCount || 0)),
    selectedModuleId: layout.selectedModuleId || rawModules[0]?.id || "",
    modules: ensureUniqueKitchenModuleIds(rawModules.map((module, index) => normalizeKitchenModule(module, index, form)))
  };
}

function normalizeKitchenModule(module = {}, index = 0, form = {}) {
  const type = isIslandModule(module) ? "isla" : module.type || form.selectedFurnitureType || "bajoMesada";
  const preset = KITCHEN_MODULE_PRESETS[type] || KITCHEN_MODULE_PRESETS.bajoMesada;
  const width = Number(module.width || preset.width);
  const height = Number(module.height || preset.height);
  const depth = Number(module.depth || preset.depth);
  const frontColor = module.frontColor || form.furniture?.color || DEFAULT_COLOR;
  const interiorColor = module.interiorColor || form.furniture?.interior || DEFAULT_COLOR;
  const doorCount = Number(module.doorCount ?? (preset.doors ? defaultDoorCountForModule(type, width) : 0));
  return {
    ...module,
    id: module.id || uniqueKitchenModuleId(type, index),
    type,
    name: module.name || `${preset.title} ${index + 1}`,
    width,
    height,
    depth,
    x: Number(module.x ?? index * width),
    y: Number(module.y ?? defaultKitchenModuleY(type, height)),
    floorPosition: Number.isFinite(module.floorPosition?.x) && Number.isFinite(module.floorPosition?.z)
      ? { x: module.floorPosition.x, z: module.floorPosition.z } : null,
    zone: module.zone || preset.zone,
    wallId: module.wallId || "principal",
    frontColor,
    interiorColor,
    exteriorColor: module.exteriorColor || frontColor,
    handles: module.handles || form.furniture?.handles || "manija",
    handleProfile: module.handleProfile ?? form.placard?.handleProfile,
    handleFinish: module.handleFinish ?? form.placard?.handleFinish,
    doorCount,
    keepManualWidth: module.keepManualWidth === true,
    doorSwing: module.doorSwing === "right" ? "right" : "left",
    doorOpening: type === "alacena" && ["folding", "lift"].includes(module.doorOpening) ? module.doorOpening : "swing",
    ovenUpperOpening: module.ovenUpperOpening === "side" ? "side" : "lift",
    ovenUpperSwing: module.ovenUpperSwing === "right" ? "right" : "left",
    modelId: module.modelId || "",
    hobCover: Boolean(module.hobCover),
    topConstruction: module.topConstruction === "full" ? "full" : "rails",
    backMount: module.backMount === "inset" ? "inset" : "nailed",
    ledUnder: Boolean(module.ledUnder),
    ledInterior: ["rear", "front"].includes(module.ledInterior) ? module.ledInterior : "",
    ledSides: ["left", "right"].includes(module.ledSides) ? module.ledSides : "both",
    internalDivider: Boolean(module.internalDivider),
    hiddenCutlery: Boolean(module.hiddenCutlery),
    internalDrawerCount: [1, 2, 3].includes(Number(module.internalDrawerCount)) ? Number(module.internalDrawerCount) : 0,
    internalDrawerPosition: module.internalDrawerPosition === "between" ? "between" : "bottom",
    rear: type === "isla" ? module.rear || null : null,
    islandAccess: type === "isla" ? islandAccess(module) : undefined,
    islandSplit: type === "isla" && Boolean(module.islandSplit),
    islandBack: module.islandBack === "board" ? "board" : "none",
    shelves: Number(module.shelves ?? preset.shelves ?? 1),
    shelfTop: module.shelfTop != null ? clamp(Number(module.shelfTop) || 0, BOARD_THICKNESS, Math.max(BOARD_THICKNESS, height - 2 * BOARD_THICKNESS)) : type === "escobero" ? 300 : null,
    drawerSmall: Number(module.drawerSmall || 0),
    drawerLarge: Number(module.drawerLarge || 0),
    contentMode: module.contentMode || defaultKitchenContentMode({ ...module, doorCount }),
    visibleLeft: Boolean(module.visibleLeft),
    visibleRight: Boolean(module.visibleRight),
    visibleTop: Boolean(module.visibleTop),
    notes: module.notes || ""
  };
}

function uniqueKitchenModuleId(type = "modulo", index = 0) {
  const suffix = Math.random().toString(36).slice(2, 8);
  return `mod-${String(type).replace(/[^a-z0-9]/gi, "").toLowerCase()}-${Date.now()}-${index}-${suffix}`;
}

function ensureUniqueKitchenModuleIds(modules = []) {
  const used = new Set();
  return modules.map((module, index) => {
    let id = String(module.id || "");
    if (!id || used.has(id)) id = uniqueKitchenModuleId(module.type || "modulo", index);
    used.add(id);
    return { ...module, id };
  });
}

function makeKitchenModule(type = "bajoMesada", index = 0, form = {}) {
  const preset = KITCHEN_MODULE_PRESETS[type] || KITCHEN_MODULE_PRESETS.bajoMesada;
  const width = Number(preset.width);
  const module = normalizeKitchenModule({
    type,
    name: `${preset.title} ${index + 1}`,
    width,
    height: Number(preset.height),
    depth: Number(preset.depth),
    x: index * width,
    y: defaultKitchenModuleY(type, Number(preset.height)),
    zone: preset.zone,
    frontColor: form.furniture?.color || DEFAULT_COLOR,
    interiorColor: form.furniture?.interior || DEFAULT_COLOR,
    exteriorColor: form.furniture?.color || DEFAULT_COLOR
  }, index, form);
  return module;
}

function defaultKitchenModuleY(type, height = null, roomHeight = KITCHEN_ROOM_HEIGHT) {
  const preset = KITCHEN_MODULE_PRESETS[type] || KITCHEN_MODULE_PRESETS.bajoMesada;
  const moduleHeight = Number(height || preset.height || 720);
  const wallHeight = Math.max(moduleHeight, Number(roomHeight || KITCHEN_ROOM_HEIGHT));
  if (isLiftUpper(type)) return Math.max(0, wallHeight - (type === "sobreArmario" ? 1400 : 1990 + BASE_LEG_HEIGHT) - moduleHeight);
  if (preset.zone === "upper") return Math.max(0, wallHeight - KITCHEN_UPPER_BOTTOM_MIN - moduleHeight);
  return Math.max(0, wallHeight - moduleHeight - kitchenSupportHeight(type));
}

function defaultKitchenContentMode(module = {}) {
  if (Number(module.drawerSmall || 0) || Number(module.drawerLarge || 0)) return "drawers";
  if (Number(module.doorCount || 0)) return "doors";
  return "open";
}

function defaultDoorCountForModule(type, width) {
  if (type === "despensero" || type === "escobero") return Number(width || 0) >= 800 ? 2 : 1;
  return Number(width || 0) >= 700 ? 2 : 1;
}

function kitchenModulesFromForm(form) {
  const layout = normalizeKitchenLayout(form.kitchenLayout, form);
  if (layout.modules.length) return layout.modules;
  if (form.selectedFurnitureType === "cocina") return [];
  if (!COMPOSITION_FURNITURE_TYPES.includes(form.selectedFurnitureType)) return [];
  return [makeKitchenModule(form.selectedFurnitureType, 0, form)];
}

function kitchenCanvasBounds(modules = [], layout = {}) {
  const wall = getKitchenWallSpec(layout, layout.wallView || "principal");
  return {
    width: Math.max(800, Number(wall.width || 3000)),
    height: Math.max(900, Number(wall.height || KITCHEN_ROOM_HEIGHT))
  };
}

function getKitchenWallSpec(layout = {}, wallId = "principal") {
  if (wallId === "lateral") {
    return {
      id: "lateral",
      label: `Pared lateral ${layout.sideWallPosition === "izquierda" ? "izquierda" : "derecha"}`,
      width: Math.max(1, Number(layout.plannerSideWidth || layout.plannerWidth || 2400)),
      height: Math.max(1, Number(layout.plannerSideHeight || layout.plannerHeight || KITCHEN_ROOM_HEIGHT))
    };
  }
  if (wallId === "island") {
    return {
      id: "island",
      label: "Isla",
      width: islandWorkspaceWidth(layout),
      height: Math.max(1, Number(layout.islandHeight || 900)),
      depth: Math.max(1, Number(layout.islandDepth || 560))
    };
  }
  return {
    id: "principal",
    label: "Pared principal",
    width: Math.max(1, Number(layout.plannerWidth || 3000)),
    height: Math.max(1, Number(layout.plannerHeight || KITCHEN_ROOM_HEIGHT))
  };
}

function kitchenWallDimensionKeys(wallId = "principal") {
  if (wallId === "lateral") return { width: "plannerSideWidth", height: "plannerSideHeight" };
  if (wallId === "island") return { width: "islandWidth", height: "islandHeight", depth: "islandDepth" };
  return { width: "plannerWidth", height: "plannerHeight" };
}

function availableKitchenWallTabs(layout = {}) {
  const tabs = [{ id: "principal", label: "Pared principal" }];
  if (layout.mode === "l" || layout.mode === "paredes") tabs.push({ id: "lateral", label: "Pared lateral" });
  if (layout.includeIsland) tabs.push({ id: "island", label: "Isla" });
  return tabs;
}

function clampKitchenModuleToWall(module, wall = {}) {
  const wallWidth = Math.max(1, Number(wall.width || 3000));
  const wallHeight = Math.max(1, Number(wall.height || KITCHEN_ROOM_HEIGHT));
  const requestedWidth = Math.max(1, Number(module.width || 1));
  const width = foldingLiftFront(module.type, module) ? requestedWidth : Math.min(requestedWidth, wallWidth);
  const usableHeight = Math.max(1, wallHeight - kitchenSupportHeight(module.type));
  const height = Math.min(Math.max(1, Number(module.height || 1)), usableHeight);
  return {
    ...module,
    width,
    height,
    x: Math.min(Math.max(0, Number(module.x || 0)), Math.max(0, wallWidth - width)),
    y: Math.min(Math.max(0, Number(module.y || 0)), Math.max(0, usableHeight - height))
  };
}

function findKitchenModulePlacement(modules = [], module = {}, wall = {}) {
  const wallWidth = Math.max(1, Number(wall.width || 3000));
  const wallHeight = Math.max(1, Number(wall.height || KITCHEN_ROOM_HEIGHT));
  const zone = kitchenModuleZone(module);
  const width = Math.min(Number(module.width || 0), wallWidth);
  const height = Math.min(Number(module.height || 0), wallHeight);
  const y = defaultKitchenModuleY(module.type, height, wallHeight);
  const blockers = modules
    .filter(item => {
      const itemZone = kitchenModuleZone(item);
      if (zone === "island") return itemZone === "island";
      return itemZone !== "island" && y < Number(item.y) + Number(item.height) && y + height > Number(item.y);
    })
    .sort((a, b) => Number(a.x || 0) - Number(b.x || 0));
  let cursor = 0;

  for (const blocker of blockers) {
    const blockerX = Math.max(0, Number(blocker.x || 0));
    if (blockerX - cursor >= width) {
      return { x: cursor, y, width, height };
    }
    cursor = Math.max(cursor, blockerX + Number(blocker.width || 0));
  }

  if (wallWidth - cursor >= width) {
    return { x: cursor, y, width, height };
  }

  return null;
}

function kitchenEmptySpacesForWall(modules = [], wall = {}) {
  const wallWidth = Math.max(1, Number(wall.width || 3000));
  const wallHeight = Math.max(1, Number(wall.height || KITCHEN_ROOM_HEIGHT));
  const zones = [
    { id: "base", label: "Espacio bajos", y: Math.max(0, wallHeight - 900), height: Math.min(900, wallHeight) },
    { id: "upper", label: "Espacio alacenas", y: Math.max(0, wallHeight - 2100), height: Math.min(700, wallHeight) },
    { id: "tall", label: "Espacio columnas", y: 0, height: wallHeight }
  ];

  return zones.flatMap(zone => {
    const sameZone = modules
      .filter(module => kitchenModuleZone(module) === zone.id)
      .sort((a, b) => Number(a.x || 0) - Number(b.x || 0));
    const gaps = [];
    let cursor = 0;
    sameZone.forEach(module => {
      const x = Math.max(0, Number(module.x || 0));
      if (x - cursor >= 60) gaps.push({ ...zone, x: cursor, width: x - cursor });
      cursor = Math.max(cursor, x + Number(module.width || 0));
    });
    if (wallWidth - cursor >= 60) gaps.push({ ...zone, x: cursor, width: wallWidth - cursor });
    return gaps;
  });
}

function recommendStandardWidths(totalWidth) {
  const total = Math.max(0, Math.round(Number(totalWidth || 0)));
  if (!total) return [];
  if (total <= 1200) {
    return [{ width: total, special: !KITCHEN_STANDARD_WIDTHS.includes(total) }];
  }
  const count = Math.max(1, Math.ceil(total / 1200));
  let remaining = total;
  const widths = [];
  for (let slots = count; slots > 0; slots -= 1) {
    if (slots === 1) {
      widths.push({ width: remaining, special: !KITCHEN_STANDARD_WIDTHS.includes(remaining) });
      break;
    }
    const minRest = (slots - 1) * 200;
    const maxRest = (slots - 1) * 1200;
    const target = remaining / slots;
    const options = KITCHEN_STANDARD_WIDTHS
      .filter(width => width <= remaining - minRest && width >= remaining - maxRest)
      .sort((a, b) => Math.abs(a - target) - Math.abs(b - target));
    const next = options[0] || Math.max(200, Math.min(1200, Math.round(target / 50) * 50));
    widths.push({ width: next, special: !KITCHEN_STANDARD_WIDTHS.includes(next) });
    remaining -= next;
  }
  return widths;
}

function recommendKitchenWidthsByCount(totalWidth, count) {
  const total = Math.max(0, Math.round(Number(totalWidth || 0)));
  const slotsCount = Math.max(0, Number(count || 0));
  if (!total || !slotsCount) return recommendStandardWidths(total);
  let remaining = total;
  const widths = [];
  for (let slots = slotsCount; slots > 0; slots -= 1) {
    if (slots === 1) {
      widths.push({ width: remaining, special: !KITCHEN_STANDARD_WIDTHS.includes(remaining) });
      break;
    }
    const minRest = (slots - 1) * 200;
    const maxRest = (slots - 1) * 1200;
    const target = remaining / slots;
    const options = KITCHEN_STANDARD_WIDTHS
      .filter(width => width <= remaining - minRest && width >= remaining - maxRest)
      .sort((a, b) => Math.abs(a - target) - Math.abs(b - target));
    const next = options[0] || Math.max(200, Math.min(1200, Math.round(target / 50) * 50));
    widths.push({ width: next, special: !KITCHEN_STANDARD_WIDTHS.includes(next) });
    remaining -= next;
  }
  return widths;
}

function makeRecommendedKitchenModules(layout, form, wallId = layout.wallView || "principal") {
  const wall = getKitchenWallSpec(layout, wallId);
  const totalWidth = Math.max(200, Number(wall.width || form.furniture?.width || 3000));
  const roomHeight = Math.max(900, Number(wall.height || form.furniture?.height || KITCHEN_ROOM_HEIGHT));
  if (wallId === "island") {
    return makeRecommendedRun("bajoMesada", totalWidth, 0, form, 0, layout.plannerBaseCount, roomHeight, wallId)
      .map(module => ({
        ...module,
        name: module.name.replace("Bajo mesada", "Modulo isla"),
        zone: "island",
        depth: Number(wall.depth || module.depth || 800),
        visibleLeft: module.x === 0,
        visibleRight: Number(module.x || 0) + Number(module.width || 0) >= totalWidth
      }));
  }
  const modules = [];
  const joinsWalls = ["l", "paredes"].includes(layout.mode);
  const baseRun = joinsWalls ? blindCornerRun(layout, wallId, "base", KITCHEN_MODULE_PRESETS.bajoMesada.depth) : { start: 0, end: totalWidth };
  const upperRun = joinsWalls ? blindCornerRun(layout, wallId, "upper", KITCHEN_MODULE_PRESETS.alacena.depth) : { start: 0, end: totalWidth };
  for (const [type, run] of [["bajoMesada", baseRun], ["alacena", upperRun]]) {
    if (!run.corner) continue;
    const spec = KITCHEN_MODELS.find(item => item.id === run.corner.modelId);
    const module = makeKitchenModule(type, modules.length, form);
    modules.push({ ...module, ...run.corner, name: spec.label, wallId, doorCount: 1, shelves: 1,
      y: defaultKitchenModuleY(type, module.height, roomHeight) });
  }
  let occupiedTallWidth = Math.max(baseRun.start, upperRun.start);
  const initialTallStart = occupiedTallWidth;
  const tallEnd = Math.min(baseRun.end, upperRun.end);
  const tallPlan = [
    ["despensero", Number(layout.plannerPantryCount || 0) || (layout.plannerPantry ? 1 : 0)],
    ["escobero", Number(layout.plannerEscoberoCount || 0) || (layout.plannerEscobero ? 1 : 0)],
    ["armario", Number(layout.plannerArmarioCount || 0)],
    ["portaHorno", Number(layout.plannerOvenCount || 0)]
  ];

  tallPlan.forEach(([type, count]) => {
    for (let index = 0; index < count; index += 1) {
      const module = makeKitchenModule(type, modules.length, form);
      const availableWidth = tallEnd - occupiedTallWidth;
      if (availableWidth < 200) break;
      const width = Math.min(Number(module.width || 600), availableWidth);
      modules.push({
        ...module,
        name: `${KITCHEN_MODULE_PRESETS[type].title} ${index + 1}`,
        wallId,
        width,
        x: occupiedTallWidth,
        y: defaultKitchenModuleY(type, module.height, roomHeight),
        visibleLeft: occupiedTallWidth === 0,
        visibleRight: false
      });
      occupiedTallWidth += width;
    }
  });

  const startFor = run => occupiedTallWidth > initialTallStart ? occupiedTallWidth : run.start;
  const baseStart = startFor(baseRun), upperStart = startFor(upperRun);
  if (layout.plannerBase && baseRun.end - baseStart >= 150) {
    modules.push(...makeRecommendedRun("bajoMesada", baseRun.end - baseStart, baseStart, form, modules.length, layout.plannerBaseCount, roomHeight, wallId));
  }
  if (layout.plannerUpper && upperRun.end - upperStart >= 150) {
    modules.push(...makeRecommendedRun("alacena", upperRun.end - upperStart, upperStart, form, modules.length, layout.plannerUpperCount, roomHeight, wallId));
  }

  const microwaveCount = Number(layout.plannerMicrowaveCount || 0);
  if (microwaveCount) {
    let cursor = upperStart;
    for (let index = 0; index < microwaveCount; index += 1) {
      const module = makeKitchenModule("portaMicroondas", modules.length, form);
      if (cursor + module.width > upperRun.end) break;
      modules.push({
        ...module,
        name: `Porta microondas ${index + 1}`,
        wallId,
        x: cursor,
        y: defaultKitchenModuleY("portaMicroondas", module.height, roomHeight)
      });
      cursor += module.width;
    }
  }

  if (modules.length) {
    const lastByZone = {};
    modules.forEach(module => {
      lastByZone[module.zone || KITCHEN_MODULE_PRESETS[module.type]?.zone || "base"] = module.id;
    });
    return modules.map(module => ({
      ...module,
      visibleLeft: module.x === 0 || Boolean(module.visibleLeft),
      visibleRight: lastByZone[module.zone || KITCHEN_MODULE_PRESETS[module.type]?.zone || "base"] === module.id || Boolean(module.visibleRight)
    }));
  }
  return modules;
}

function makeRecommendedRun(type, totalWidth, startX, form, startIndex = 0, count = 0, roomHeight = KITCHEN_ROOM_HEIGHT, wallId = "principal") {
  let cursor = startX;
  const libraryWidths = loadLibraryFurniture().flatMap(record => {
    const saved = record.form;
    if (saved?.selectedFurnitureType === type) return [saved.furniture?.width];
    return (saved?.kitchenLayout?.modules || []).filter(module => module.type === type && !blindCornerFront(module)).map(module => module.width);
  });
  const widths = count ? recommendKitchenWidthsByCount(totalWidth, count) :
    widestKitchenRun(totalWidth, [...KITCHEN_STANDARD_WIDTHS, ...libraryWidths])
      .map(width => ({ width, special: !KITCHEN_STANDARD_WIDTHS.includes(width) && !libraryWidths.includes(width) }));
  return widths.map((item, index) => {
    const module = makeKitchenModule(type, startIndex + index, form);
    const preset = KITCHEN_MODULE_PRESETS[type];
    const next = {
      ...module,
      name: `${preset.title} ${index + 1}${item.special ? " especial" : ""}`,
      wallId,
      width: item.width,
      doorCount: module.contentMode === "doors" && item.width > 603 ? 2 : module.doorCount,
      x: cursor,
      y: defaultKitchenModuleY(type, module.height, roomHeight),
      notes: item.special ? "Medida especial para cerrar el ancho total." : module.notes
    };
    cursor += item.width;
    return next;
  });
}

function kitchenModuleZone(module) {
  return module.zone || KITCHEN_MODULE_PRESETS[module.type]?.zone || "base";
}

function kitchenZoneStartX(modules) {
  return modules
    .filter(module => kitchenModuleZone(module) === "tall")
    .reduce((sum, module) => sum + Number(module.width || 0), 0);
}

function sortKitchenModulesForView(modules) {
  const zoneOrder = { tall: 0, base: 1, upper: 2, island: 3 };
  return [...modules].sort((a, b) => {
    const zoneDiff = (zoneOrder[kitchenModuleZone(a)] ?? 9) - (zoneOrder[kitchenModuleZone(b)] ?? 9);
    if (zoneDiff) return zoneDiff;
    return Number(a.x || 0) - Number(b.x || 0);
  });
}

function resequenceKitchenZone(modules, zone, startX = 0, roomHeight = KITCHEN_ROOM_HEIGHT) {
  let cursor = startX;
  return modules.map(module => {
    if (kitchenModuleZone(module) !== zone || zone === "island") return module;
    const next = { ...module, x: cursor, y: defaultKitchenModuleY(module.type, module.height, roomHeight) };
    cursor += Number(module.width || 0);
    return next;
  });
}

function rebuildRecommendedZone(type, totalWidth, startX, form, previousModules = [], roomHeight = KITCHEN_ROOM_HEIGHT) {
  const preset = KITCHEN_MODULE_PRESETS[type];
  const previous = [...previousModules];
  return makeRecommendedRun(type, totalWidth, startX, form, 0, 0, roomHeight).map((module, index) => ({
    ...module,
    ...(previous[index] || {}),
    id: previous[index]?.id || module.id,
    type,
    zone: preset.zone,
    name: previous[index]?.name || module.name,
    width: module.width,
    x: module.x,
    y: defaultKitchenModuleY(type, previous[index]?.height || module.height, roomHeight),
    height: previous[index]?.height || module.height,
    depth: previous[index]?.depth || module.depth,
    notes: module.notes || previous[index]?.notes || ""
  }));
}

function rebalanceKitchenModulesAfterWidthChange(modules, selectedId, width, planner, form) {
  const updated = modules.map(module => module.id === selectedId ? { ...module, width } : module);
  const selected = updated.find(module => module.id === selectedId);
  if (!selected) return updated;

  const selectedZone = kitchenModuleZone(selected);
  if (selectedZone === "tall") {
    const tall = updated.filter(module => kitchenModuleZone(module) === "tall").sort((a, b) => Number(a.x || 0) - Number(b.x || 0));
    let cursor = 0;
    const nextTall = tall.map(module => {
      const next = { ...module, x: cursor, y: defaultKitchenModuleY(module.type, module.height, planner.plannerHeight) };
      cursor += Number(module.width || 0);
      return next;
    });
    const runWidth = Math.max(0, Number(planner.plannerWidth || 0) - cursor);
    const basePrevious = updated.filter(module => kitchenModuleZone(module) === "base");
    const upperPrevious = updated.filter(module => kitchenModuleZone(module) === "upper");
    const island = updated.filter(module => kitchenModuleZone(module) === "island");
    const next = [...nextTall];
    if (basePrevious.length) next.push(...rebuildRecommendedZone("bajoMesada", runWidth, cursor, form, basePrevious, planner.plannerHeight));
    if (upperPrevious.length) next.push(...rebuildRecommendedZone("alacena", runWidth, cursor, form, upperPrevious, planner.plannerHeight));
    next.push(...island);
    return next;
  }

  if (selectedZone === "base" || selectedZone === "upper") {
    const tallWidth = kitchenZoneStartX(updated);
    const zoneModules = updated.filter(module => kitchenModuleZone(module) === selectedZone).sort((a, b) => Number(a.x || 0) - Number(b.x || 0));
    const zoneTotal = Math.max(width, Number(planner.plannerWidth || 0) - tallWidth);
    const remaining = Math.max(0, zoneTotal - width);
    const otherWidths = recommendStandardWidths(remaining);
    let otherIndex = 0;
    let cursor = tallWidth;
    const nextZone = zoneModules.map(module => {
      const moduleWidth = module.id === selectedId ? width : (otherWidths[otherIndex++]?.width || module.width);
      const next = {
        ...module,
        width: moduleWidth,
        x: cursor,
        y: defaultKitchenModuleY(module.type, module.height, planner.plannerHeight),
        notes: module.id === selectedId ? module.notes : (otherWidths[otherIndex - 1]?.special ? "Medida especial para cerrar el ancho total." : module.notes)
      };
      cursor += Number(moduleWidth || 0);
      return next;
    });
    return updated.map(module => kitchenModuleZone(module) === selectedZone ? nextZone.shift() : module);
  }

  return updated;
}

function ensureProjectIdentity(form) {
  const next = normalizeImportedForm(form);
  if (!next.projectNumber) next.projectNumber = nextProjectNumber();
  if (!next.projectName) {
    const client = [next.client?.firstName, next.client?.lastName].filter(Boolean).join(" ").trim();
    const type = FURNITURE_TYPES.find(item => item.id === next.selectedFurnitureType)?.title || "Proyecto";
    next.projectName = client ? `${type} - ${client}` : type;
  }
  next.updatedAt = new Date().toISOString();
  return next;
}

function nextProjectNumber() {
  const current = Number(localStorage.getItem(PROJECT_COUNTER_KEY) || 0) + 1;
  localStorage.setItem(PROJECT_COUNTER_KEY, String(current));
  return String(current).padStart(4, "0");
}

function loadLibraryProjects() {
  return readJsonStorage(localStorage, LIBRARY_PROJECTS_KEY, []);
}

function saveLibraryProjects(projects) {
  localStorage.setItem(LIBRARY_PROJECTS_KEY, JSON.stringify(projects || []));
}

function saveProjectToLibrary(form, summary = {}) {
  const projects = loadLibraryProjects();
  const record = {
    id: form.projectNumber,
    number: form.projectNumber,
    name: form.projectName || `Proyecto ${form.projectNumber}`,
    client: [form.client?.firstName, form.client?.lastName].filter(Boolean).join(" "),
    furnitureType: form.selectedFurnitureType,
    updatedAt: new Date().toISOString(),
    pieces: summary.materials?.totals?.pieces || 0,
    hardware: summary.materials?.totals?.hardware || 0,
    budgetTotal: summary.budget?.finalPrice || 0,
    form
  };
  const next = [record, ...projects.filter(project => project.number !== record.number)].slice(0, 100);
  saveLibraryProjects(next);
}

function loadLibraryFurniture() {
  return readJsonStorage(localStorage, LIBRARY_FURNITURE_KEY, []);
}

function wardrobeSnapshot(record) {
  return {
    name: record.name,
    placard: normalizePlacard(record.form.placard, record.form.furniture),
    furniture: record.form.furniture,
    manualNotches: record.form.manualNotches || []
  };
}

function hydrateWardrobePlacements(placements) {
  if (!Array.isArray(placements)) return [];
  const library = placements.some(item => item && !item.snapshot) ? loadLibraryFurniture() : [];
  return placements.filter(item => item?.id).map(item => {
    if (item.snapshot?.placard) return item;
    const record = library.find(entry => entry.id === item.id && entry.form?.selectedFurnitureType === "placard");
    return record ? { ...item, snapshot: wardrobeSnapshot(record) } : item;
  });
}

function saveFurnitureToLibrary(form, summary = {}) {
  if (!form.selectedFurnitureType) return;
  const furniture = loadLibraryFurniture();
  const record = {
    id: `${form.projectNumber}-${form.selectedFurnitureType}`,
    number: form.projectNumber,
    name: `${FURNITURE_TYPES.find(type => type.id === form.selectedFurnitureType)?.title || "Mueble"} - ${form.projectName || form.projectNumber}`,
    furnitureType: form.selectedFurnitureType,
    updatedAt: new Date().toISOString(),
    pieces: summary.materials?.totals?.pieces || 0,
    form
  };
  const next = [record, ...furniture.filter(item => item.id !== record.id)].slice(0, 200);
  localStorage.setItem(LIBRARY_FURNITURE_KEY, JSON.stringify(next));
}

function downloadTextFile(fileName, content, type = "text/plain") {
  const blob = new Blob([content], { type });
  downloadBlobFile(fileName, blob);
}

function downloadBlobFile(fileName, blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function loadSession() {
  try {
    const current = JSON.parse(sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY) || "null");
    if (current) return current;
    return migrateLegacySession();
  } catch {
    return null;
  }
}

function saveSession(user, keep = true) {
  const session = {
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    phone: user.phone || ""
  };
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SESSION_KEY);
  (keep ? localStorage : sessionStorage).setItem(SESSION_KEY, JSON.stringify(session));
  return session;
}

function loadUsers() {
  try {
    const current = JSON.parse(localStorage.getItem(USERS_KEY) || "[]");
    if (current.length) return current;
    return migrateLegacyUsers();
  } catch {
    return [];
  }
}

function saveUsers(users) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users || []));
}

function migrateLegacyUsers() {
  const legacy = readJsonStorage(localStorage, LEGACY_USERS_KEY, []);
  const users = legacy.map(user => ({
    email: String(user.email || "").trim().toLowerCase(),
    password: user.password || "",
    firstName: user.firstName || user.nombre || "",
    lastName: user.lastName || user.apellido || "",
    phone: user.phone || user.telefono || "",
    role: user.role || user.rol || "Usuario",
    createdAt: user.createdAt || user.fecha || new Date().toISOString(),
    migratedFrom: "imperio-v1"
  })).filter(user => user.email);

  if (users.length) saveUsers(users);
  return users;
}

function migrateLegacySession() {
  const users = loadUsers();
  const legacySession = readJsonStorage(localStorage, LEGACY_SESSION_KEY, null)
    || readJsonStorage(sessionStorage, LEGACY_SESSION_KEY, null)
    || readSupabaseStoredSession();

  if (!legacySession?.email) return null;
  const email = String(legacySession.email).trim().toLowerCase();
  const user = users.find(item => item.email === email) || {
    email,
    firstName: legacySession.firstName || legacySession.nombre || "",
    lastName: legacySession.lastName || legacySession.apellido || "",
    phone: legacySession.phone || legacySession.telefono || ""
  };
  return saveSession(user);
}

function readSupabaseStoredSession() {
  try {
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (!key || !key.startsWith("sb-") || !key.endsWith("-auth-token")) continue;
      const value = JSON.parse(localStorage.getItem(key) || "null");
      const user = value?.user || value?.currentSession?.user;
      const meta = user?.user_metadata || {};
      if (user?.email) {
        return {
          email: user.email,
          firstName: meta.nombre || meta.firstName || "",
          lastName: meta.apellido || meta.lastName || "",
          phone: meta.telefono || meta.phone || ""
        };
      }
    }
  } catch {
    return null;
  }
  return null;
}

function readJsonStorage(storage, key, fallback) {
  try {
    return JSON.parse(storage.getItem(key) || "null") ?? fallback;
  } catch {
    return fallback;
  }
}

function logout(setSession) {
  if (cloud) return cloud.auth.signOut();
  localStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(LEGACY_SESSION_KEY);
  sessionStorage.removeItem(LEGACY_SESSION_KEY);
  setSession(DEV_AUTH_BYPASS ? DEV_SESSION : null);
}

function AuthView({ onLogin }) {
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState(() => ({ email: localStorage.getItem(REMEMBER_EMAIL_KEY) || "", password: "", firstName: "", lastName: "", phone: "" }));
  const [keep, setKeep] = useState(() => localStorage.getItem(KEEP_SESSION_KEY) === "yes");
  const [remember, setRemember] = useState(() => Boolean(localStorage.getItem(REMEMBER_EMAIL_KEY)));
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState("");

  function update(key, value) {
    setForm(current => ({ ...current, [key]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setMessage("");
    const email = form.email.trim().toLowerCase();

    if (mode === "reset" && cloud) {
      if (!email || sending) return;
      setSending(true);
      try {
        const { error } = await cloud.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
        if (error) throw error;
        setMessage("Si el correo corresponde a una cuenta, vas a recibir un enlace. Revisa tambien spam.");
      } catch {
        setMessage("No se pudo solicitar el enlace. Espera un momento y volve a intentar.");
      } finally {
        setSending(false);
      }
      return;
    }

    if (!email || !form.password) {
      setMessage("Completá email y contraseña.");
      return;
    }

    if (cloud) {
      if (mode === "register" && (!form.firstName.trim() || !form.lastName.trim())) {
        setMessage("Completá nombre y apellido.");
        return;
      }
      try {
        localStorage.setItem(KEEP_SESSION_KEY, keep ? "yes" : "no");
        if (remember) localStorage.setItem(REMEMBER_EMAIL_KEY, email);
        else localStorage.removeItem(REMEMBER_EMAIL_KEY);
        const { data, error } = mode === "register"
          ? await cloud.auth.signUp({
            email, password: form.password,
            options: { data: { firstName: form.firstName.trim(), lastName: form.lastName.trim(), phone: form.phone.trim() } }
          })
          : await cloud.auth.signInWithPassword({ email, password: form.password });
        if (error) throw error;
        if (!data.session) setMessage("Revisá tu correo para confirmar la cuenta.");
      } catch (error) {
        setMessage(error.code === "invalid_credentials" || error.message === "Invalid login credentials"
          ? "Correo o contraseña incorrectos. Podes recuperar tu contraseña desde aca."
          : error.message || "No se pudo conectar con Supabase.");
      }
      return;
    }

    const users = loadUsers();
    if (mode === "register") {
      if (!form.firstName.trim() || !form.lastName.trim()) {
        setMessage("Para registrarte completá nombre y apellido.");
        return;
      }
      if (users.some(user => user.email === email)) {
        setMessage("Ese email ya está registrado. Iniciá sesión.");
        return;
      }
      const user = {
        email,
        password: form.password,
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        phone: form.phone.trim(),
        createdAt: new Date().toISOString()
      };
      saveUsers([...users, user]);
      onLogin(saveSession(user, keep));
      return;
    }

    const user = users.find(item => item.email === email && item.password === form.password);
    if (!user) {
      setMessage("Email o contraseña incorrectos.");
      return;
    }
    localStorage.setItem(KEEP_SESSION_KEY, keep ? "yes" : "no");
    if (remember) localStorage.setItem(REMEMBER_EMAIL_KEY, email);
    else localStorage.removeItem(REMEMBER_EMAIL_KEY);
    onLogin(saveSession(user, keep));
  }

  function changeMode(next) {
    setMode(next);
    update("password", "");
    setMessage("");
  }

  return (
    <main className="auth-shell">
      <section className="auth-card">
        <img src="/assets/sin-fondo.png" alt="Imperio Muebles" />
        <span className="kicker">Imperio Muebles System</span>
        <h1>{mode === "reset" ? "Recuperar contraseña" : mode === "login" ? "Iniciar sesión" : "Crear cuenta"}</h1>
        <form onSubmit={submit} className="auth-form">
          {mode === "register" ? (
            <>
              <label>Nombre<input value={form.firstName} onChange={event => update("firstName", event.target.value)} /></label>
              <label>Apellido<input value={form.lastName} onChange={event => update("lastName", event.target.value)} /></label>
              <label>Telefono<input value={form.phone} onChange={event => update("phone", event.target.value)} /></label>
            </>
          ) : null}
          <label>Email<input type="email" name="username" autoComplete="username" required value={form.email} onChange={event => update("email", event.target.value)} /></label>
          {mode !== "reset" && <label>Contraseña<input type="password" name="password" required
            autoComplete={mode === "login" ? "current-password" : "new-password"} value={form.password} onChange={event => update("password", event.target.value)} /></label>}
          {mode === "login" && <div className="auth-options">
            <ToggleControl checked={keep} onChange={setKeep}>Mantener sesión abierta</ToggleControl>
            <ToggleControl checked={remember} onChange={setRemember}>Recordar mi correo</ToggleControl>
          </div>}
          {message ? <div className="auth-message" role="status">{message}</div> : null}
          <button type="submit" disabled={sending}>{mode === "reset" ? "Enviar enlace" : mode === "login" ? "Ingresar" : "Crear cuenta"}</button>
        </form>
        {cloud && mode === "login" && <button type="button" className="link-button" onClick={() => changeMode("reset")}>Olvidé mi contraseña</button>}
        <button type="button" className="link-button" disabled={sending} onClick={() => changeMode(mode === "login" ? "register" : "login")}>
          {mode === "login" ? "Crear cuenta nueva" : "Ya tengo cuenta"}
        </button>
        {!cloud && <small>Modo local de prueba.</small>}
      </section>
    </main>
  );
}

function PasswordChangeView({ onDone }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const inputs = new FormData(event.currentTarget);
    const password = inputs.get("password");
    if (password !== inputs.get("confirm")) {
      setMessage("Las contraseñas no coinciden.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await cloud.auth.updateUser({ password });
      if (error) throw error;
      onDone();
    } catch (error) {
      setMessage(error.message || "No se pudo cambiar la contraseña.");
    } finally {
      setBusy(false);
    }
  }
  return <main className="auth-shell"><section className="auth-card">
    <h1>Nueva contraseña</h1>
    <form className="auth-form" onSubmit={submit}>
      <label>Nueva contraseña<input type="password" name="password" autoComplete="new-password" minLength={6} required /></label>
      <label>Repetir contraseña<input type="password" name="confirm" autoComplete="new-password" minLength={6} required /></label>
      {message && <div className="auth-message" role="alert">{message}</div>}
      <button type="submit" disabled={busy}>Guardar contraseña</button>
      <button type="button" className="secondary" disabled={busy} onClick={async () => {
        const { error } = await cloud.auth.signOut({ scope: "local" });
        if (error) setMessage(error.message);
        else onDone();
      }}>Cancelar</button>
    </form>
  </section></main>;
}

function NavMenu({ id, title, active = false, openMenu, setOpenMenu, children }) {
  const isOpen = openMenu === id;

  return (
    <div className={`${active ? "program-menu active" : "program-menu"} ${isOpen ? "open" : ""}`} onClick={event => event.stopPropagation()}>
      <button type="button" className="nav-button program-menu-button" onClick={() => setOpenMenu(isOpen ? null : id)} aria-expanded={isOpen}>
        {title}
      </button>
      <div className="program-menu-panel" onClick={event => {
        if (event.target.closest("button")) {
          setTimeout(() => setOpenMenu(null), 0);
        }
      }}>
        {children}
      </div>
    </div>
  );
}

function CommandToolbar({
  view,
  currentViewLabel,
  form,
  selectedFurnitureTitle,
  canUndo,
  onUndo,
  onSave,
  onSaveAs,
  onDownload,
  onSaveDownload,
  onOpenEditor,
  onGoProduction,
  onGoPlans,
  onThemeToggle,
  onHelp,
  darkTheme
}) {
  const projectNumber = form.projectNumber ? formatProjectNumber(form.projectNumber) : "sin guardar";
  const furnitureSize = [form.furniture?.width, form.furniture?.height, form.furniture?.depth].filter(Boolean).join(" x ");

  return (
    <section className="command-toolbar" aria-label="Barra de comandos">
      <div className="command-toolbar-main">
        <div className="command-context">
          <span className="command-context-label">{currentViewLabel}</span>
          <strong>Proyecto {projectNumber}</strong>
          <small>{selectedFurnitureTitle}{furnitureSize ? ` · ${furnitureSize} mm` : ""}</small>
        </div>
        <div className="command-group">
          <button type="button" onClick={onSave} title="Guardar proyecto">Guardar</button>
          <button type="button" className="secondary" onClick={onSaveAs} title="Guardar una copia">Guardar como</button>
          <button type="button" className="secondary" onClick={onUndo} disabled={!canUndo} title="Deshacer ultimo cambio">↶</button>
        </div>
        <div className="command-group">
          <button type="button" className={["placardEditor", "genericEditor"].includes(view) ? "active-command" : "ghost"} onClick={onOpenEditor}>Editor</button>
          <button type="button" className={view === "production" ? "active-command" : "ghost"} onClick={onGoProduction}>Produccion</button>
          <button type="button" className={view === "plans" ? "active-command" : "ghost"} onClick={onGoPlans}>Planos</button>
        </div>
        <div className="command-group">
          <button type="button" className="ghost" onClick={onDownload}>Descargar</button>
          <button type="button" onClick={onSaveDownload}>Guardar y descargar</button>
          {onHelp ? <button type="button" className="toolbar-icon-button" onClick={onHelp} aria-label="Ayuda de esta sección" title="Ayuda de esta sección">?</button> : null}
          <button type="button" className="toolbar-icon-button" onClick={onThemeToggle} aria-label="Cambiar tema" title={darkTheme ? "Tema oscuro" : "Tema claro"}>
            {darkTheme ? "☾" : "☼"}
          </button>
        </div>
      </div>
    </section>
  );
}

function StatusBar({ form, currentViewLabel, selectedFurnitureTitle }) {
  const projectNumber = form.projectNumber ? formatProjectNumber(form.projectNumber) : "sin guardar";
  const clientName = [form.client?.firstName, form.client?.lastName].filter(Boolean).join(" ") || "Sin cliente";
  const measures = [form.furniture?.width, form.furniture?.height, form.furniture?.depth].filter(Boolean).join(" x ");

  return (
    <footer className="status-bar" aria-label="Estado">
      <span>{currentViewLabel}</span>
      <span>Proyecto {projectNumber}</span>
      <span>{clientName}</span>
      <span>{selectedFurnitureTitle}</span>
      {measures ? <span>{measures} mm</span> : null}
    </footer>
  );
}

function Home({ onStart, onProjects, onTutorial }) {
  return (
    <>
      <section className="home-hero">
        <div className="home-copy">
          <span className="kicker">Imperio Muebles System</span>
          <h1>Del relevamiento a produccion, en un mismo lugar.</h1>
          <p>Organiza proyectos, crea muebles a medida, revisa planos y prepara materiales con un flujo claro para todo el equipo.</p>
          <div className="hero-actions">
            <button type="button" onClick={onStart}>Comenzar ficha</button>
            <button type="button" className="secondary" onClick={onProjects}>Ver proyectos</button>
            <button type="button" className="secondary" onClick={onTutorial}>Ver tutorial</button>
          </div>
        </div>
        <img className="home-visual" src="/assets/home-planos.svg" alt="Plano simple de muebles" />
      </section>

      <section className="home-features">
        <span className="kicker">Flujo de trabajo</span>
        <h2>La informacion acompaña al proyecto.</h2>
        <div className="feature-grid">
          <Feature number="01" title="Carga ordenada" text="Datos del lugar, fotos, observaciones y muebles dentro del mismo proyecto." />
          <Feature number="02" title="Produccion tecnica" text="Planos, render, materiales, optimizacion de placas y presupuesto." />
          <Feature number="03" title="Seguimiento" text="Revision, correcciones, proyectos terminados y comunicaciones internas." />
        </div>
      </section>
    </>
  );
}

function WorkBrief({ form, save, onNext, onPhotoDesign }) {
  const [photoError, setPhotoError] = useState("");
  const [savingPhotos, setSavingPhotos] = useState(false);
  const latestForm = React.useRef(form);
  latestForm.current = form;
  function update(section, key, value) {
    save({ ...form, [section]: { ...form[section], [key]: value } });
  }

  function updateEnvironment(id, key, value) {
    save({
      ...form,
      environments: form.environments.map(environment => environment.id === id ? { ...environment, [key]: value } : environment)
    });
  }

  function addEnvironment() {
    const number = form.environments.length + 1;
    save({
      ...form,
      environments: [
        ...form.environments,
        { ...EMPTY_ENVIRONMENT, id: `ambiente-${Date.now()}`, name: `Ambiente ${number}` }
      ]
    });
  }

  function removeEnvironment(id) {
    if (form.environments.length === 1) return;
    save({ ...form, environments: form.environments.filter(environment => environment.id !== id) });
  }

  function updateMeasuredGroup(group, key, patch) {
    save({
      ...form,
      [group]: {
        ...form[group],
        [key]: { ...form[group][key], ...patch }
      }
    });
  }

  return (
    <>
      <div className="page-head">
        <div>
          <span className="kicker">Relevamiento</span>
          <h2>Ficha de trabajo</h2>
          <p>Esta pantalla tiene que funcionar como la libreta de visita al cliente: clara, rapida y con espacio para anotar medidas importantes.</p>
        </div>
      </div>

      <details className="card form-section-block brief-fold" open>
        <summary>Datos del cliente</summary>
        <div className="form-grid">
          <label data-guide="brief-client">Nombre<input value={form.client.firstName} onChange={event => update("client", "firstName", event.target.value)} /></label>
          <label>Apellido<input value={form.client.lastName} onChange={event => update("client", "lastName", event.target.value)} /></label>
          <label>Telefono<input value={form.client.phone} onChange={event => update("client", "phone", event.target.value)} /></label>
          <label>Direccion<input value={form.client.address} onChange={event => update("client", "address", event.target.value)} /></label>
        </div>
      </details>

      <details className="card form-section-block brief-fold">
        <summary>Ambientes y fotos</summary>
        <div className="environment-list">
          {form.environments.map((environment, index) => (
            <article className="mini-card" key={environment.id}>
              <div className="mini-card-head">
                <strong>{environment.name || `Ambiente ${index + 1}`}</strong>
                {form.environments.length > 1 ? <button className="ghost small-button" type="button" onClick={() => removeEnvironment(environment.id)}>Quitar</button> : null}
              </div>
              <div className="form-grid">
                <label>Nombre del ambiente<input value={environment.name} onChange={event => updateEnvironment(environment.id, "name", event.target.value)} /></label>
                <label>Tipo de ambiente<input placeholder="Dormitorio, cocina, baño, living..." value={environment.type} onChange={event => updateEnvironment(environment.id, "type", event.target.value)} /></label>
                <label>Alto total<input type="number" value={environment.totalHeight} onChange={event => updateEnvironment(environment.id, "totalHeight", event.target.value)} /></label>
                <label>Ancho total<input type="number" value={environment.totalWidth} onChange={event => updateEnvironment(environment.id, "totalWidth", event.target.value)} /></label>
                <label>Profundidad disponible<input type="number" value={environment.availableDepth} onChange={event => updateEnvironment(environment.id, "availableDepth", event.target.value)} /></label>
                <label>Nivel de piso<input value={environment.floorLevel} onChange={event => updateEnvironment(environment.id, "floorLevel", event.target.value)} /></label>
                <div className="form-wide" onChange={async event => {
                    if (event.target.type !== "file") return;
                    const files = [...event.target.files].slice(0, 4);
                    const append = event.target.hasAttribute("capture");
                    event.target.value = "";
                    if (!files.length) return;
                    setPhotoError("");
                    setSavingPhotos(true);
                    try {
                      const photos = await saveSurveyPhotos(files);
                      const current = latestForm.current;
                      save({ ...current, environments: current.environments.map(item =>
                        item.id === environment.id ? { ...item, photos: append ? [...(item.photos || []), ...photos] : photos } : item
                      ) });
                    } catch {
                      setPhotoError("No se pudieron guardar las fotos en este navegador.");
                    } finally {
                      setSavingPhotos(false);
                    }
                  }}>
                  <label>Fotos del lugar<input type="file" multiple accept="image/*" disabled={savingPhotos} /></label>
                  <label>Tomar foto<input type="file" accept="image/*" capture="environment" disabled={savingPhotos} /></label>
                  <span className="helper">{environment.photos?.length ? `${environment.photos.length} foto(s) seleccionada(s)` : "Podes adjuntar fotos como referencia del lugar."}</span>
                  {photoError ? <span role="alert">{photoError}</span> : null}
                </div>
                {(environment.photos || []).length ? <details>
                  <summary>Asociar fotos a paredes</summary>
                  {(environment.photos || []).map((photo, index) => (
                    <div key={photo.id || index}>
                      <SurveyPhotoThumbnail photo={photo} />
                      {photo.id ? <label>Pared de {photo.name}
                        <select value={photo.wallId || ""} onChange={event => updateEnvironment(environment.id, "photos",
                          environment.photos.map(item => item.id === photo.id ? { ...item, wallId: event.target.value } : item)
                        )}>
                          <option value="">Sin asociar</option>
                          <option value="principal">Principal</option>
                          <option value="lateral">Lateral</option>
                        </select>
                      </label> : null}
                    </div>
                  ))}
                </details> : null}
              </div>
            </article>
          ))}
        </div>
        <button type="button" className="secondary" onClick={addEnvironment}>Agregar otro ambiente</button>
      </details>

      <MeasuredChecklist
        title="Instalaciones"
        labels={INSTALLATION_LABELS}
        values={form.installations}
        environments={form.environments}
        onChange={(key, patch) => updateMeasuredGroup("installations", key, patch)}
      />

      <MeasuredChecklist
        title="Obstáculos"
        labels={OBSTACLE_LABELS}
        values={form.obstacles}
        environments={form.environments}
        onChange={(key, patch) => updateMeasuredGroup("obstacles", key, patch)}
      />

      <details className="card form-section-block brief-fold">
        <summary>Datos adicionales del mueble</summary>
        <div className="form-grid">
          <label>Tipo de mueble<input placeholder="Placard, bajo mesada, alacena..." value={form.furniture.type} onChange={event => update("furniture", "type", event.target.value)} /></label>
          <label>Alto<input type="number" value={form.furniture.height} onChange={event => update("furniture", "height", event.target.value)} /></label>
          <label>Ancho<input type="number" value={form.furniture.width} onChange={event => update("furniture", "width", event.target.value)} /></label>
          <label>Profundidad<input type="number" value={form.furniture.depth} onChange={event => update("furniture", "depth", event.target.value)} /></label>
          <label>Color<input placeholder="Blanco, combinado, color completo..." value={form.furniture.color} onChange={event => update("furniture", "color", event.target.value)} /></label>
          <label>Tipo de puertas<input placeholder="Sin puertas, corredizas, batientes..." value={form.furniture.doors} onChange={event => update("furniture", "doors", event.target.value)} /></label>
          <label>Tiradores<input placeholder="Manija, manijon, sin tirador..." value={form.furniture.handles} onChange={event => update("furniture", "handles", event.target.value)} /></label>
          <label>Interior<input placeholder="Blanco, color, combinado..." value={form.furniture.interior} onChange={event => update("furniture", "interior", event.target.value)} /></label>
          <label className="form-wide">Detalles pedidos por el cliente<textarea placeholder="Cajones, estantes, percheros, botineros, organizador, baulera, distribucion deseada..." value={form.furniture.details} onChange={event => update("furniture", "details", event.target.value)} /></label>
        </div>
      </details>

      <details className="card form-section-block brief-fold">
        <summary>Observaciones generales</summary>
        <HandleProfileControl value={form.placard?.handleProfile} onChange={handleProfile => save({
          ...form, placard: { ...form.placard, handleProfile }
        })} />
        <HandleFinishControl value={form.placard?.handleFinish} onChange={handleFinish => save({
          ...form, placard: { ...form.placard, handleFinish }
        })} />
        <textarea value={form.observations} onChange={event => save({ ...form, observations: event.target.value })} placeholder="Ejemplo: pared fuera de escuadra, cliente quiere puertas color roble, revisar toma corriente al fondo, confirmar tiradores." />
      </details>

      <details className="card form-section-block brief-fold">
        <summary>Diseñar desde una foto</summary>
        <PhotoDesign form={form} onApply={onPhotoDesign} />
      </details>
      <div className="bottom-actions">
        <button type="button" onClick={onNext}>Continuar a nuevo mueble</button>
      </div>
    </>
  );
}

function PhotoDesign({ form, onApply }) {
  const [photoId, setPhotoId] = useState("");
  const [proposals, setProposals] = useState(null);
  const [finish, setFinish] = useState(null);
  const options = (form.environments || []).flatMap(environment =>
    (environment.photos || []).filter(photo => photo.id && ["principal", "lateral"].includes(photo.wallId || "principal"))
      .map(photo => ({ photo, environment })));
  const selected = options.find(option => option.photo.id === photoId);
  const wallId = selected?.photo.wallId || "principal";
  const [side, setSide] = useState(form.kitchenLayout?.sideWallPosition || "derecha");
  useEffect(() => {
    let active = true;
    setFinish(null);
    if (photoId) loadSurveyPhoto(photoId).then(suggestPhotoFinish).then(name => {
      if (active && name) setFinish({ photoId, name });
    }).catch(() => {});
    return () => { active = false; };
  }, [photoId]);
  const recommended = finish?.photoId === photoId ? finish?.name : null;
  const [calibration, setCalibration] = useState([]);
  const [referenceWidths, setReferenceWidths] = useState(["", ""]);
  const [calibrationError, setCalibrationError] = useState("");
  const [photoZones, setPhotoZones] = useState([]);
  const [zoneStart, setZoneStart] = useState(null);
  const [zoneKind, setZoneKind] = useState("Ventana");
  const [includeUpper, setIncludeUpper] = useState(true);
  const [analysis, setAnalysis] = useState(null);
  async function analyzePhoto() {
    const id = photoId;
    setAnalysis({ id, busy: true });
    try {
      const session = await cloud?.auth.getSession();
      const token = session?.data?.session?.access_token;
      if (!token) throw new Error("Iniciá sesión para analizar la foto.");
      const bitmap = await createImageBitmap(await loadSurveyPhoto(id));
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const response = await fetch("/.netlify/functions/analyze-survey-photo", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ image: canvas.toDataURL("image/jpeg", .8) })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setAnalysis({ id, zones: data.zones });
    } catch (error) {
      setAnalysis({ id, error: error.message || "No se pudo analizar la foto." });
    }
  }
  function generate() {
    const { environment } = selected;
    if (wallId === "lateral" && calibration.length !== 4) {
      setCalibrationError("Calibrá la foto lateral con sus propias medidas.");
      return;
    }
    const [a, b, c, d] = calibration;
    const dx = a && b ? Math.abs(a.x - b.x) : 0;
    const dy = c && d ? Math.abs(c.y - d.y) : 0;
    const width = Math.round(Number(referenceWidths[0]) / dx);
    const height = Math.round(Number(referenceWidths[1]) / dy);
    setCalibrationError("");
    if (calibration.length && (!(dx >= .03 && dy >= .03) || !(width >= 300 && width <= 15000 && height >= 900 && height <= 10000))) {
      setProposals(null);
      setCalibrationError("Marcá los cuatro puntos e ingresá dos medidas válidas en milímetros.");
      return;
    }
    const wall = calibration.length ? { width, height } : { width: Number(environment.totalWidth), height: Number(environment.totalHeight) };
    const markedZones = photoZones.map(({ a, b }) => ({
      x: Math.min(a.x, b.x) * wall.width, y: Math.min(a.y, b.y) * wall.height,
      width: Math.abs(a.x - b.x) * wall.width, height: Math.abs(a.y - b.y) * wall.height,
      margin: 20, depth: Number(environment.availableDepth)
    }));
    const existing = form.selectedFurnitureType === "cocina" && form.kitchenLayout?.surveyEnvironmentId === environment.id ? form.kitchenLayout : null;
    const clearance = wallId === "lateral" && existing
      ? lateralCornerClearance(existing.modules || [], side, Number(existing.plannerWidth || environment.totalWidth), wall.width)
      : { start: 0, width: wall.width, reserve: 0 };
    const zones = [...getFurnitureSurveyZones(form, environment.id, wallId, wall).map(zone => zone.rect), ...markedZones]
      .map(zone => ({ ...zone, x: zone.x - clearance.start }));
    let cornerSide = null;
    if (wallId === "principal" && existing && existing.modules?.some(module => module.wallId === "lateral")) {
      const lateral = getKitchenWallSpec(existing, "lateral");
      const left = existing.sideWallPosition === "izquierda";
      const cornerRun = { x: left ? lateral.width - 920 : 0, y: lateral.height - 900, width: 920, height: 900 };
      const adjacent = existing.modules.filter(module => module.wallId === "lateral").map(module => ({ ...module, margin: 0 }));
      const savedZones = form.photoProposalZones?.[environment.id]?.lateral || [];
      const obstacles = [...getFurnitureSurveyZones(form, environment.id, "lateral", lateral).map(zone => zone.rect), ...savedZones];
      if (lateral.width >= 920 && lateral.height >= 900 && ![...adjacent, ...obstacles].some(zone => overlapsSurveyRect(cornerRun, zone))) {
        cornerSide = left ? "izquierda" : "derecha";
      }
    }
    setProposals(proposeBaseCabinets({ ...environment, totalWidth: clearance.width, totalHeight: wall.height }, zones, { includeUpper, includeTall: true, cornerSide, preferWide: true })
      .map(proposal => ({ ...proposal, wall, clearance: clearance.reserve, markedZones,
        modules: proposal.modules.map(module => ({ ...module, x: module.x + clearance.start })) })));
  }
  function apply(proposal) {
    const { environment } = selected;
    const current = form.selectedFurnitureType === "cocina" && form.kitchenLayout?.surveyEnvironmentId === environment.id
      ? form.kitchenLayout : DEFAULT_FORM.kitchenLayout;
    const preserved = (current.modules || []).filter(module => (module.wallId || "principal") !== wallId);
    const modules = proposal.modules.map((module, index) => ({
      ...makeKitchenModule(module.type, index + preserved.length, form), ...module, wallId
    }));
    const dimensions = wallId === "principal"
      ? { plannerWidth: proposal.wall.width, plannerHeight: proposal.wall.height }
      : { plannerSideWidth: proposal.wall.width, plannerSideHeight: proposal.wall.height };
    const mode = wallId === "lateral" || preserved.some(module => module.wallId === "lateral") ? "l" : current.mode || "lineal";
    const next = {
      ...form, selectedFurnitureType: "cocina",
      photoProposalZones: { ...form.photoProposalZones, [environment.id]: {
        ...form.photoProposalZones?.[environment.id], [wallId]: proposal.markedZones
      } },
      furniture: { ...form.furniture, type: "Cocina completa", width: dimensions.plannerWidth || current.plannerWidth || Number(environment.totalWidth), height: dimensions.plannerHeight || current.plannerHeight || Number(environment.totalHeight), depth: modules[0].depth },
      kitchenLayout: { ...current, ...dimensions, mode, wallView: wallId, sideWallPosition: wallId === "lateral" ? side : current.sideWallPosition,
        surveyEnvironmentId: environment.id, selectedModuleId: modules[0].id, modules: [...preserved, ...modules] }
    };
    onApply(next);
  }
  return <details className="card form-section-block" onToggle={event => { if (!event.currentTarget.open) setProposals(null); }}>
    <summary>Diseñar desde una foto</summary>
    <label>Foto del ambiente<select value={photoId} onChange={event => { setPhotoId(event.target.value); setProposals(null); setCalibration([]); setReferenceWidths(["", ""]); setCalibrationError(""); setPhotoZones([]); setZoneStart(null); }}>
      <option value="">Seleccionar foto de una pared</option>
      {options.map(({ photo, environment }) => <option key={photo.id} value={photo.id}>{environment.name} · {photo.wallId || "principal"} · {photo.name}</option>)}
    </select></label>
    {!options.length && <p>Agregá una foto de la pared principal o lateral en la ficha.</p>}
    {selected && <>
      {wallId === "lateral" && <label>Ubicación de la pared lateral<select value={side} onChange={event => { setSide(event.target.value); setProposals(null); }}>
        <option value="izquierda">Izquierda</option><option value="derecha">Derecha</option>
      </select></label>}
      {wallId === "lateral" && <p role="status">Para calcular la holgura de la esquina, aceptá primero la propuesta de la pared principal.</p>}
      <div className="photo-calibration" onClick={event => {
        const img = event.currentTarget.querySelector("img");
        if (!img || event.target !== img) return;
        const rect = img.getBoundingClientRect();
        const point = { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height };
        if (calibration.length < 4) setCalibration([...calibration, point]);
        else if (!zoneStart) setZoneStart(point);
        else {
          setPhotoZones([...photoZones, { kind: zoneKind, a: zoneStart, b: point }]);
          setZoneStart(null);
        }
        setProposals(null);
      }}>
        <SurveyPhotoThumbnail photo={selected.photo} />
      </div>
      <p>Foto frontal que cubra toda la pared. Marcá dos puntos en ancho y luego dos en alto ({calibration.length}/4).</p>
      {["Ancho de referencia", "Alto de referencia"].map((label, index) => <label key={label}>{label} (mm)
        <input type="number" min="1" value={referenceWidths[index]} onChange={event => {
          setReferenceWidths(referenceWidths.map((value, i) => i === index ? event.target.value : value));
          setProposals(null);
        }} />
      </label>)}
      <button type="button" className="secondary" onClick={() => { setCalibration([]); setProposals(null); setCalibrationError(""); }}>Borrar puntos</button>
      <button type="button" className="secondary" disabled={calibration.length !== 4 || analysis?.busy} onClick={analyzePhoto}>Enviar foto a OpenAI para sugerir obstáculos</button>
      {analysis?.id === photoId && <>
        {analysis.busy && <p role="status">Analizando foto…</p>}
        {analysis.error && <p role="alert">{analysis.error}</p>}
        {analysis.zones?.length === 0 && <p>No se sugirieron obstáculos.</p>}
        {analysis.zones?.map((zone, index) => <div key={index}>
          <strong>{zone.kind}</strong>
          <span> · desde {Math.round(zone.x * 100)}% de izquierda y {Math.round(zone.y * 100)}% de arriba</span>
          <button type="button" onClick={() => {
            setPhotoZones(zones => [...zones, { kind: zone.kind, a: { x: zone.x, y: zone.y }, b: { x: zone.right, y: zone.bottom } }]);
            setAnalysis({ ...analysis, zones: analysis.zones.filter((_, i) => i !== index) });
            setProposals(null);
          }}>Confirmar</button>
          <button type="button" className="secondary" onClick={() => {
            setAnalysis({ ...analysis, zones: analysis.zones.filter((_, i) => i !== index) });
            setZoneStart(null);
          }}>Descartar y marcar a mano</button>
        </div>)}
      </>}
      {calibration.length === 4 && <label>Marcar obstáculo<select value={zoneKind} onChange={event => { setZoneKind(event.target.value); setZoneStart(null); }}>
        {["Ventana", "Escalón", "Columna", "Cambio de nivel", "Otro"].map(kind => <option key={kind}>{kind}</option>)}
      </select><span>{zoneStart ? "Marcá la esquina opuesta." : "Marcá dos esquinas sobre la foto."}</span></label>}
      {photoZones.map((zone, index) => <button type="button" key={index} className="secondary" onClick={() => {
        setPhotoZones(photoZones.filter((_, i) => i !== index)); setProposals(null);
      }}>Quitar {zone.kind} {index + 1}</button>)}
      {calibrationError && <p role="alert">{calibrationError}</p>}
      <label><input type="checkbox" checked={includeUpper} onChange={event => {
        setIncludeUpper(event.target.checked); setProposals(null);
      }} /> Incluir alacenas donde haya espacio</label>
      <button type="button" onClick={generate}>Proponer módulos</button>
    </>}
    {proposals?.length === 0 && <p role="status">No se encontró una distribución. Revisá ancho, alto, profundidad disponible e instalaciones relevadas.</p>}
    {selected && proposals && [...proposals].sort((a, b) =>
      Number(b.name === recommended) - Number(a.name === recommended)).map(proposal => <article key={proposal.name}>
      <h3><span aria-hidden="true" style={{ background: proposal.swatch, display: "inline-block", width: 16, height: 16 }} /> {proposal.name}</h3>
      {proposal.clearance > 0 && <p>Esquina libre: {proposal.clearance} mm. No se modifican los muebles de la pared principal.</p>}
      <p>{proposal.color} · Interior blanco · {proposal.modules.map(module => `${KITCHEN_MODULE_PRESETS[module.type]?.title || module.type} de ${module.width} mm ${module.contentMode === "drawers" ? "con cajones" : module.contentMode === "open" ? "abierto" : "con puertas"}`).join(" + ")}</p>
      {proposal.name === recommended && <p>Acabado sugerido por la luminosidad de la foto. El tono puede variar según la iluminación.</p>}
      <p>Las placas se distribuyen según el relevamiento. Revisá los accesos del fondo antes de fabricar.</p>
      <button type="button" onClick={() => apply(proposal)}>Abrir en el editor</button>
    </article>)}
  </details>;
}

function NewFurniture({ form, save, openEditor }) {
  const complementary = ["sobreArmario", "sobreDespensero", "repisa"];
  const [showComplementary, setShowComplementary] = useState(() => complementary.includes(form.selectedFurnitureType));
  function selectType(typeId) {
    const selected = FURNITURE_TYPES.find(type => type.id === typeId);
    save({
      ...form,
      selectedFurnitureType: typeId,
      furniture: {
        ...form.furniture,
        type: selected?.title || form.furniture.type,
        width: typeId === "cocina" ? (form.furniture.width || 3000) : form.furniture.width,
        height: typeId === "cocina" ? (form.furniture.height || 2400) : form.furniture.height,
        depth: typeId === "cocina" ? (form.furniture.depth || 600) : form.furniture.depth
      },
      kitchenLayout: typeId === "cocina"
        ? {
          ...normalizeKitchenLayout(form.kitchenLayout, form),
          mode: form.kitchenLayout?.mode || "lineal",
          plannerWidth: Number(form.furniture.width || 3000),
          plannerHeight: Number(form.furniture.height || 2400),
          selectedModuleId: "",
          modules: []
        }
        : form.kitchenLayout
    });
  }

  function updateInitialFurniture(key, value) {
    const nextFurniture = { ...form.furniture, [key]: value };
    const currentLayout = normalizeKitchenLayout(form.kitchenLayout, form);
    save({
      ...form,
      furniture: nextFurniture,
      kitchenLayout: form.selectedFurnitureType === "cocina" ? {
        ...currentLayout,
        plannerWidth: key === "width" ? Number(value || 3000) : currentLayout.plannerWidth,
        plannerHeight: key === "height" ? Number(value || 2400) : currentLayout.plannerHeight
      } : form.kitchenLayout
    });
  }

  function updateKitchenPlanner(key, value) {
    const currentLayout = normalizeKitchenLayout(form.kitchenLayout, form);
    const nextMode = key === "mode" ? value : currentLayout.mode;
    const nextWallView = (key === "mode" && value === "lineal") || (key === "includeIsland" && !value && currentLayout.wallView === "island")
      ? "principal"
      : currentLayout.wallView;
    save({
      ...form,
      selectedFurnitureType: "cocina",
      furniture: {
        ...form.furniture,
        width: key === "plannerWidth" ? value : form.furniture.width,
        height: key === "plannerHeight" ? value : form.furniture.height
      },
      kitchenLayout: {
        ...currentLayout,
        mode: nextMode,
        wallView: nextWallView,
        [key]: value,
        modules: []
      }
    });
  }

  function openSelectedEditor() {
    if (form.selectedFurnitureType !== "cocina") {
      openEditor();
      return;
    }
    const layout = normalizeKitchenLayout(form.kitchenLayout, form);
    const modules = layout.modules;
    save({
      ...form,
      selectedFurnitureType: "cocina",
      kitchenLayout: {
        ...layout,
        selectedModuleId: modules[0]?.id || "",
        modules
      }
    }, { record: false });
    openEditor();
  }

  const selectedType = FURNITURE_TYPES.find(type => type.id === form.selectedFurnitureType);
  const kitchenPlanner = normalizeKitchenLayout(form.kitchenLayout, form);

  return (
    <>
      <div className="page-head">
        <div>
          <span className="kicker">Segundo paso</span>
          <h2>Nuevo mueble</h2>
          <p>Elegi que tipo de mueble vamos a crear. Despues abrimos el editor especifico para ese tipo.</p>
        </div>
      </div>

      <section className="furniture-picker furniture-picker-compact" aria-label="Tipo de mueble">
        {FURNITURE_TYPES.filter(type => !complementary.includes(type.id)).map(type => (
          <button
            type="button"
            key={type.id}
            className={form.selectedFurnitureType === type.id ? "furniture-card selected" : "furniture-card"}
            aria-pressed={form.selectedFurnitureType === type.id}
            onClick={() => selectType(type.id)}
          >
            <FurnitureSketch type={type.id} />
            <span className="furniture-title">{type.title}</span>
          </button>
        ))}
        <button type="button" className="furniture-card" aria-expanded={showComplementary}
          aria-controls="complementary-furniture" onClick={() => setShowComplementary(value => !value)}>
          <FurnitureSketch type="repisa" />
          <span className="furniture-title">Muebles complementarios</span>
        </button>
      </section>
      {showComplementary && <div id="complementary-furniture" className="page-head-actions complementary-furniture">
        {FURNITURE_TYPES.filter(type => complementary.includes(type.id)).map(type =>
          <button key={type.id} type="button" className={form.selectedFurnitureType === type.id ? "selected" : "secondary"}
            aria-pressed={form.selectedFurnitureType === type.id} onClick={() => selectType(type.id)}>{type.title}</button>)}
      </div>}

      {form.selectedFurnitureType !== "cocina" && <details className="card form-section-block brief-fold" open>
        <summary>{selectedType ? `Datos iniciales: ${selectedType.title}` : "Datos iniciales"}</summary>
        <div className="form-grid">
          <label>Alto<input type="number" value={form.furniture.height} onChange={event => updateInitialFurniture("height", event.target.value)} /></label>
          <label>Ancho<input type="number" value={form.furniture.width} onChange={event => updateInitialFurniture("width", event.target.value)} /></label>
          <label>Profundidad<input type="number" value={form.furniture.depth} onChange={event => updateInitialFurniture("depth", event.target.value)} /></label>
          <label>Color pedido<input value={form.furniture.color} onChange={event => updateInitialFurniture("color", event.target.value)} /></label>
          <label className="form-wide">Pedido del cliente<textarea value={form.furniture.details} onChange={event => updateInitialFurniture("details", event.target.value)} placeholder="Ejemplo: un placard con tres celdas, puertas corredizas, cajones a la izquierda, perchero al centro y estantes a la derecha." /></label>
        </div>
      </details>}

      {form.selectedFurnitureType === "cocina" ? (
        <section className="card form-section-block kitchen-setup-card">
          <SectionHead
            number="04"
            title="Preparar cocina"
            text="Defini el espacio de trabajo y cuantos modulos queres que aparezcan al abrir el editor. Despues los podes mover y corregir uno por uno."
          />
          <div className="layout-mode-grid">
            <button type="button" className={kitchenPlanner.mode === "lineal" ? "selected" : "secondary"} onClick={() => updateKitchenPlanner("mode", "lineal")}>Lineal</button>
            <button type="button" className={kitchenPlanner.mode === "l" ? "selected" : "secondary"} onClick={() => updateKitchenPlanner("mode", "l")}>En L</button>
            <button type="button" className={kitchenPlanner.mode === "paredes" ? "selected" : "secondary"} onClick={() => updateKitchenPlanner("mode", "paredes")}>Varias paredes</button>
          </div>
          <div className="form-grid kitchen-planner-grid">
            <label>Ancho pared principal<input type="number" value={kitchenPlanner.plannerWidth} onChange={event => updateKitchenPlanner("plannerWidth", Number(event.target.value) || 0)} /></label>
            <label>Alto pared principal<input type="number" value={kitchenPlanner.plannerHeight} onChange={event => updateKitchenPlanner("plannerHeight", Number(event.target.value) || 0)} /></label>
            {kitchenPlanner.mode === "l" || kitchenPlanner.mode === "paredes" ? (
              <>
                <label>Ancho pared lateral<input type="number" value={kitchenPlanner.plannerSideWidth} onChange={event => updateKitchenPlanner("plannerSideWidth", Number(event.target.value) || 0)} /></label>
                <label>Alto pared lateral<input type="number" value={kitchenPlanner.plannerSideHeight} onChange={event => updateKitchenPlanner("plannerSideHeight", Number(event.target.value) || 0)} /></label>
                <label>Pared lateral
                  <select value={kitchenPlanner.sideWallPosition} onChange={event => updateKitchenPlanner("sideWallPosition", event.target.value)}>
                    <option value="derecha">A la derecha de la principal</option>
                    <option value="izquierda">A la izquierda de la principal</option>
                  </select>
                </label>
              </>
            ) : null}
          </div>
          <div className="layout-mode-grid kitchen-planner-options">
            <button type="button" aria-pressed={kitchenPlanner.includeIsland} className={kitchenPlanner.includeIsland ? "selected" : "secondary"} onClick={() => updateKitchenPlanner("includeIsland", !kitchenPlanner.includeIsland)}>Incluir isla</button>
          </div>
          {kitchenPlanner.includeIsland ? (
            <div className="form-grid kitchen-planner-grid">
              <label>Ancho disponible para la isla<input type="number" value={islandWorkspaceWidth(kitchenPlanner)} readOnly /></label>
              <label>Alto isla<input type="number" value={kitchenPlanner.islandHeight} onChange={event => updateKitchenPlanner("islandHeight", Number(event.target.value) || 0)} /></label>
              <label>Profundidad isla<input type="number" value={kitchenPlanner.islandDepth} onChange={event => updateKitchenPlanner("islandDepth", Number(event.target.value) || 0)} /></label>
            </div>
          ) : null}
        </section>
      ) : null}

      <div className="bottom-actions">
        <button type="button" disabled={!form.selectedFurnitureType} onClick={openSelectedEditor}>Abrir editor de {selectedType?.title || "mueble"}</button>
      </div>
    </>
  );
}

function FurnitureSketch({ type }) {
  return (
    <span className={`furniture-sketch sketch-${type}`} aria-hidden="true">
      <i></i>
      <i></i>
      <i></i>
      <i></i>
    </span>
  );
}

function GenericFurnitureEditor({ form, save, onBrief, onNext, onLibrary }) {
  const selectedType = FURNITURE_TYPES.find(type => type.id === form.selectedFurnitureType);
  const isCompositionType = COMPOSITION_FURNITURE_TYPES.includes(form.selectedFurnitureType);

  function update(key, value) {
    save({
      ...form,
      furniture: {
        ...form.furniture,
        [key]: value
      }
    });
  }

  if (form.selectedFurnitureType === "libre")
    return <FreeFurnitureEditor form={form} save={save} onNext={onNext} />;
  if (isCompositionType) {
    return <KitchenCompositionEditor form={form} save={save} onBrief={onBrief} onNext={onNext} onLibrary={onLibrary} selectedType={selectedType} />;
  }

  return (
    <>
      <div className="page-head">
        <div>
          <span className="kicker">Editor</span>
          <h2>Editor {selectedType?.title || "mueble"}</h2>
          <p>Base tecnica para muebles que todavia no tienen editor visual propio. Calcula piezas, fondos, herrajes y planos simples.</p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="secondary" onClick={onBrief}>Ficha de trabajo</button>
          <button type="button" onClick={onNext}>Continuar a produccion</button>
        </div>
      </div>

      <section className="generic-editor-grid">
        <article className="card form-section-block">
          <SectionHead number="01" title="Medidas y terminacion" text="Estos valores alimentan materiales, optimizacion y planos de piezas." />
          <div className="form-grid">
            <label>Alto<input type="number" value={form.furniture.height} onChange={event => update("height", event.target.value)} /></label>
            <label>Ancho<input type="number" value={form.furniture.width} onChange={event => update("width", event.target.value)} /></label>
            <label>Profundidad<input type="number" value={form.furniture.depth} onChange={event => update("depth", event.target.value)} /></label>
            <label>Color exterior<input value={form.furniture.color} onChange={event => update("color", event.target.value)} placeholder="Blanco - Aglomerado 18mm" /></label>
            <label>Interior<input value={form.furniture.interior} onChange={event => update("interior", event.target.value)} placeholder="Blanco - Aglomerado 18mm" /></label>
            <label>Tirador<input value={form.furniture.handles} onChange={event => update("handles", event.target.value)} placeholder="Manija, manijon o push" /></label>
            <label className="form-wide">Detalle<textarea value={form.furniture.details} onChange={event => update("details", event.target.value)} placeholder="Ejemplo: con cajones, puertas, estantes, laterales vistos, zocalo, etc." /></label>
          </div>
        </article>

        <article className="card library-card">
          <span className="kicker">Siguiente mejora</span>
          <h3>Editor conjunto</h3>
          <p>Para cocinas completas conviene una vista de composicion: cada bajo, alacena, despensero o escobero como modulo movible; color por frente, laterales vistos y piezas internas.</p>
          <p>La base de calculo ya queda separada por tipo de mueble para poder conectar esa vista sin romper placard.</p>
        </article>
      </section>
      <FurnitureSurveyPreview form={form} furniture={form.furniture} />
    </>
  );
}

function LibraryView({ view, form, save, setView, user, onOpenShared, saveNotice, onDialog }) {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [catalogSearchInput, setCatalogSearchInput] = useState("");
  const [catalogSearch, setCatalogSearch] = useState("");
  const [melamineSearchInput, setMelamineSearchInput] = useState("");
  const [melamineTypeFilter, setMelamineTypeFilter] = useState("all");
  const [melamineGrainFilter, setMelamineGrainFilter] = useState("all");
  const [melamineImageFilter, setMelamineImageFilter] = useState("all");
  const [priceFavorites, setPriceFavorites] = useState(() => loadStoredPriceFavorites());
  const [customMelamineImages, setCustomMelamineImages] = useState({});
  const [expandedMelamine, setExpandedMelamine] = useState(null);
  const [melamineImageStatus, setMelamineImageStatus] = useState("");
  const [melamineRevision, setMelamineRevision] = useState(0);
  const [libraryNotice, setLibraryNotice] = useState("");
  const [selectedFurnitureIds, setSelectedFurnitureIds] = useState([]);
  const [libraryKind, setLibraryKind] = useState("all");
  const [sharedProjects, setSharedProjects] = useState([]);
  const [sharedStatus, setSharedStatus] = useState("");
  const [refreshShared, setRefreshShared] = useState(0);
  const [localRevision, setLocalRevision] = useState(0);
  const [writableCompanies, setWritableCompanies] = useState([]);
  useEffect(() => {
    setSharedProjects([]);
    if (view !== "libraryFurniture" || !cloud || !user?.id) {
      setSharedStatus(view === "libraryFurniture" ? "Solo se muestran guardados de este dispositivo." : "");
      return;
    }
    let active = true;
    const api = companyApi(cloud);
    setSharedStatus("Buscando proyectos en la nube...");
    api.memberships(user.id).then(async memberships => {
      const lists = await Promise.all(memberships.map(({ company_id }) => api.list("projects", company_id)));
      if (active) {
        setWritableCompanies(memberships.filter(member => ["owner", "editor"].includes(member.role)).map(member => member.company_id));
        setSharedProjects(lists.flat().filter(project => project.data?.form));
        setSharedStatus(memberships.length ? "" : "Esta cuenta no tiene una empresa asignada.");
      }
    }).catch(error => { if (active) setSharedStatus(`No se pudo cargar la nube: ${error.message}`); });
    return () => { active = false; };
  }, [view, user?.id, refreshShared, saveNotice]);
  const catalog = loadStoredCatalog();
  const melamineColors = React.useMemo(() => extractMelamineColors(loadStoredCatalog()), [view, melamineRevision]);
  const cloudRecords = sharedProjects.filter(project => !project.archived_at).map(project => {
    const snapshot = project.data.form;
    return { id: project.id, number: snapshot.projectNumber, name: project.name, client: [snapshot.client?.firstName, snapshot.client?.lastName].filter(Boolean).join(" "),
      furnitureType: snapshot.selectedFurnitureType, updatedAt: project.updated_at || project.created_at, form: snapshot, shared: project };
  });
  const cloudIds = new Set(sharedProjects.map(item => item.id));
  const localProjects = React.useMemo(() => loadLibraryProjects(), [localRevision, saveNotice, view]);
  const savedProjects = [...cloudRecords, ...localProjects.filter(item => !cloudIds.has(item.form?.companyProject?.id))];
  const sharedFurniture = cloudRecords.filter(item => item.furnitureType && item.furnitureType !== "cocina");
  const savedFurniture = [...sharedFurniture, ...loadLibraryFurniture().filter(item => !cloudIds.has(item.form?.companyProject?.id))];

  async function openShared(project) {
    try { await onOpenShared(project); }
    catch (error) { setSharedStatus(error.message); }
  }

  function confirmRemoveProject(item) {
    const shared = item.shared;
    onDialog({
      title: "Eliminar proyecto",
      message: shared ? `«${item.name}» dejará de aparecer en la biblioteca de toda la empresa. Sus movimientos vinculados se conservan.` :
        `«${item.name}» se quitará de este dispositivo. Los ZIP descargados no se borran.`,
      confirmLabel: "Eliminar", cancelLabel: "Cancelar", tone: "warning",
      onConfirm: async () => {
        onDialog(null);
        try {
          if (shared) {
            await companyApi(cloud).archiveProject(shared);
            setSharedProjects(current => current.map(project => project.id === shared.id
              ? { ...project, archived_at: new Date().toISOString() } : project));
          } else {
            saveLibraryProjects(loadLibraryProjects().filter(project => project.number !== item.number));
            const furniture = loadLibraryFurniture().filter(entry => entry.number !== item.number);
            localStorage.setItem(LIBRARY_FURNITURE_KEY, JSON.stringify(furniture));
            setLocalRevision(value => value + 1);
          }
          setLibraryNotice("Proyecto eliminado de la biblioteca.");
        } catch (error) {
          onDialog({ title: "No se pudo eliminar el proyecto", message: error.message });
        }
      }
    });
  }
  const visibleProjects = filterLibraryItems(savedProjects, search);
  const visibleFurniture = filterLibraryItems(savedFurniture, search);
  const visibleCatalog = searchCatalog(catalog, catalogSearch);
  const visibleMelamineColors = filterMelamineColors(melamineColors, customMelamineImages, {
    search: melamineSearchInput,
    type: melamineTypeFilter,
    grain: melamineGrainFilter,
    image: melamineImageFilter
  });

  useEffect(() => {
    loadMelamineImages().then(setCustomMelamineImages).catch(() => setCustomMelamineImages({}));
  }, []);

  function loadSavedForm(savedForm, target = "editor") {
    const normalized = normalizeImportedForm(savedForm);
    save(normalized, { record: false });
    if (target === "brief") {
      setView("brief");
      return;
    }
    if (!normalized.selectedFurnitureType) {
      setView("newFurniture");
      return;
    }
    setView(normalized.selectedFurnitureType === "placard" ? "placardEditor" : "genericEditor");
  }

  function addFurnitureToCurrentProject(savedForm) {
    const result = buildProjectWithSavedFurniture(form, [savedForm]);
    if (!result.count) {
      loadSavedForm(savedForm, "editor");
      return;
    }
    save(result.form);
    setLibraryNotice(`${result.count} mueble(s) agregado(s) al proyecto actual.`);
  }

  function addSelectedFurnitureToCurrentProject() {
    const selectedItems = savedFurniture.filter(item => selectedFurnitureIds.includes(item.id));
    const result = buildProjectWithSavedFurniture(form, selectedItems.map(item => item.form));
    if (!result.count) return;
    save(result.form);
    setSelectedFurnitureIds([]);
    setLibraryNotice(`${result.count} mueble(s) agregado(s) al proyecto actual.`);
  }

  function toggleFurnitureSelection(id) {
    setSelectedFurnitureIds(current => current.includes(id)
      ? current.filter(item => item !== id)
      : [...current, id]);
  }

  function buildProjectWithSavedFurniture(baseForm, savedForms = []) {
    let nextForm = baseForm;
    let addedCount = 0;

    savedForms.forEach((savedForm, batchIndex) => {
    const saved = normalizeImportedForm(savedForm);
    const sourceType = saved.selectedFurnitureType;
    const sourceModules = kitchenModulesFromForm(saved);
    const modulesToAdd = sourceModules.length
      ? sourceModules
      : COMPOSITION_FURNITURE_TYPES.includes(sourceType)
        ? [makeKitchenModule(sourceType, 0, saved)]
        : [];

    if (!modulesToAdd.length) {
      return;
    }

      const layout = normalizeKitchenLayout(nextForm.kitchenLayout, nextForm);
    const wallId = layout.wallView || "principal";
    const wall = getKitchenWallSpec(layout, wallId);
    const sameWallModules = layout.modules.filter(module => (module.wallId || "principal") === wallId);
    let cursor = sameWallModules.reduce((max, module) => Math.max(max, Number(module.x || 0) + Number(module.width || 0)), 0);
    const imported = modulesToAdd.map((module, index) => {
      const next = normalizeKitchenModule({
        ...module,
          id: `mod-${Date.now()}-${batchIndex}-${index}`,
        wallId,
        x: Math.min(cursor, Math.max(0, Number(wall.width || 3000) - Number(module.width || 0))),
        y: defaultKitchenModuleY(module.type, module.height, wall.height)
      }, index, saved);
      cursor += Number(next.width || 0);
      return clampKitchenModuleToWall(next, wall);
    });

      nextForm = {
        ...nextForm,
      selectedFurnitureType: "cocina",
      kitchenLayout: {
        ...layout,
        modules: sortKitchenModulesForView([...layout.modules, ...imported]),
        selectedModuleId: imported[0]?.id || layout.selectedModuleId
      }
      };
      addedCount += imported.length;
    });

    return { form: nextForm, count: addedCount };
  }

  function applyLibrarySearch() {
    setSearch(searchInput);
  }

  function applyCatalogSearch() {
    setCatalogSearch(catalogSearchInput);
  }

  function clearMelamineFilters() {
    setMelamineSearchInput("");
    setMelamineTypeFilter("all");
    setMelamineGrainFilter("all");
    setMelamineImageFilter("all");
  }

  function cycleProductPriority(product) {
    const code = product.codigo;
    const group = materialPreferenceGroup({ item: product.descripcion });
    setPriceFavorites(current => {
      const existing = current.find(item => item.codigo === code);
      const next = existing
        ? existing.rank >= 9
          ? current.filter(item => item.codigo !== code)
          : current.map(item => item.codigo === code ? { ...item, group, rank: Number(item.rank || 0) + 1 } : item)
        : [...current, { codigo: code, group, rank: 1 }];
      saveStoredPriceFavorites(next);
      return next;
    });
  }

  function clearProductPriority(code) {
    setPriceFavorites(current => {
      const next = current.filter(item => item.codigo !== code);
      saveStoredPriceFavorites(next);
      return next;
    });
  }

  function productPriority(code) {
    return priceFavorites.find(item => item.codigo === code);
  }

  async function importMelamineImageFolder(event) {
    const files = [...(event.target.files || [])].filter(file => file.type.startsWith("image/"));
    event.target.value = "";
    if (!files.length) return;
    setMelamineImageStatus("Procesando imagenes...");

    const nextImages = { ...customMelamineImages };
    let matched = 0;

    for (const file of files) {
      const color = findColorForImageFile(file, melamineColors);
      if (!color) continue;
      nextImages[color.key] = {
        ...(nextImages[color.key] || {}),
        imageUrl: await fileToReducedDataUrl(file),
        fileName: file.name,
        importedAt: new Date().toISOString()
      };
      matched += 1;
    }

    await saveMelamineImages(nextImages);
    setCustomMelamineImages(nextImages);
    setMelamineImageStatus(`Imagenes asignadas: ${matched} de ${files.length}.`);
  }

  async function importSingleMelamineImage(color, file) {
    if (!file || !file.type.startsWith("image/")) return;
    const nextImages = {
      ...customMelamineImages,
      [color.key]: {
        ...(customMelamineImages[color.key] || {}),
        imageUrl: await fileToReducedDataUrl(file),
        fileName: file.name,
        importedAt: new Date().toISOString()
      }
    };
    await saveMelamineImages(nextImages);
    setCustomMelamineImages(nextImages);
    setMelamineImageStatus(`Imagen cargada para ${color.label}.`);
  }

  async function setMelamineGrain(color, grain) {
    await updateMelamineSample(color, { grain });
  }

  async function exportMelamineLibrary() {
    try {
      const colors = mergeMelamineLibrary(readMelamineLibrary(), loadStoredCatalog().map(buildMelamineColor));
      const images = await loadMelamineImages();
      downloadTextFile("imperio-biblioteca-melaminas.json", JSON.stringify(createMelamineBackup(colors, images)), "application/json");
      setMelamineImageStatus(`Copia descargada: ${colors.length} colores.`);
    } catch {
      setMelamineImageStatus("No se pudo descargar la copia de melaminas.");
    }
  }

  async function importMelamineLibrary(event) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    try {
      const backup = JSON.parse(await file.text());
      const colors = mergeMelamineLibrary(readMelamineLibrary(), loadStoredCatalog().map(buildMelamineColor));
      const restored = restoreMelamineBackup(backup, colors, await loadMelamineImages());
      await saveMelamineImages(restored.images);
      localStorage.setItem(MELAMINE_LIBRARY_KEY, JSON.stringify(restored.colors));
      setCustomMelamineImages(restored.images);
      setMelamineRevision(value => value + 1);
      setMelamineImageStatus(`Copia importada: ${backup.colors.length} colores. Las muestras que ya tenías se conservaron.`);
    } catch (error) {
      setMelamineImageStatus(error instanceof SyntaxError ? "El archivo no contiene JSON válido." : error.message || "No se pudo importar la copia.");
    }
  }

  async function updateMelamineSample(color, patch) {
    const nextImages = {
      ...customMelamineImages,
      [color.key]: {
        ...melamineSample(color, customMelamineImages),
        ...(customMelamineImages[color.key] || {}),
        ...patch,
        updatedAt: new Date().toISOString()
      }
    };
    await saveMelamineImages(nextImages);
    setCustomMelamineImages(nextImages);
  }

  function openMelamineImage(color) {
    const custom = melamineSample(color, customMelamineImages);
    setExpandedMelamine({
      ...color,
      imageUrl: custom?.imageUrl || color.imageUrl,
      source: custom ? `Archivo local: ${custom.fileName}` : color.source
    });
  }

  return (
    <>
      <div className="page-head">
        <div>
          <span className="kicker">Biblioteca</span>
          <h2>{libraryTitle(view)}</h2>
        </div>
        <div className="page-head-actions">
          <button type="button" className={view === "libraryFurniture" ? "" : "secondary"} onClick={() => setView("libraryFurniture")}>Guardados</button>
          <button type="button" className={view === "libraryPrices" ? "" : "secondary"} onClick={() => setView("libraryPrices")}>Precios</button>
          <button type="button" className={view === "libraryColors" ? "" : "secondary"} onClick={() => setView("libraryColors")}>Colores</button>
        </div>
      </div>

      {view === "libraryFurniture" ? (
        <>
          <section className="card library-card">
            <div className="library-search-row" data-guide="furniture-search">
              <label>Buscar<input value={searchInput} onChange={event => setSearchInput(event.target.value)} onKeyDown={event => event.key === "Enter" && applyLibrarySearch()} placeholder="Numero, nombre, cliente o tipo" /></label>
              <label>Tipo<select value={libraryKind} onChange={event => setLibraryKind(event.target.value)}>
                <option value="all">Todos</option><option value="project">Proyectos</option><option value="furniture">Muebles</option>
              </select></label>
              <button type="button" className="secondary" onClick={applyLibrarySearch}>Buscar</button>
              {cloud && user?.id && <button type="button" className="secondary" onClick={() => setRefreshShared(value => value + 1)}>Actualizar nube</button>}
              <button type="button" onClick={() => setView("newFurniture")}>Crear mueble</button>
              {selectedFurnitureIds.length ? <button type="button" onClick={addSelectedFurnitureToCurrentProject}>Agregar seleccionados ({selectedFurnitureIds.length})</button> : null}
            </div>
            {libraryNotice ? <p className="library-notice">{libraryNotice}</p> : null}
            {sharedStatus && <p role="status">{sharedStatus}</p>}
          </section>

          <section className="library-grid">
            <article className="card library-card" hidden={libraryKind === "furniture"}>
              <span className="kicker">Proyectos guardados</span>
              <h3>{visibleProjects.length} proyecto(s)</h3>
              <div className="library-card-grid">
                {visibleProjects.map(project => (
                  <LibraryItemCard
                    key={project.id || project.number}
                    item={project}
                    typeLabel={project.shared ? "Proyecto · Nube" : "Proyecto · Local"}
                    onOpen={() => project.shared ? openShared(project.shared) : loadSavedForm(project.form, "brief")}
                    onRemove={!project.shared || writableCompanies.includes(project.shared.company_id) ? () => confirmRemoveProject(project) : undefined}
                  />
                ))}
                {!visibleProjects.length ? <p>No hay proyectos guardados con esa busqueda.</p> : null}
              </div>
            </article>
            <article className="card library-card" hidden={libraryKind === "project"}>
              <span className="kicker">Muebles guardados</span>
              <h3>{visibleFurniture.length} mueble(s)</h3>
              <div className="library-card-grid">
                {visibleFurniture.map(item => (
                  <LibraryItemCard
                    key={item.id}
                    item={item}
                    typeLabel={item.shared ? "Mueble · Nube" : "Mueble · Local"}
                    onOpen={() => item.shared ? openShared(item.shared) : loadSavedForm(item.form, "editor")}
                    onAddToProject={() => addFurnitureToCurrentProject(item.form)}
                    selected={selectedFurnitureIds.includes(item.id)}
                    onToggleSelect={() => toggleFurnitureSelection(item.id)}
                  />
                ))}
                {!visibleFurniture.length ? <p>No hay muebles guardados con esa busqueda.</p> : null}
              </div>
            </article>
          </section>
        </>
      ) : null}

      {view === "libraryPrices" ? (
        <section className="card library-card">
          <div className="library-search-row">
            <div>
              <span className="kicker">Catalogo cargado</span>
              <h3>{catalog.length} productos disponibles</h3>
              <p>Marca prioridad 1, 2, 3, etc. Produccion usa el primero que coincida con cada material o herraje, pero despues lo podes cambiar manualmente.</p>
            </div>
            <label>Buscar producto<input value={catalogSearchInput} onChange={event => setCatalogSearchInput(event.target.value)} onKeyDown={event => event.key === "Enter" && applyCatalogSearch()} placeholder="Ej: guia, fondo, blanco, minifix" /></label>
            <button type="button" className="secondary" onClick={applyCatalogSearch}>Buscar</button>
          </div>

          <div className="catalog-library-list">
            {visibleCatalog.map(product => (
              <CatalogProductRow
                key={product.codigo}
                product={product}
                priority={productPriority(product.codigo)}
                onCyclePriority={() => cycleProductPriority(product)}
                onClearPriority={() => clearProductPriority(product.codigo)}
              />
            ))}
            {!visibleCatalog.length ? <p>No hay productos con esa busqueda.</p> : null}
          </div>
        </section>
      ) : null}

      {view === "libraryColors" ? (
        <section className="card library-card">
          <span className="kicker">Melamina</span>
          <h3>{visibleMelamineColors.length} de {melamineColors.length} colores detectados</h3>
          <p>Se toman productos que contengan aglomerado o MDF. La veta marcada aca define si en produccion la pieza puede rotar o debe respetar orientacion.</p>
          <div className="melamine-filter-row">
            <label>Buscar color
              <input value={melamineSearchInput} onChange={event => setMelamineSearchInput(event.target.value)} placeholder="Ej: roble, blanco, mdf, grafito" />
            </label>
            <label>Tipo
              <select value={melamineTypeFilter} onChange={event => setMelamineTypeFilter(event.target.value)}>
                <option value="all">Todos</option>
                <option value="aglomerado">Aglomerado</option>
                <option value="mdf">MDF</option>
              </select>
            </label>
            <label>Veta
              <select value={melamineGrainFilter} onChange={event => setMelamineGrainFilter(event.target.value)}>
                <option value="all">Todas</option>
                <option value="yes">Con veta</option>
                <option value="no">Sin veta</option>
              </select>
            </label>
            <label>Imagen
              <select value={melamineImageFilter} onChange={event => setMelamineImageFilter(event.target.value)}>
                <option value="all">Todas</option>
                <option value="with">Con imagen</option>
                <option value="without">Sin imagen</option>
              </select>
            </label>
            <button type="button" className="secondary" onClick={clearMelamineFilters}>Limpiar</button>
          </div>
          <div className="melamine-actions">
            <label className="file-button">
              Cargar carpeta de muestras
              <input type="file" accept="image/*" multiple webkitdirectory="" onChange={importMelamineImageFolder} />
            </label>
            <button type="button" className="secondary" onClick={exportMelamineLibrary}>Descargar copia JSON</button>
            <label className="file-button">
              Restaurar copia JSON
              <input type="file" accept=".json,application/json" onChange={importMelamineLibrary} />
            </label>
            <small>{melamineImageStatus || `Mostrando ${visibleMelamineColors.length}. Los nombres de archivo deben parecerse al color: Roble Moro.jpg, Blanco Nature.png, etc.`}</small>
          </div>
          <div className="melamine-library-grid">
            {visibleMelamineColors.map(color => (
              <MelamineColorCard
                key={color.key}
                color={color}
                customImage={melamineSample(color, customMelamineImages)}
                onOpen={() => openMelamineImage(color)}
                onImportImage={file => importSingleMelamineImage(color, file)}
                onSetGrain={grain => setMelamineGrain(color, grain)}
                onSetFinish={finish => updateMelamineSample(color, { finish })}
                onArchive={() => {
                  const library = mergeMelamineLibrary(readMelamineLibrary(), catalog.map(buildMelamineColor).filter(Boolean));
                  localStorage.setItem(MELAMINE_LIBRARY_KEY, JSON.stringify(library.map(item => item.labelKey === color.labelKey
                    ? { ...item, archived: true } : item)));
                  setMelamineRevision(value => value + 1);
                  setMelamineImageStatus(`${color.label} retirado del catálogo. Se conserva su muestra para proyectos anteriores.`);
                }}
              />
            ))}
            {!visibleMelamineColors.length ? <p>No hay colores con esos filtros.</p> : null}
          </div>
          {readMelamineLibrary().some(color => color.archived) && <details className="kitchen-editor-fold">
            <summary>Colores retirados</summary>
            <div className="page-head-actions">
              {readMelamineLibrary().filter(color => color.archived).map(color => <button type="button"
                key={color.labelKey} className="secondary" onClick={() => {
                  const next = readMelamineLibrary().map(item => item.labelKey === color.labelKey ? { ...item, archived: false } : item);
                  localStorage.setItem(MELAMINE_LIBRARY_KEY, JSON.stringify(next));
                  setMelamineRevision(value => value + 1);
                }}>Restaurar {color.label}</button>)}
            </div>
          </details>}
        </section>
      ) : null}

      {expandedMelamine ? (
        <MelamineImageModal color={expandedMelamine} onClose={() => setExpandedMelamine(null)} />
      ) : null}
    </>
  );
}

function KitchenCompositionEditor({ form, save, onBrief, onNext, onLibrary, selectedType }) {
  const [renderView, setRenderView] = useState(false);
  const [islandPlacementRequest, openIslandPlacement] = useReducer(count => count + 1, 0);
  const [inspectorTab, setInspectorTab] = useState("module");
  const [resizeNeighbors, setResizeNeighbors] = useState(true);
  const [surveyEnvironment, setSurveyEnvironment] = useState(() => form.kitchenLayout?.surveyEnvironmentId || "");
  const [showInstallations, setShowInstallations] = useState(true);
  const [surveySelection, setSurveySelection] = useState(null);
  const [surveyPreview, setSurveyPreview] = useState(null);
  const surveyDrag = useRef(null);
  const [showObstacles, setShowObstacles] = useState(true);
  const [showIslandRear, setShowIslandRear] = useState(false);
  const [modelId, setModelId] = useState(KITCHEN_MODELS[0].id);
  const [draggingModule, setDraggingModule] = useState(null);
  const [dragPreview, setDragPreview] = useState(null);
  const [editorNotice, setEditorNotice] = useState("");
  const [addNotice, setAddNotice] = useState("");
  const [measureNotice, setMeasureNotice] = useState("");
  const canvasRef = React.useRef(null);
  const canvasScrollRef = React.useRef(null);
  const [mobileCanvasWidth, setMobileCanvasWidth] = useState(0);
  const [planZoom, setPlanZoom] = useState(100);
  const [showHandleTools, setShowHandleTools] = useState(false);
  useEffect(() => {
    const host = canvasScrollRef.current;
    if (!host) return undefined;
    const observer = new ResizeObserver(() => setMobileCanvasWidth(Math.max(0, host.clientWidth - 24)));
    observer.observe(host);
    return () => observer.disconnect();
  }, []);
  const planner = normalizeKitchenLayout(form.kitchenLayout, form);
  const activeWallId = planner.wallView || "principal";
  const activeWall = getKitchenWallSpec(planner, activeWallId);
  const environmentId = surveyEnvironment || form.environments?.[0]?.id;
  const surveyZones = getFurnitureSurveyZones(form, environmentId, activeWallId, activeWall);
  const activeSurvey = surveyZones.find(zone => zone.id === surveySelection);
  const allModules = sortKitchenModulesForView(kitchenModulesFromForm(form));
  const modules = allModules.filter(module => (module.wallId || "principal") === activeWallId);
  const layoutMode = planner.mode || "lineal";
  const selectedId = modules.some(module => module.id === planner.selectedModuleId)
    ? planner.selectedModuleId
    : modules[0]?.id || "";
  const selected = modules.find(module => module.id === selectedId) || modules[0];
  const bounds = kitchenCanvasBounds(modules, planner);
  const emptySpaces = kitchenEmptySpacesForWall(modules, activeWall);
  const canvasScale = (mobileCanvasWidth > 0 ? bounds.width / mobileCanvasWidth : 2.4) / (planZoom / 100);
  const surveyWarnings = modules.flatMap(module => {
    const edges = cabinetSurveyPieces(module, BOARD_THICKNESS);
    return surveyZones.flatMap(point => [
      ...(edges.some(edge => overlapsSurveyRect(edge, point.rect)) ? [`${module.name}: posible interferencia con ${point.label}`] : []),
      ...((module.contentMode === "drawers" || module.rear?.contentMode === "drawers") && overlapsSurveyRect(module, point.rect)
        ? [`${module.name}: revisá si querés mantener los cajones frente a ${point.label} o pasarlos a otro módulo.`] : [])
    ]);
  });
  const guideWarnings = modules.flatMap(module => {
    const pairedIsland = module.type === "isla" && islandAccess(module) === "both" && !(module.islandSplit && module.width >= 900);
    const frontDepth = module.type === "isla" ? pairedIsland ? Math.floor(module.depth / 2) : module.depth - BOARD_THICKNESS :
      module.rear ? Math.floor(module.depth / 2) :
      module.depth - (module.wallId === "island" && module.islandBack === "board" ? BOARD_THICKNESS : 0);
    const faces = [
      ...(module.type !== "isla" || islandAccess(module) !== "rear" ? [[module, frontDepth, "frente"]] : []),
      ...(module.rear && (module.type !== "isla" || islandAccess(module) !== "front")
        ? [[module.rear, module.type === "isla" ? frontDepth : module.depth - frontDepth, "contrafrente"]] : [])
    ];
    return faces.flatMap(([face, depth, label]) => {
      if (face.contentMode === "doors" && (module.rear || module.type === "esquinero" || Number(face.doorCount) > 2)) {
        return [`${module.name} (${label}): los apoyos de las puertas requieren revisión; no se generan bases automáticamente.`];
      }
      if (face.contentMode !== "drawers" || !(Number(face.drawerSmall) > 0 || Number(face.drawerLarge) > 0)) return [];
      if (!fittingGuideLength(depth - 50)) return [`${module.name} (${label}): la profundidad no admite una guía estándar del placard.`];
      const stack = Number(face.drawerSmall || 0) * 140 + Number(face.drawerLarge || 0) * (module.type === "bajoMesada" ? 285 : 300);
      if (!pulloutAccessory(face) && (module.type === "bajoMesada" && module.wallId !== "island"
        ? !baseDrawerLayout(face, module.height).length : stack > module.height - BOARD_THICKNESS))
        return [`${module.name} (${label}): los frentes de cajón no entran en altura.`];
      if (module.rear) return [`${module.name} (${label}): las guías de doble frente requieren definir el apoyo antes de perforar.`];
      return [];
    });
  });
  const roomDepth = Number(form.environments?.find(item => item.id === environmentId)?.availableDepth);
  const openingWarnings = findCabinetOpeningConflicts(allModules.filter(module =>
    (module.wallId !== "island" || planner.includeIsland) && (module.wallId !== "lateral" || planner.mode !== "lineal")
  ), {
    roomDepth: roomDepth > 0 ? roomDepth : Infinity,
    layout: planner
  }).filter(({ module }) => (module.wallId || "principal") === activeWallId);
  const suggestedX = selected ? suggestSurveyShift(
    selected, modules.filter(module => module.id !== selected.id),
    surveyZones.map(zone => zone.rect), activeWall.width, BOARD_THICKNESS
  ) : null;
  const suggestedShelf = selected ? suggestShelfPosition(selected, surveyZones.map(point => ({
    ...point.rect,
    downOnly: point.group === "installations" && /agua|desag/i.test(point.label),
    margin: point.group === "installations" && /agua|desag/i.test(point.label) ? Math.min(10, point.rect.margin) : point.rect.margin
  })), BOARD_THICKNESS) : null;
  const suggestedResize = selected ? suggestSurveyResize(
    selected, modules.filter(module => module.id !== selected.id),
    surveyZones.map(zone => zone.rect), activeWall.width, BOARD_THICKNESS, 200, sameResizeHardware
  ) : null;
  const selectedContentModes = selected?.type === "isla" ? (islandAccess(selected) === "rear" ? [] : ["doors", "drawers"])
    : selected ? (KITCHEN_CONTENT_MODES[selected.type] || ["doors", "open"]) : [];
  const kitchenColorOptions = getKitchenEditorColorOptions();

  function commitModules(nextModules, nextSelectedId = selectedId, options = {}) {
    const activeLayout = normalizeKitchenLayout(form.kitchenLayout, form);
    const currentWallId = activeLayout.wallView || "principal";
    const currentWall = getKitchenWallSpec(activeLayout, currentWallId);
    const oldById = new Map(activeLayout.modules.map(module => [module.id, module]));
    const placement = kitchenIslandPlacement(activeLayout, activeLayout.modules);
    const normalizedActive = sortKitchenModulesForView(nextModules)
      .map((module, index) => {
        const normalized = normalizeKitchenModule({ ...module, wallId: currentWallId }, index, form);
        const previous = oldById.get(normalized.id);
        if (normalized.floorPosition && previous) {
          const delta = normalized.x - previous.x;
          const { x, z } = normalized.floorPosition;
          const floor = kitchenFloorRect(activeLayout, normalized, placement);
          normalized.floorPosition = moveKitchenFloorRect(floor, x + (currentWallId === "lateral" ? 0 : delta),
            z + (currentWallId === "lateral" ? delta * (activeLayout.sideWallPosition === "izquierda" ? -1 : 1) : 0), placement);
        }
        return normalized;
      })
      .map(module => clampKitchenModuleToWall(module, currentWall))
      .flatMap(splitKitchenDoorModule);
    const otherModules = activeLayout.modules.filter(module => (module.wallId || "principal") !== currentWallId);
    const normalized = sortKitchenModulesForView(ensureUniqueKitchenModuleIds([...otherModules, ...normalizedActive]));
    const selectedModule = normalizedActive.find(module => module.id === nextSelectedId) || normalizedActive[0];
    save({
      ...form,
      selectedFurnitureType: form.selectedFurnitureType === "cocina" ? "cocina" : (selectedModule?.type || form.selectedFurnitureType),
      furniture: selectedModule ? {
        ...form.furniture,
        type: KITCHEN_MODULE_PRESETS[selectedModule.type]?.title || form.furniture.type,
        width: selectedModule.width,
        height: selectedModule.height,
        depth: selectedModule.depth,
        color: selectedModule.frontColor,
        interior: selectedModule.interiorColor,
        handles: selectedModule.handles,
        details: selectedModule.notes
      } : form.furniture,
      kitchenLayout: {
        ...activeLayout,
        mode: layoutMode,
        selectedModuleId: selectedModule?.id || "",
        modules: normalized
      }
    }, options);
  }

  function updateLayoutMode(mode) {
    const currentLayout = normalizeKitchenLayout(form.kitchenLayout, form);
    const nextWallView = mode === "lineal" && currentLayout.wallView === "lateral" ? "principal" : currentLayout.wallView;
    save({
      ...form,
      selectedFurnitureType: "cocina",
      kitchenLayout: {
        ...currentLayout,
        mode,
        wallView: nextWallView
      }
    });
  }

  function updatePlanner(key, value) {
    const activeLayout = normalizeKitchenLayout(form.kitchenLayout, form);
    const nextWallView = key === "includeIsland" && !value && activeLayout.wallView === "island"
      ? "principal"
      : activeLayout.wallView;
    const nextLayout = {
      ...activeLayout,
      wallView: nextWallView,
      [key]: value
    };
    const nextModules = activeLayout.modules.map(module => (
      clampKitchenModuleToWall(module, getKitchenWallSpec(nextLayout, module.wallId || "principal"))
    ));
    save({
      ...form,
      selectedFurnitureType: "cocina",
      kitchenLayout: {
        ...nextLayout,
        modules: nextModules
      }
    });
  }

  function updateActiveWallDimension(axis, value) {
    const keys = kitchenWallDimensionKeys(activeWallId);
    if (!keys[axis]) return;
    updatePlanner(keys[axis], Number(value) || 0);
  }

  function setActiveKitchenWall(wallId) {
    const nextLayout = normalizeKitchenLayout(form.kitchenLayout, form);
    const nextSelected = nextLayout.modules.find(module => (module.wallId || "principal") === wallId)?.id || "";
    save({
      ...form,
      selectedFurnitureType: "cocina",
      kitchenLayout: {
        ...nextLayout,
        wallView: wallId,
        selectedModuleId: nextSelected
      }
    });
  }

  function moveSurvey(zone, rect) {
    const position = surveyPosition(zone, rect, activeWall);
    const group = form[zone.group];
    const entry = group[zone.key];
    save({ ...form, [zone.group]: { ...group, [zone.key]: {
      ...entry, points: entry.points.map(point => point.id === zone.id ? {
        ...point, ...position, width: rect.width, height: rect.height, depth: rect.depth
      } : point)
    } } });
  }

  function surveyDragRect(event, drag) {
    const rect = { ...drag.zone.rect, x: drag.zone.rect.x + (event.clientX - drag.x) * canvasScale,
      y: drag.zone.rect.y + (event.clientY - drag.y) * canvasScale };
    return surveyRect({ ...drag.zone, ...surveyPosition(drag.zone, rect, activeWall) }, activeWall);
  }

  function updateSelected(key, value) {
    if (!selected) return;
    if (key === "width") {
      updateSelectedWidth(value);
      return;
    }
    if (key === "type") {
      const preset = KITCHEN_MODULE_PRESETS[value] || KITCHEN_MODULE_PRESETS.bajoMesada;
      commitModules(modules.map(module => module.id === selected.id ? {
        ...module,
        type: value,
        modelId: "",
        internalDivider: false,
        zone: preset.zone,
        name: preset.title,
        height: preset.height,
        depth: preset.depth,
        y: defaultKitchenModuleY(value, preset.height, activeWall.height),
        doorCount: preset.doors ? defaultDoorCountForModule(value, module.width) : 0,
        shelves: preset.shelves,
        drawerSmall: 0,
        drawerLarge: 0,
        contentMode: preset.doors ? "doors" : "open"
      } : module), selected.id);
      return;
    }
    if (key === "depth" && selected.rear && value < 400 && (selected.contentMode === "drawers" || selected.rear.contentMode === "drawers")) {
      setEditorNotice("Para usar cajones en esta isla, la profundidad total debe ser de al menos 400 mm.");
      return;
    }
    if (key === "height") {
      commitModules(modules.map(module => module.id === selected.id ? {
        ...module,
        height: value,
        y: defaultKitchenModuleY(module.type, value, activeWall.height)
      } : module), selected.id);
      return;
    }
    if (key === "drawerSmall" || key === "drawerLarge") {
      if (value > 0 && selected.rear && selected.depth < 400) {
        setEditorNotice("Para usar cajones en esta isla, la profundidad total debe ser de al menos 400 mm.");
        return;
      }
      commitModules(modules.map(module => module.id === selected.id ? {
        ...module,
        [key]: value,
        contentMode: Number(value || 0) > 0 ? "drawers" : module.contentMode,
        doorCount: Number(value || 0) > 0 ? 0 : module.doorCount
      } : module), selected.id);
      return;
    }
    if (key === "doorCount") {
      commitModules(modules.map(module => module.id === selected.id ? {
        ...module,
        doorCount: value,
        contentMode: Number(value || 0) > 0 ? "doors" : (module.contentMode === "doors" ? "open" : module.contentMode),
        drawerSmall: Number(value || 0) > 0 ? 0 : module.drawerSmall,
        drawerLarge: Number(value || 0) > 0 ? 0 : module.drawerLarge
      } : module), selected.id);
      return;
    }
    commitModules(modules.map(module => module.id === selected.id ? { ...module, [key]: value } : module), selected.id);
  }

  function updateSelectedWidth(value, dimensions = {}) {
    if (!selected) return;
    const width = Number(value);
    const height = Number(dimensions.height ?? selected.height);
    const depth = Number(dimensions.depth ?? selected.depth);
    const maxWidth = activeWallId === "island" ? planner.plannerWidth : activeWall.width;
    const folding = Boolean(foldingLiftFront(selected.type, selected));
    if (!(Number.isFinite(width) && width >= 150 && (folding || width <= maxWidth) && height > 0 && height <= activeWall.height && depth > 0)) {
      setMeasureNotice("El ancho, alto y profundidad deben ser válidos y el módulo debe entrar en la pared activa.");
      return;
    }
    const resized = { ...selected, width, height, depth, x: Math.min(selected.x, Math.max(0, maxWidth - width)),
      y: Math.min(selected.y + selected.height - height, activeWall.height - height) };
    if (selected.modelId?.startsWith("blind-") && (width !== 2 * depth + 25 || depth > 603)) {
      setMeasureNotice("Esquinero ciego: el ancho debe ser el doble de la profundidad más 25 mm. La hoja no puede superar 600 mm.");
      return;
    }
    resized.y = Math.max(0, resized.y);
    if (width !== selected.width) resized.keepManualWidth = true;
    accommodateKitchenDoorWidths(resized);
    if (!resizeNeighbors || width > maxWidth || width === selected.width || selected.wallId === "island") {
      commitModules(modules.map(module => module.id === selected.id ? resized : module), selected.id);
      setMeasureNotice("Medidas aplicadas.");
      return;
    }
    const zone = kitchenModuleZone(selected);
    const follows = module => module.id !== selected.id && module.x >= selected.x + selected.width &&
      (kitchenModuleZone(module) === zone || (zone === "tall" && module.y < selected.y + selected.height && module.y + module.height > selected.y));
    const next = modules.filter(module => module.id !== selected.id && !follows(module));
    const runs = new Map();
    for (const module of modules.filter(follows).sort((a, b) => a.x - b.x)) {
      const row = kitchenModuleZone(module);
      const cursor = runs.get(row) ?? resized.x + resized.width;
      const remaining = activeWall.width - cursor;
      if (remaining < 150) continue;
      const freed = runs.has(row) ? 0 : Math.max(0, selected.width - resized.width);
      const fitted = Math.min(remaining, 1200, module.width + freed);
      next.push(accommodateKitchenDoorWidths({ ...module, x: cursor, width: fitted,
        keepManualWidth: module.keepManualWidth || fitted !== module.width }));
      runs.set(row, cursor + fitted);
    }
    commitModules([...next, resized], selected.id);
    setMeasureNotice("Medidas aplicadas. Se reajustaron los módulos siguientes de esta pared.");
  }

  function setModuleConfiguration(kind) {
    if (!selected) return;
    if (!selectedContentModes.includes(kind)) return;
    if (kind === "drawers" && selected.rear && selected.depth < 400) {
      setEditorNotice("Para usar cajones en esta isla, la profundidad total debe ser de al menos 400 mm.");
      return;
    }
    const preset = KITCHEN_MODULE_PRESETS[selected.type] || KITCHEN_MODULE_PRESETS.bajoMesada;
    const newBaseDrawers = kind === "drawers" && selected.type === "bajoMesada" && selected.contentMode !== "drawers" &&
      !Number(selected.drawerSmall) && !Number(selected.drawerLarge);
    const next = {
      ...selected,
      contentMode: kind,
      doorCount: kind === "doors" ? defaultDoorCountForModule(selected.type, selected.width) : 0,
      drawerSmall: kind === "drawers" ? (newBaseDrawers ? 3 : Math.max(Number(selected.drawerLarge) ? 0 : 1, Number(selected.drawerSmall || 0))) : 0,
      drawerLarge: kind === "drawers" ? (newBaseDrawers ? 1 : Number(selected.drawerLarge || 0)) : 0,
      shelves: kind === "open" ? Math.max(1, Number(selected.shelves || preset.shelves || 1)) : Number(selected.shelves || 0)
    };
    commitModules(modules.map(module => module.id === selected.id ? next : module), selected.id);
  }

  function applyDrawerPreset(presetId) {
    if (!selected) return;
    const preset = KITCHEN_DRAWER_PRESETS.find(item => item.id === presetId) || KITCHEN_DRAWER_PRESETS[0];
    if (preset.mode === "drawers" && selected.rear && selected.depth < 400) {
      setEditorNotice("Para usar cajones en esta isla, la profundidad total debe ser de al menos 400 mm.");
      return;
    }
    commitModules(modules.map(module => module.id === selected.id ? {
      ...module,
      contentMode: preset.mode,
      drawerSmall: preset.small,
      drawerLarge: preset.large,
      doorCount: preset.mode === "doors" ? defaultDoorCountForModule(module.type, module.width) : 0,
      shelves: module.type === "portaHorno" ? module.shelves : preset.mode === "doors" ? Math.max(1, Number(module.shelves || 1)) : 0
    } : module), selected.id);
  }

  function reorderSelected(direction) {
    if (!selected) return;
    const zone = kitchenModuleZone(selected);
    const zoneModules = modules.filter(module => kitchenModuleZone(module) === zone).sort((a, b) => Number(a.x || 0) - Number(b.x || 0));
    const index = zoneModules.findIndex(module => module.id === selected.id);
    const swapIndex = index + direction;
    if (index < 0 || swapIndex < 0 || swapIndex >= zoneModules.length) return;
    const swapped = [...zoneModules];
    [swapped[index], swapped[swapIndex]] = [swapped[swapIndex], swapped[index]];
    const startX = zone === "base" || zone === "upper" ? kitchenZoneStartX(modules) : 0;
    const resequenced = resequenceKitchenZone(swapped, zone, startX, activeWall.height);
    commitModules(modules.map(module => kitchenModuleZone(module) === zone ? resequenced.shift() : module), selected.id);
  }

  function startModuleDrag(module, event, edge = null) {
    const canvas = canvasRef.current;
    if (!canvas || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = canvas.getBoundingClientRect();
    setDraggingModule({
      id: module.id,
      module, edge, pointerId: event.pointerId,
      clientX: event.clientX, clientY: event.clientY,
      offsetX: (event.clientX - rect.left) * canvasScale - Number(module.x || 0),
      offsetY: (event.clientY - rect.top) * canvasScale - Number(module.y || 0)
    });
  }

  useEffect(() => {
    if (!draggingModule) return undefined;

    function nextGeometry(event) {
      const canvas = canvasRef.current;
      if (!canvas || event.pointerId !== draggingModule.pointerId) return null;
      const deltaX = event.clientX - draggingModule.clientX;
      const deltaY = event.clientY - draggingModule.clientY;
      if (Math.hypot(deltaX, deltaY) < 3) return null;
      const rect = canvas.getBoundingClientRect();
      const { module, edge } = draggingModule;
      const siblings = modules.filter(item => item.id !== module.id);
      if (edge) return resizeKitchenModule(module, edge, (edge === "left" || edge === "right" ? deltaX : deltaY) * canvasScale, siblings, activeWall);
      const maxX = Math.max(0, Number(activeWall.width || bounds.width) - Number(module.width || 0));
      const maxY = Math.max(0, Number(activeWall.height || bounds.height) - Number(module.height || 0));
      const nextX = Math.min(maxX, Math.max(0, Math.round((((event.clientX - rect.left) * canvasScale) - draggingModule.offsetX) / 10) * 10));
      const nextY = Math.min(maxY, Math.max(0, Math.round((((event.clientY - rect.top) * canvasScale) - draggingModule.offsetY) / 10) * 10));
      return snapKitchenModulePosition(
        { x: nextX, y: nextY },
        module,
        siblings,
        activeWall
      );
    }

    function handlePointerMove(event) {
      if (event.pointerId === draggingModule.pointerId) setDragPreview(nextGeometry(event));
    }

    function stopDragging(event) {
      if (event.pointerId !== draggingModule.pointerId) return;
      const geometry = event.type === "pointerup" ? nextGeometry(event) : null;
      if (geometry) commitModules(modules.map(item => {
        if (item.id !== draggingModule.id) return item;
        const next = { ...item, ...geometry };
        if (draggingModule.edge && next.width !== item.width) next.keepManualWidth = true;
        if (draggingModule.edge) accommodateKitchenDoorWidths(next);
        return next;
      }), draggingModule.id);
      setDragPreview(null);
      setDraggingModule(null);
    }

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", stopDragging);
    window.addEventListener("pointercancel", stopDragging);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", stopDragging);
      window.removeEventListener("pointercancel", stopDragging);
    };
  }, [draggingModule, modules, bounds.width, bounds.height, activeWall.width, activeWall.height, canvasScale]);

  function addModule(event) {
    event.preventDefault();
    if (activeWallId === "island") return;
    const measurements = new FormData(event.currentTarget);
    const preset = KITCHEN_MODELS.find(model => model.id === modelId);
    if (!preset) { setAddNotice("Elegí un modelo para agregar."); return; }
    const { id, type, label, ...configuration } = preset;
    const baseModule = makeKitchenModule(type, modules.length, form);
    const candidate = {
      ...baseModule,
      ...configuration,
      width: Number(measurements.get("newWidth")),
      height: Number(measurements.get("newHeight")),
      depth: Number(measurements.get("newDepth")),
      modelId: id,
      name: label,
      wallId: activeWallId,
      zone: activeWallId === "island" ? "island" : (configuration.zone || baseModule.zone)
    };
    if (!(candidate.width >= 150 && candidate.height > 0 && candidate.depth > 0)) {
      setAddNotice("Ingresá ancho, alto y profundidad válidos.");
      return;
    }
    if (id.startsWith("blind-") && (candidate.width !== 2 * candidate.depth + 25 || candidate.depth > 603)) {
      setAddNotice("Esquinero ciego: el ancho debe ser el doble de la profundidad más 25 mm.");
      return;
    }
    accommodateKitchenDoorWidths(candidate);
    if (candidate.width > activeWall.width || candidate.height > activeWall.height) {
      setAddNotice(`${label} de ${candidate.width} × ${candidate.height} mm no entra en ${activeWall.label}. Cambiá las medidas o elegí otra pared.`);
      return;
    }
    const hood = id === "hood-upper" ? modules.find(module => module.id === selected?.id && module.type === "campana") : null;
    const module = { ...candidate,
      x: hood ? Math.round(hood.x + (hood.width - candidate.width) / 2) : Math.round((activeWall.width - candidate.width) / 2),
      y: hood ? hood.y - candidate.height : id === "hood" || id === "hood-upper"
        ? defaultKitchenModuleY(type, candidate.height, activeWall.height)
        : Math.round((activeWall.height - candidate.height) / 2) };
    commitModules([...modules, module], module.id);
    setAddNotice(`${label} agregado y seleccionado en ${activeWall.label}.`);
  }

  function addIsland(type = "isla") {
    const nextLayout = {
      ...normalizeKitchenLayout(form.kitchenLayout, form),
      includeIsland: true,
      wallView: "island"
    };
    const islandWall = getKitchenWallSpec(nextLayout, "island");
    const existing = allModules.filter(item => item.wallId === "island");
    const preset = KITCHEN_MODULE_PRESETS[type];
    const candidate = {
      ...makeKitchenModule(type, allModules.length, form),
      name: `${preset.title} ${existing.length + 1}`,
      wallId: "island",
      width: preset.width,
      depth: KITCHEN_MODULE_PRESETS.bajoMesada.depth,
      x: 0,
      y: defaultKitchenModuleY(type, preset.height, islandWall.height),
      zone: "island",
      visibleLeft: true,
      visibleRight: true,
      visibleTop: true
    };
    if (type === "desayunador" && existing.length) {
      const neighbor = [...existing].sort((a, b) => (b.x + b.width) - (a.x + a.width))[0];
      candidate.height = islandWall.height - neighbor.y;
      candidate.depth = neighbor.depth;
    }
    const end = Math.max(0, ...existing.map(item => item.x + item.width));
    const roomWidth = getKitchenWallSpec(nextLayout, "principal").width;
    const placement = type === "desayunador" && end + candidate.width <= roomWidth
      ? { x: end, y: Math.max(0, islandWall.height - candidate.height), width: candidate.width, height: candidate.height }
      : findKitchenModulePlacement(existing, candidate, getKitchenWallSpec(nextLayout, "island"));
    if (!placement || placement.width !== candidate.width || placement.height !== candidate.height) {
      setEditorNotice("No hay espacio para otro módulo estándar en la isla.");
      return;
    }
    const module = { ...candidate, ...placement };
    save({
      ...form,
      selectedFurnitureType: "cocina",
      kitchenLayout: {
        ...nextLayout,
        selectedModuleId: module.id,
        modules: [...allModules, module]
      }
    });
  }

  function removeSelected() {
    if (!selected) return;
    const next = modules.filter(module => module.id !== selected.id);
    commitModules(next, next[0]?.id || "");
  }

  function duplicateSelected() {
    if (!selected) return;
    const placement = findKitchenModulePlacement(modules, selected, activeWall);
    if (!placement) { setEditorNotice("No hay un espacio libre para duplicar este mueble en la vista actual."); return; }
    const copy = { ...selected, ...placement, id: crypto.randomUUID(), name: `${selected.name} (copia)` };
    commitModules([...modules, copy], copy.id);
  }

  function showEditorPanel(id) {
    const panel = document.getElementById(id);
    if (!panel) return;
    for (let node = panel; node; node = node.parentElement) {
      if (node.tagName === "DETAILS") node.open = true;
    }
    requestAnimationFrame(() => {
      panel.scrollIntoView({ block: "center", inline: "nearest" });
      panel.querySelector(":scope > summary")?.focus({ preventScroll: true });
    });
  }

  function applyEditorFinish(id, field, material) {
    save({
      ...form,
      kitchenLayout: { ...planner, modules: allModules.map(module =>
        id === "__all__" || module.id === id ? {
          ...module,
          ...(field === "all" ? { interiorColor: material, exteriorColor: material, frontColor: material }
            : field === "body" ? { interiorColor: material, exteriorColor: material } : { [field]: material }),
          ...(field === "exteriorColor" ? { frontColor: material } : {}),
          ...(module.rear && (field === "all" || field === "exteriorColor" || field === "frontColor")
            ? { rear: { ...module.rear, frontColor: material,
              ...(field === "all" ? { interiorColor: material, exteriorColor: material } : {}) } } : {})
        } : module) }
    });
  }

  function applyAllHandles(handles, handleProfile, handleFinish) {
    const patch = { handles, handleProfile, handleFinish };
    save({ ...form, furniture: { ...form.furniture, handles }, kitchenLayout: { ...planner,
      modules: allModules.map(module => ({ ...module, ...patch, ...(module.rear ? { rear: { ...module.rear, ...patch } } : {}) }))
    } });
    setEditorNotice("Tiradores aplicados a todos los muebles de la cocina.");
  }

  function clearAllModules() {
    commitModules([], "");
    setEditorNotice("Se eliminaron los modulos de esta vista.");
  }

  function moveBreakfast(side) {
    if (!selected || activeWallId !== "island") return;
    const next = moveBreakfastToIslandSide(modules, selected.id, side, planner.plannerWidth);
    if (!next) { setEditorNotice("No hay espacio para ubicar el desayunador en ese lado de la isla."); return; }
    commitModules(next, selected.id);
    setEditorNotice("");
  }

  function moveSelected(dx, dy) {
    if (!selected) return;
    const maxX = Math.max(0, Number(activeWall.width || 3000) - Number(selected.width || 0));
    const maxY = Math.max(0, Number(activeWall.height || KITCHEN_ROOM_HEIGHT) - Number(selected.height || 0));
    commitModules(modules.map(module => module.id === selected.id ? {
      ...module,
      x: Math.min(maxX, Math.max(0, Number(selected.x || 0) + dx)),
      y: Math.min(maxY, Math.max(0, Number(selected.y || 0) + dy))
    } : module), selected.id);
  }

  function alignLinear() {
    const grouped = modules.reduce((acc, module) => {
      const zone = module.zone || KITCHEN_MODULE_PRESETS[module.type]?.zone || "base";
      acc[zone] = [...(acc[zone] || []), module];
      return acc;
    }, {});
    const next = [];
    Object.entries(grouped).forEach(([zone, list]) => {
      let cursor = 0;
      list
        .sort((a, b) => Number(a.x || 0) - Number(b.x || 0))
        .forEach(module => {
          next.push({ ...module, x: cursor, y: zone === "island" ? module.y : defaultKitchenModuleY(module.type, module.height, activeWall.height) });
          cursor += Number(module.width || 0);
        });
    });
    commitModules(next, selected?.id);
  }

  return (
    <>
      <div className="page-head">
        <div>
          <span className="kicker">Editor conjunto</span>
          <h2>{form.selectedFurnitureType === "cocina" ? "Editor cocina" : `Editor ${selectedType?.title || "modulo"}`}</h2>
          <p>{form.selectedFurnitureType === "cocina" ? "Arma la cocina por paredes: bajos, alacenas, despenseros, escoberos e islas en una misma vista frontal." : "Edita el modulo como parte de una pared o como mueble individual, con medidas, contenido y colores."}</p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="secondary" onClick={onBrief}>Ficha de trabajo</button>
          <button type="button" onClick={onNext}>Continuar a produccion</button>
        </div>
      </div>
      {editorNotice ? <p className="editor-notice">{editorNotice}</p> : null}
      {kitchenCornerOverlap(planner, allModules) && <div className="editor-notice" role="alert">
        <p>Hay muebles de ambas paredes superpuestos en la esquina.</p>
      </div>}

      <div className="kitchen-toolstrip" role="group" aria-label="Herramientas del editor">
        <div role="group" aria-label="Vistas">
          <button type="button" className={!renderView ? "selected" : "secondary"} aria-pressed={!renderView}
            onClick={() => setRenderView(false)}>Plano</button>
          <button type="button" className="secondary" onClick={() => { setRenderView(false); openIslandPlacement(); }}>Planta del ambiente</button>
          <button type="button" className={renderView ? "selected" : "secondary"} data-guide="room-view"
            aria-pressed={renderView} onClick={() => setRenderView(true)}>Render</button>
        </div>
        <div role="group" aria-label="Paredes">
          {availableKitchenWallTabs(planner).map(tab => <button key={tab.id} type="button"
            className={activeWallId === tab.id ? "selected" : "secondary"} aria-pressed={activeWallId === tab.id}
            onClick={() => { setRenderView(false); setActiveKitchenWall(tab.id); }}>{tab.label}</button>)}
        </div>
        <div role="group" aria-label="Muebles">
          {activeWallId !== "island" && <button type="button" className="secondary" onClick={() => { setRenderView(false); showEditorPanel("kitchen-add-panel"); }}>Agregar mueble</button>}
          <button type="button" className="secondary" disabled={!selected} onClick={() => { setInspectorTab("module"); showEditorPanel("kitchen-properties"); }}>Editar</button>
          <button type="button" className="secondary" disabled={!selected} onClick={duplicateSelected}>Duplicar</button>
          <button type="button" className="secondary" disabled={!allModules.length} aria-expanded={showHandleTools}
            onClick={() => setShowHandleTools(value => !value)}>Tiradores de toda la cocina</button>
          <button type="button" className="secondary" data-guide="kitchen-led-tool" disabled={!selected} onClick={() => { setInspectorTab("lights"); showEditorPanel("kitchen-properties"); }}>Iluminación</button>
          <button type="button" className="secondary danger" disabled={!selected} onClick={removeSelected}>Quitar</button>
        </div>
        <div role="group" aria-label="Mesada y electrodomésticos">
          <button type="button" className="secondary" onClick={() => { setRenderView(false); showEditorPanel("kitchen-counter-panel"); }}>Mesada, bacha y anafe</button>
          {activeWallId !== "island" && <button type="button" className="secondary" onClick={() => {
            setRenderView(false); setModelId("hood"); showEditorPanel("kitchen-add-panel");
          }}>Agregar campana</button>}
        </div>
        <button type="button" className="secondary" data-guide="island-tool" onClick={() => {
          setRenderView(false);
          openIslandPlacement();
          if (allModules.some(module => module.wallId === "island")) setActiveKitchenWall("island");
          else addIsland();
        }}>{allModules.some(module => module.wallId === "island") ? "Ubicar isla en planta" : "Crear isla"}</button>
      </div>
      {showHandleTools && <KitchenHandleTools onApply={(...args) => { applyAllHandles(...args); setShowHandleTools(false); }} />}
      <section className={renderView ? "kitchen-editor-layout studio-layout is-render" : "kitchen-editor-layout studio-layout"}>
        <aside className="card kitchen-module-panel" hidden={renderView}>
          <details className="kitchen-editor-fold">
          <summary>Distribución</summary>
          <div className="layout-mode-grid">
            <button type="button" className={layoutMode === "lineal" ? "selected" : "secondary"} onClick={() => updateLayoutMode("lineal")}>Lineal</button>
            <button type="button" className={layoutMode === "l" ? "selected" : "secondary"} onClick={() => updateLayoutMode("l")}>En L</button>
            <button type="button" className={layoutMode === "paredes" ? "selected" : "secondary"} onClick={() => updateLayoutMode("paredes")}>Varias paredes</button>
          </div>

          <div className="kitchen-recommend-card">
            <span className="kicker">Medidas del ambiente</span>
            {activeWallId === "island" ? <label>Ancho disponible para la isla
              <input type="number" value={activeWall.width} readOnly />
            </label> : <label>Ancho de esta pared
              <input type="number" key={activeWall.width} defaultValue={activeWall.width} onBlur={event => {
                const width = event.target.valueAsNumber;
                if (Number.isFinite(width) && width > 0 && width !== activeWall.width) {
                  updateActiveWallDimension("width", width);
                }
                event.target.value = activeWall.width;
              }} onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} />
            </label>}
            <label>{activeWallId === "island" ? "Alto isla" : "Alto de esta pared"}
              <input type="number" value={activeWall.height} onChange={event => updateActiveWallDimension("height", event.target.value)} />
            </label>
            {activeWallId === "island" ? (
              <label>Profundidad isla
                <input type="number" value={activeWall.depth || planner.islandDepth} onChange={event => updateActiveWallDimension("depth", event.target.value)} />
              </label>
            ) : null}
            {layoutMode === "l" || layoutMode === "paredes" ? (
              <label>Pared lateral al lado
                <select value={planner.sideWallPosition} onChange={event => updatePlanner("sideWallPosition", event.target.value)}>
                  <option value="derecha">Derecha de la principal</option>
                  <option value="izquierda">Izquierda de la principal</option>
                </select>
              </label>
            ) : null}
          </div>

          </details>
          <details className="kitchen-editor-fold" id="kitchen-counter-panel">
            <summary>Mesada, bacha y anafe</summary>
            <KitchenCounterFields value={planner.counters[activeWallId]} modules={modules} island={activeWallId === "island"}
              onChange={value => updatePlanner("counters", { ...planner.counters, [activeWallId]: value })} />
          </details>
          {activeWallId !== "island" && <details className="kitchen-editor-fold" id="kitchen-add-panel" open>
          <summary data-guide="kitchen-add">Agregar muebles</summary>
          <form className="form-grid" noValidate onSubmit={addModule}>
          <label className="form-wide">Mueble para agregar
            <select value={modelId} onChange={event => { setModelId(event.target.value); setAddNotice(""); }}>
              {KITCHEN_MODELS.map(model => <option key={model.id} value={model.id}>{model.label}</option>)}
            </select>
          </label>
          <div className="form-wide kitchen-add-measures" key={modelId}>
            {[["newWidth", "Ancho", "width", 150], ["newHeight", "Alto", "height", 1], ["newDepth", "Profundidad", "depth", 1]].map(([name, label, field, min]) => {
              const model = KITCHEN_MODELS.find(item => item.id === modelId);
              return <label key={name}>{label} (mm)<input type="number" name={name} min={min} step="any" required
                defaultValue={model[field] ?? KITCHEN_MODULE_PRESETS[model.type][field]} /></label>;
            })}
          </div>
          <div className="module-add-grid">
            <button type="submit">Agregar mueble</button>
          </div>
          {addNotice && <p className="form-wide" role="status">{addNotice}</p>}
          </form>
          </details>}
          <details className="kitchen-editor-fold">
          <summary>Muebles de esta pared ({modules.length})</summary>
          <button type="button" className="ghost" onClick={alignLinear}>Ordenar por linea</button>
          <button type="button" className="secondary" onClick={onLibrary}>Agregar mueble guardado</button>
          <button type="button" className="danger subtle-danger" disabled={!modules.length} onClick={clearAllModules}>Vaciar esta pared</button>
          <ToggleControl checked={resizeNeighbors} onChange={setResizeNeighbors}>Reajustar vecinos</ToggleControl>

          <div className="module-list">
            {modules.map(module => (
              <button
                type="button"
                key={module.id}
                className={module.id === selected?.id ? "module-list-item selected" : "module-list-item"}
                onClick={() => commitModules(modules, module.id)}
              >
                <strong>{module.name}</strong>
                <small>{module.width} x {module.height} x {module.depth}</small>
              </button>
            ))}
            {!modules.length ? <p>No hay modulos en esta vista.</p> : null}
          </div>
          </details>
        </aside>

        <article className="card kitchen-workspace-card" hidden={renderView}>
          <div className="kitchen-workspace-head">
            <div>
              <span className="kicker">Vista frontal</span>
              <h3>{activeWall.label}</h3>
            </div>
            <small>{modules.length} modulo(s) - {activeWall.width} x {activeWall.height} mm</small>
            {activeWallId === "island" && modules.length > 0 ? (
              <button type="button" className="secondary" aria-pressed={showIslandRear} onClick={() => setShowIslandRear(value => !value)}>
                {showIslandRear ? "Ver frente" : "Ver contrafrente"}
              </button>
            ) : null}
          </div>
          {(activeWallId === "island" || islandPlacementRequest > 0) && <IslandPlacement layout={planner} modules={allModules} openRequest={islandPlacementRequest}
            onChange={(patch, edits = {}) => save({ ...form, kitchenLayout: { ...planner, ...patch,
              modules: allModules.map(module => edits[module.id] ? { ...module, ...edits[module.id] } : module)
            } })} />}
          {activeWallId === "island" && <div className="kitchen-toolstrip">
            <button type="button" className="secondary" onClick={() => addIsland()}>Agregar otro módulo de isla</button>
            <button type="button" className="secondary" onClick={() => addIsland("desayunador")}>Agregar desayunador</button>
            {selected?.type === "desayunador" && <>
              <button type="button" className="secondary" onClick={() => moveBreakfast("left")}>Desayunador a la izquierda</button>
              <button type="button" className="secondary" onClick={() => moveBreakfast("right")}>Desayunador a la derecha</button>
            </>}
          </div>}
          <div className="kitchen-toolstrip" role="group" aria-label="Zoom del plano">
            <button type="button" className="secondary" aria-label="Alejar plano" disabled={planZoom <= 50}
              onClick={() => setPlanZoom(value => value - 10)}>−</button>
            <output aria-label="Zoom">{planZoom}%</output>
            <button type="button" className="secondary" aria-label="Acercar plano" disabled={planZoom >= 250}
              onClick={() => setPlanZoom(value => value + 10)}>+</button>
            <button type="button" className="secondary" onClick={() => setPlanZoom(100)}>Ajustar a pantalla</button>
          </div>
          <div className="kitchen-canvas-scroll" ref={canvasScrollRef} data-fit-mobile={planZoom <= 100}>
            <div
              className={draggingModule ? "kitchen-canvas is-dragging" : "kitchen-canvas"}
              ref={canvasRef}
              style={{ width: `${bounds.width / canvasScale}px`, height: `${bounds.height / canvasScale}px` }}
            >
              <KitchenLayoutGuides mode={layoutMode} planner={planner} wall={activeWall} wallId={activeWallId} />
              <KitchenEmptySpaces spaces={activeWallId === "island" && showIslandRear
                ? emptySpaces.map(space => ({ ...space, x: activeWall.width - space.x - space.width }))
                : emptySpaces} scale={canvasScale} />
              {modules.map(module => (
                <KitchenModuleBlock
                  key={module.id}
                  module={activeWallId === "island" && showIslandRear ? {
                    ...module,
                    x: activeWall.width - module.x - module.width,
                    doorCount: 0, drawerSmall: 0, drawerLarge: 0, shelves: 0,
                    ...(islandAccess(module) !== "front" ? module.rear : {})
                  } : {
                    ...module,
                    ...(module.type === "isla" && islandAccess(module) === "rear" ? { doorCount: 0, drawerSmall: 0, drawerLarge: 0, shelves: 0 } : {}),
                    ...(draggingModule?.id === module.id ? dragPreview : {})
                  }}
                  selected={module.id === selected?.id}
                  resizable={!(activeWallId === "island" && showIslandRear)}
                  scale={canvasScale}
                  onSelect={() => {
                    setSurveySelection(null);
                    if (selected?.id !== module.id) commitModules(modules, module.id);
                    setInspectorTab("module");
                    const panel = document.getElementById("kitchen-properties");
                    if (panel) panel.open = true;
                  }}
                  onInspect={() => {
                    if (window.matchMedia("(max-width: 900px)").matches) showEditorPanel("kitchen-properties");
                  }}
                  onDragStart={activeWallId === "island" && showIslandRear ? () => {} : startModuleDrag}
                />
              ))}
              <span className="kitchen-floor-line" />
              {surveyZones.filter(point => point.group === "installations" ? showInstallations : showObstacles).map(zone => {
                const { id, group, label } = zone;
                const rect = surveyPreview?.id === id ? surveyPreview.rect : zone.rect;
                return <button type="button" key={id} className={`kitchen-survey-marker ${group}`}
                  aria-label={label} data-tooltip={label} data-tooltip-side={rect.x > activeWall.width / 2 ? "left" : "right"}
                  aria-pressed={surveySelection === id}
                  onClick={() => setSurveySelection(id)}
                  onPointerDown={event => {
                    if (event.button !== 0) return;
                    event.stopPropagation();
                    setSurveySelection(id);
                    event.currentTarget.setPointerCapture(event.pointerId);
                    surveyDrag.current = { zone, pointer: event.pointerId, x: event.clientX, y: event.clientY };
                  }}
                  onPointerMove={event => {
                    const drag = surveyDrag.current;
                    if (drag?.pointer === event.pointerId) setSurveyPreview({ id, rect: surveyDragRect(event, drag) });
                  }}
                  onPointerUp={event => {
                    const drag = surveyDrag.current;
                    if (drag?.pointer !== event.pointerId) return;
                    surveyDrag.current = null;
                    setSurveyPreview(null);
                    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 2) moveSurvey(zone, surveyDragRect(event, drag));
                  }}
                  onPointerCancel={() => { surveyDrag.current = null; setSurveyPreview(null); }}
                  style={{ left: rect.x / canvasScale, top: rect.y / canvasScale, width: rect.width / canvasScale, height: rect.height / canvasScale }} />;
              })}
              {(activeSurvey || (selected && !showIslandRear)) && <KitchenPositionDimensions
                rect={activeSurvey ? surveyPreview?.rect || activeSurvey.rect : { ...selected, ...dragPreview }}
                wall={activeWall} scale={canvasScale} />}
            </div>
          </div>
          {(activeSurvey || (selected && !showIslandRear)) && <div className="kitchen-position-fields compact-form-grid form-grid">
            <strong className="form-wide">{activeSurvey?.label || selected?.name}</strong>
            <KitchenPositionInput label="Desde la izquierda" value={activeSurvey?.rect.x ?? selected?.x}
              onChange={x => activeSurvey ? moveSurvey(activeSurvey, { ...activeSurvey.rect, x }) : updateSelected("x", x)} />
            <KitchenPositionInput label="Desde el piso" value={activeWall.height - (activeSurvey?.rect.y ?? selected.y) - (activeSurvey?.rect.height ?? selected.height)}
              onChange={floor => activeSurvey ? moveSurvey(activeSurvey, { ...activeSurvey.rect, y: activeWall.height - activeSurvey.rect.height - floor })
                : updateSelected("y", activeWall.height - selected.height - floor)} />
            {activeSurvey && [["width", "Ancho"], ["height", "Alto"], ["depth", "Saliente"]].map(([field, label]) =>
              <KitchenPositionInput key={field} label={label} value={activeSurvey.rect[field]}
                onChange={value => moveSurvey(activeSurvey, resizeSurveyRect(activeSurvey.rect, field, value, activeWall))} />)}
            {activeSurvey && surveyPreview ? <small className="form-wide">
              Desplazamiento: {Math.round(surveyPreview.rect.x - activeSurvey.rect.x)} mm horizontal,
              {" "}{Math.round(activeSurvey.rect.y - surveyPreview.rect.y)} mm vertical
            </small> : selected && dragPreview && !draggingModule?.edge ? <small className="form-wide">
              Desplazamiento: {Math.round(dragPreview.x - selected.x)} mm horizontal,
              {" "}{Math.round(selected.y - dragPreview.y)} mm vertical
            </small> : null}
          </div>}
          <div className="layout-mode-grid kitchen-planner-options">
            <label>Ambiente del relevamiento<select value={environmentId || ""} onChange={event => setSurveyEnvironment(event.target.value)}>
              {(form.environments || []).map(environment => <option key={environment.id} value={environment.id}>{environment.name}</option>)}
            </select></label>
            <button type="button" aria-pressed={showInstallations} className={showInstallations ? "selected" : "secondary"} onClick={() => setShowInstallations(value => !value)}>Instalaciones</button>
            <button type="button" aria-pressed={showObstacles} className={showObstacles ? "selected" : "secondary"} onClick={() => setShowObstacles(value => !value)}>Obstáculos</button>
          </div>
          {surveyWarnings.length ? <ul className="editor-notice">{surveyWarnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul> : null}
          {guideWarnings.length ? <ul className="editor-notice">{guideWarnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul> : null}
          {modules.filter(module => module.keepManualWidth && splitKitchenDoorModule({ ...module, keepManualWidth: false }).length > 1)
            .map(module => <p className="editor-notice" role="status" key={module.id}>
              {module.name}: el cuerpo se mantiene entero. Revisa el frente antes de fabricar: la hoja supera 600 mm.
            </p>)}
          {openingWarnings.length ? <ul className="editor-notice">{openingWarnings.map(({ module, label, obstacle }, index) =>
            <li key={index}>{module.name}: {label} puede chocar al abrir con {obstacle}.</li>
          )}</ul> : null}
          {suggestedShelf !== null ? <div className="editor-notice">
            <p>{selected.name}: mover el estante a {suggestedShelf} mm desde el borde superior.</p>
            <button type="button" className="secondary" onClick={() => updateSelected("shelfTop", suggestedShelf)}>Mover estante</button>
          </div> : null}
          {suggestedX !== null ? <div className="editor-notice">
            <p>{selected.name}: posición actual {selected.x} mm, propuesta {suggestedX} mm desde la izquierda.</p>
            <button type="button" className="secondary" onClick={() => updateSelected("x", suggestedX)}>Aplicar desplazamiento</button>
          </div> : null}
          {suggestedResize ? <div className="editor-notice">
            <strong>Ajuste de anchos sin cambiar el ancho total</strong>
            {suggestedResize.map(module => <p key={module.id}>{module.name}: {modules.find(item => item.id === module.id).width} → {module.width} mm</p>)}
            <svg role="img" aria-label="Comparación de la unión entre módulos" viewBox={`0 0 ${suggestedResize[0].width + suggestedResize[1].width} 140`} width="100%" height="70">
              {[modules.find(item => item.id === suggestedResize[0].id).width, suggestedResize[0].width].map((width, index) => (
                <g key={index}>
                  <rect x="0" y={index * 72} width="100%" height="56" fill="none" stroke="currentColor" strokeWidth="4" />
                  <line x1={width} x2={width} y1={index * 72} y2={index * 72 + 56} stroke={index ? "#1e9875" : "currentColor"} strokeWidth="8" />
                </g>
              ))}
            </svg>
            <button type="button" className="secondary" onClick={() => {
              const adjusted = new Map(suggestedResize.map(module => [module.id, module]));
              commitModules(modules.map(module => adjusted.get(module.id) || module), selected.id);
            }}>Aplicar anchos</button>
          </div> : null}
        </article>

        {renderView && <RoomModelPreview layout={{ ...planner, surveyEnvironmentId: environmentId }} modules={allModules} surveyForm={form}
          integrated onApplyFinish={applyEditorFinish} onSelectFurniture={id => {
            const module = allModules.find(item => item.id === id);
            if (!module) return;
            setInspectorTab("materials");
            save({ ...form, kitchenLayout: { ...planner, wallView: module.wallId || "principal", selectedModuleId: id } }, { record: false });
          }} />}
        <aside className="card kitchen-inspector" data-tab={inspectorTab}>
          <details className="kitchen-editor-fold" id="kitchen-properties" open>
          <summary data-guide="kitchen-dimensions">Módulo seleccionado{selected ? `: ${selected.name}` : ""}</summary>
          <div className="studio-inspector-tabs" role="group" aria-label="Propiedades del mueble">
            {[["module", "Mueble"], ["materials", "Materiales"], ["lights", "Luces"]].map(([id, label]) =>
              <button key={id} type="button" className={inspectorTab === id ? "selected" : "secondary"}
                aria-pressed={inspectorTab === id} onClick={() => setInspectorTab(id)}>{label}</button>)}
          </div>
          {selected ? (
            <>
              <div className="module-config-row">
                {selectedContentModes.map(mode => (
                  <button type="button" key={mode} aria-pressed={selected.contentMode === mode}
                    className={selected.contentMode === mode ? "selected" : "secondary"}
                    onClick={() => setModuleConfiguration(mode)}>
                    {KITCHEN_CONTENT_MODE_LABELS[mode]}
                  </button>
                ))}
              </div>
              {selected.type === "bajoMesada" && selected.contentMode === "drawers" && !pulloutAccessory(selected) && (
                <div className="drawer-preset-grid">
                  {KITCHEN_DRAWER_PRESETS.filter(preset => preset.mode === "drawers").map(preset => {
                    const active = selected.drawerSmall === preset.small && selected.drawerLarge === preset.large;
                    return <button type="button" key={preset.id} aria-pressed={active}
                      className={active ? "selected" : "secondary"} onClick={() => applyDrawerPreset(preset.id)}>
                      {preset.label}
                    </button>;
                  })}
                </div>
              )}
              {selected.type === "isla" ? (
                <div className="form-grid compact-form-grid">
                  <label>Acceso a la isla
                    <select value={islandAccess(selected)} onChange={event => {
                      const access = event.target.value;
                      commitModules(modules.map(module => module.id === selected.id ? {
                        ...module, islandAccess: access,
                        rear: module.rear || { contentMode: "doors", doorCount: 1, shelves: 1, drawerSmall: 0, drawerLarge: 0, frontColor: module.frontColor }
                      } : module), selected.id);
                    }}>
                      <option value="front">Solo de frente</option>
                      <option value="rear">Solo por detrás</option>
                      <option value="both">Ambos lados</option>
                    </select>
                  </label>
                  {islandAccess(selected) === "both" && selected.width >= 900 && <ToggleControl
                    checked={selected.islandSplit} onChange={value => updateSelected("islandSplit", value)}>Un vano por lado</ToggleControl>}
                  {islandAccess(selected) !== "front" && selected.rear ? <>
                    <label>Contenido del contrafrente
                      <select value={selected.rear.contentMode} onChange={event => {
                        const contentMode = event.target.value;
                        updateSelected("rear", { ...selected.rear, contentMode,
                          doorCount: contentMode === "doors" ? defaultDoorCountForModule("bajoMesada", selected.width) : 0,
                          drawerSmall: contentMode === "drawers" ? 1 : 0, drawerLarge: 0,
                          shelves: contentMode === "drawers" ? 0 : 1
                        });
                      }}>
                        <option value="doors">Puertas</option>
                        <option value="drawers" disabled={selected.depth < 400}>Cajones</option>
                      </select>
                    </label>
                    {Object.entries(selected.rear.contentMode === "drawers" ? { drawerSmall: "Cajones chicos atrás", drawerLarge: "Cajones grandes atrás" } : selected.rear.contentMode === "doors" ? { doorCount: "Puertas atrás", shelves: "Estantes atrás" } : { shelves: "Estantes atrás" }).map(([key, label]) => (
                      <label key={key}>{label}{key === "doorCount"
                        ? <select value={selected.rear.doorCount} onChange={event => updateSelected("rear", { ...selected.rear, doorCount: Number(event.target.value) })}><option value={1}>1</option><option value={2}>2</option></select>
                        : <input type="number" min="0" value={selected.rear[key]} onChange={event => updateSelected("rear", { ...selected.rear, [key]: Math.max(0, Math.floor(Number(event.target.value))) })} />}</label>
                    ))}
                    <KitchenColorControl label="Color contrafrente" value={selected.rear.frontColor} options={kitchenColorOptions} onChange={frontColor => updateSelected("rear", { ...selected.rear, frontColor })} />
                  </> : null}
                </div>
              ) : null}
              <div className="form-grid compact-form-grid">
                <label>Nombre<input value={selected.name} onChange={event => updateSelected("name", event.target.value)} /></label>
                {selected.type !== "isla" && <label>Tipo
                  <select value={selected.type} onChange={event => updateSelected("type", event.target.value)}>
                    {KITCHEN_MODULE_TYPES.map(type => <option key={type} value={type}>{KITCHEN_MODULE_PRESETS[type].title}</option>)}
                  </select>
                </label>}
                <KitchenMeasureControl label="Ancho" value={selected.width} options={KITCHEN_WIDTH_OPTIONS} onChange={value => updateSelected("width", value)} />
                <KitchenMeasureControl label="Alto" value={selected.height} options={KITCHEN_HEIGHT_OPTIONS[selected.type] || [selected.height]} onChange={value => updateSelected("height", value)} />
                <KitchenMeasureControl label="Profundidad" value={selected.depth} options={KITCHEN_DEPTH_OPTIONS[selected.type] || [selected.depth]} onChange={value => updateSelected("depth", value)} />
                {selected.type === "alacena" && selected.contentMode === "doors" &&
                  <label>Apertura<select value={selected.doorOpening} onChange={event => updateSelected("doorOpening", event.target.value)}>
                    <option value="swing">Batiente</option><option value="lift">Elevable simple</option><option value="folding">Elevable plegable Alce</option>
                  </select></label>}
                {selected.doorOpening === "swing" && selected.doorCount === 1 && selected.contentMode === "doors" && !blindCornerFront(selected) && !isLiftUpper(selected.type) &&
                  <label>Bisagra, mirando de frente<select value={selected.doorSwing} onChange={event => updateSelected("doorSwing", event.target.value)}>
                    <option value="left">Izquierda</option><option value="right">Derecha</option>
                  </select></label>}
                {measureNotice && <p className="form-wide" role="status">{measureNotice}</p>}
                {selected.type === "portaHorno"
                  ? <>
                    <ToggleControl checked={selected.shelves > 0} onChange={value => updateSelected("shelves", value ? 1 : 0)}>Estante superior</ToggleControl>
                    <label>Puerta superior<select value={selected.ovenUpperOpening} onChange={event => updateSelected("ovenUpperOpening", event.target.value)}>
                      <option value="lift">Elevable</option><option value="side">Batiente lateral</option>
                    </select></label>
                    {selected.ovenUpperOpening === "side" && selected.width <= 603 && <label>Bisagra superior
                      <select value={selected.ovenUpperSwing} onChange={event => updateSelected("ovenUpperSwing", event.target.value)}>
                        <option value="left">Izquierda</option><option value="right">Derecha</option>
                      </select></label>}
                  </>
                  : <label>Estantes<input type="number" value={selected.shelves} onChange={event => updateSelected("shelves", Number(event.target.value) || 0)} /></label>}
                {(["alacena", "portaMicroondas", "portaHorno"].includes(selected.type) || isLiftUpper(selected.type)) && !blindCornerFront(selected) &&
                  <label>Fondo<select value={selected.backMount} onChange={event => updateSelected("backMount", event.target.value)}>
                    <option value="nailed">Clavado</option><option value="inset">Encastrado</option>
                  </select></label>}
                {selected.type === "bajoMesada" && activeWallId !== "island" && !blindCornerFront(selected) && <>
                  <label>Parte superior<select value={selected.topConstruction} onChange={event => {
                    const topConstruction = event.target.value;
                    commitModules(modules.map(module => module.id === selected.id ? { ...module, topConstruction,
                      backMount: topConstruction === "rails" ? "nailed" : module.backMount } : module), selected.id);
                  }}><option value="rails">Dos travesaños</option><option value="full">Techo entero</option></select></label>
                  <label>Fondo<select value={selected.backMount} onChange={event => {
                    const backMount = event.target.value;
                    commitModules(modules.map(module => module.id === selected.id ? { ...module, backMount,
                      topConstruction: backMount === "inset" ? "full" : module.topConstruction } : module), selected.id);
                  }}><option value="nailed">Clavado</option><option value="inset">Encastrado (con techo entero)</option></select></label>
                </>}
                {selected.contentMode === "doors" && !foldingLiftFront(selected.type, selected) ? <label>Puertas<select value={selected.doorCount} onChange={event => updateSelected("doorCount", Number(event.target.value))}><option value={0}>Sin puertas</option><option value={1}>1</option><option value={2}>2</option></select></label> : null}
                {selected.contentMode === "drawers" && selected.modelId !== "base-hob" && !pulloutAccessory(selected) ? <label>Cajones chicos<input type="number" min="0" value={selected.drawerSmall} onChange={event => updateSelected("drawerSmall", Number(event.target.value) || 0)} /></label> : null}
                {selected.contentMode === "drawers" && selected.modelId !== "base-hob" && !pulloutAccessory(selected) ? <label>Cajones grandes<input type="number" min="0" value={selected.drawerLarge} onChange={event => updateSelected("drawerLarge", Number(event.target.value) || 0)} /></label> : null}
                {selected.modelId === "base-hob" && selected.contentMode !== "doors" && <ToggleControl checked={selected.hobCover} onChange={value => updateSelected("hobCover", value)}>Tapa de acceso al anafe</ToggleControl>}
                {selected.type === "bajoMesada" && selected.modelId !== "base-hob" && selected.contentMode === "drawers" && !pulloutAccessory(selected) && <>
                  <ToggleControl checked={selected.hiddenCutlery} onChange={value => updateSelected("hiddenCutlery", value)}>Cubiertero oculto</ToggleControl>
                  {selected.hiddenCutlery && !hiddenCutlerySlot(selected) && <p className="form-wide" role="status">El cubiertero necesita un cajon grande de al menos 230 mm y mas de 300 mm de profundidad.</p>}
                </>}
                <label>Tirador
                  <select value={selected.handles} onChange={event => updateSelected("handles", event.target.value)}>
                    <option value="manija">Manija</option>
                    <option value="manijon">Manijon</option>
                    <option value="push">Push</option>
                    <option value="none">Sin tirador</option>
                  </select>
                </label>
                {selected.handles === "manijon" && <>
                  <HandleProfileControl value={selected.handleProfile} onChange={value => updateSelected("handleProfile", value)} />
                  <HandleFinishControl value={selected.handleFinish} onChange={value => updateSelected("handleFinish", value)} />
                </>}
              </div>
              <details className="kitchen-editor-fold studio-materials" open>
                <summary>Acabados</summary>
                <div className="form-grid compact-form-grid">
                  <KitchenColorControl label="Cuerpo completo" value={selected.interiorColor} options={kitchenColorOptions}
                    onChange={value => commitModules(modules.map(module => module.id === selected.id
                      ? { ...module, interiorColor: value, exteriorColor: value } : module), selected.id)} />
                  <KitchenColorControl label="Frente" value={selected.frontColor} options={kitchenColorOptions} onChange={value => updateSelected("frontColor", value)} />
                  <KitchenColorControl label="Exterior separado" value={selected.exteriorColor} options={kitchenColorOptions} onChange={value => updateSelected("exteriorColor", value)} />
                </div>
              </details>
              <details className="kitchen-editor-fold studio-lights" id="kitchen-lighting" open>
                <summary>Iluminación LED</summary>
                <div className="form-grid compact-form-grid">
                  <LedInteriorControl value={selected.ledInterior} onChange={value => updateSelected("ledInterior", value)} />
                  {selected.ledInterior && <LedSidesControl value={selected.ledSides} onChange={value => updateSelected("ledSides", value)} />}
                  {selected.type === "alacena" && <ToggleControl checked={selected.ledUnder}
                    onChange={value => updateSelected("ledUnder", value)}>LED inferior para mesada</ToggleControl>}
                </div>
              </details>
              {(selected.type === "despensero" || (selected.type === "bajoMesada" && selected.modelId !== "base-hob" && selected.wallId !== "island")) &&
                selected.contentMode === "doors" && <div className="module-move-grid">
                <label>Cajones internos<select value={selected.internalDrawerCount} onChange={event => updateSelected("internalDrawerCount", Number(event.target.value))}>
                  <option value="0">Sin cajones</option><option value="1">1 cajon</option><option value="2">2 cajones</option><option value="3">3 cajones</option>
                </select></label>
                {selected.internalDrawerCount > 0 && <label>Posición<select value={selected.internalDrawerPosition} onChange={event => updateSelected("internalDrawerPosition", event.target.value)}>
                  <option value="bottom">Abajo de todo</option><option value="between">Entre el primer y segundo estante</option>
                </select></label>}
                {selected.internalDrawerCount > 0 && !pantryDrawerLayout(selected).length && <p role="status">No hay espacio para los cajones en esa posición.</p>}
              </div>}
              <div className="visible-side-row">
                {selected.type === "escobero" && <ToggleControl checked={selected.internalDivider} onChange={value => updateSelected("internalDivider", value)}>División interior</ToggleControl>}
                <ToggleControl checked={selected.visibleLeft} onChange={value => updateSelected("visibleLeft", value)}>Lateral izq.</ToggleControl>
                <ToggleControl checked={selected.visibleRight} onChange={value => updateSelected("visibleRight", value)}>Lateral der.</ToggleControl>
                <ToggleControl checked={selected.visibleTop} onChange={value => updateSelected("visibleTop", value)}>Piso / techo</ToggleControl>
              </div>
              <div className="module-move-grid">
                <button type="button" className="secondary" onClick={() => moveSelected(-50, 0)}>← 50</button>
                <button type="button" className="secondary" onClick={() => moveSelected(50, 0)}>50 →</button>
                <button type="button" className="secondary" onClick={() => moveSelected(0, -50)}>↑ 50</button>
                <button type="button" className="secondary" onClick={() => moveSelected(0, 50)}>50 ↓</button>
                <button type="button" className="secondary" onClick={() => reorderSelected(-1)}>Antes</button>
                <button type="button" className="secondary" onClick={() => reorderSelected(1)}>Despues</button>
              </div>
              <textarea value={selected.notes} onChange={event => updateSelected("notes", event.target.value)} placeholder="Notas del modulo..." />
            </>
          ) : (
            <p>Agrega un modulo para empezar.</p>
          )}
          </details>
        </aside>
      </section>

      <div className="bottom-actions">
        <button type="button" onClick={onNext}>Continuar a produccion</button>
      </div>
    </>
  );
}

const COUNTER_FINISHES = { melamina: "#e7e2d8", silestone: "#d6d5cf", granito: "#555652", marmol: "#eeede9", chapa: "#8e989c" };

function KitchenHandleTools({ onApply }) {
  const [handles, setHandles] = useState("manija");
  const [profile, setProfile] = useState("");
  const [finish, setFinish] = useState("");
  return <form className="kitchen-global-handles form-grid" onSubmit={event => { event.preventDefault(); onApply(handles, profile, finish); }}>
    <label>Tirador<select value={handles} onChange={event => setHandles(event.target.value)}>
      <option value="manija">Manija</option><option value="manijon">Manijón</option>
      <option value="push">Push</option><option value="none">Sin tirador</option>
    </select></label>
    {handles === "manijon" && <HandleProfileControl value={profile} onChange={setProfile} />}
    {["manija", "manijon"].includes(handles) && <HandleFinishControl label="Color del tirador" value={finish} onChange={setFinish} />}
    <button>Aplicar a todos</button>
  </form>;
}

function KitchenCounterFields({ value, modules, island, onChange }) {
  const bases = modules.filter(module => ["bajoMesada", "isla", "desayunador"].includes(module.type));
  const sinkRuns = island ? islandSinkRuns(bases) : null;
  const edges = island ? islandCounterEdges(bases) : null;
  if (edges?.bodyDepth && value) {
    const depth = islandCounterDepth(edges, value);
    value = { ...value, depth, depthMode: value.depthMode ?? (depth !== value.depth ? "auto" : "manual") };
  }
  const start = bases.length ? Math.min(...bases.map(module => module.x)) : 0;
  const defaults = {
    x: start, width: bases.length ? Math.max(...bases.map(module => module.x + module.width)) - start : 1200,
    depth: edges?.bodyDepth ? edges.depth : bases.length ? Math.max(...bases.map(module => module.depth)) + 30 : 600,
    depthMode: "auto",
    height: bases.length ? bases[0].height + kitchenSupportHeight(bases[0].type) : 820,
    thickness: 30, finish: "melamina", color: DEFAULT_COLOR, sink: false, sinkX: 200, sinkWidth: 500, sinkDepth: 400,
    hob: false, hobX: 650, hobWidth: 580, hobDepth: 500
  };
  const patch = changes => {
    const next = { ...defaults, ...value, ...changes };
    const sink = counterFixtureRect(next, "sink", sinkRuns);
    if (sink) next.sinkX = sink.x;
    onChange(next);
  };
  return <div className="kitchen-counter-fields">
    <ToggleControl checked={Boolean(value)} onChange={enabled => onChange(enabled ? defaults : null)}>Mesada de referencia</ToggleControl>
    {value && <>
      <label>Material<select value={value.finish} onChange={event => patch({ finish: event.target.value })}>
        {Object.keys(COUNTER_FINISHES).map(finish => <option key={finish} value={finish}>{finish[0].toUpperCase() + finish.slice(1)}</option>)}
      </select></label>
      {value.finish === "melamina" && <KitchenColorControl label="Color de melamina" value={value.color}
        options={getKitchenEditorColorOptions()} onChange={color => patch({ color })} />}
      {value.finish !== "melamina" && <label>Color de la mesada<input type="color"
        value={value.finishColor || COUNTER_FINISHES[value.finish] || COUNTER_FINISHES.melamina}
        onChange={event => patch({ finishColor: event.target.value })} /></label>}
      {bases.length > 0 && <button type="button" className="secondary" onClick={() => patch({
        x: defaults.x, width: defaults.width, depth: defaults.depth, height: defaults.height, depthMode: "auto"
      })}>Ajustar al conjunto</button>}
      <details><summary>Medidas de la mesada</summary>
        {Object.entries({ x: "Inicio", width: "Largo", depth: "Profundidad", height: "Altura desde el piso", thickness: "Espesor" }).map(([key, label]) =>
          <KitchenPositionInput key={key} label={label} value={value[key] ?? defaults[key]} onChange={amount =>
            patch({ [key]: amount, ...(key === "depth" ? { depthMode: "manual" } : {}) })} />)}
      </details>
      <ToggleControl checked={value.sink} onChange={sink => patch({ sink })}>Bacha</ToggleControl>
      <ToggleControl checked={value.hob} onChange={hob => patch({ hob })}>Anafe embutido</ToggleControl>
      {(value.sink || value.hob) && <CounterFixtureMap counter={value} sinkRuns={sinkRuns} onChange={patch} />}
      {island && value.sink && !counterFixtureRect(value, "sink", sinkRuns) &&
        <p role="status">La bacha no entra sobre la isla. Ajustá su ancho o el largo de la mesada.</p>}
      {[["sink", "Bacha"], ["hob", "Anafe"]].filter(([key]) => value[key]).map(([key, name]) =>
        <details key={key}><summary>Medidas de {name.toLowerCase()}</summary>
          {[["X", "Desde la izquierda"], ["Z", "Desde el fondo"], ["Width", "Ancho"], ["Depth", "Profundidad"]].map(([field, label]) => {
            const keyName = key + field;
            const rect = counterFixtureRect(value, key, sinkRuns);
            const amount = (field === "X" ? rect?.x : field === "Z" ? rect?.z : undefined) ?? value[keyName] ?? defaults[keyName] ?? 0;
            return <KitchenPositionInput key={field} label={label} value={amount} onChange={next => patch({ [keyName]: next })} />;
          })}
        </details>)}
      {value.sink && value.hob && <button type="button" className="secondary" onClick={() => patch({
        sinkX: value.hobX ?? defaults.hobX, hobX: value.sinkX ?? defaults.sinkX
      })}>Intercambiar bacha y anafe</button>}
    </>}
  </div>;
}

function CounterFixtureMap({ counter, sinkRuns, onChange }) {
  const plan = useRef(null);
  const drag = useRef(null);
  const [preview, setPreview] = useState(null);
  const current = preview ? { ...counter, ...preview } : counter;
  const patchFor = (event, start) => {
    const bounds = plan.current.getBoundingClientRect();
    const { key, rect } = start;
    return {
      [key + "X"]: Math.round(clamp(rect.x + (event.clientX - start.x) * counter.width / bounds.width, 10, counter.width - rect.w - 10)),
      [key + "Z"]: Math.round(clamp(rect.z + (event.clientY - start.y) * counter.depth / bounds.height, 10, counter.depth - rect.d - 10))
    };
  };
  const sink = counterFixtureRect(current, "sink", sinkRuns), hob = counterFixtureRect(current, "hob");
  const overlap = sink && hob && sink.x < hob.x + hob.w && hob.x < sink.x + sink.w &&
    sink.z < hob.z + hob.d && hob.z < sink.z + sink.d;
  return <><div className="counter-fixture-map" ref={plan} aria-label="Planta de mesada">
    {[["sink", "Bacha"], ["hob", "Anafe"]].map(([key, text]) => {
      const rect = counterFixtureRect(current, key, sinkRuns);
      if (!rect) return null;
      return <button type="button" className={`counter-fixture counter-fixture-${key}`} key={key} aria-label={text}
        style={{ left: `${100 * rect.x / counter.width}%`, top: `${100 * rect.z / counter.depth}%`,
          width: `${100 * rect.w / counter.width}%`, height: `${100 * rect.d / counter.depth}%` }}
        onPointerDown={event => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { key, rect, x: event.clientX, y: event.clientY, id: event.pointerId };
        }}
        onPointerMove={event => { if (drag.current?.id === event.pointerId) setPreview(patchFor(event, drag.current)); }}
        onPointerUp={event => {
          if (drag.current?.id !== event.pointerId) return;
          onChange(patchFor(event, drag.current)); drag.current = null; setPreview(null);
        }}
        onPointerCancel={() => { drag.current = null; setPreview(null); }}>{text}</button>;
    })}
  </div>
    {overlap && <small role="status">La bacha y el anafe se superponen.</small>}
  </>;
}

function KitchenPositionInput({ label, value, onChange }) {
  return <label>{label} (mm)<input key={value} type="number" min="0" defaultValue={Math.round(value)}
    onBlur={event => {
      if (event.target.value === "" || !Number.isFinite(event.target.valueAsNumber)) event.target.value = Math.round(value);
      else if (event.target.valueAsNumber !== value) {
        const exact = Math.max(0, Math.round(event.target.valueAsNumber));
        event.target.value = Math.round(value);
        onChange(exact);
      }
    }}
    onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }} /></label>;
}

function KitchenPositionDimensions({ rect, wall, scale }) {
  const x = rect.x / scale, bottom = (rect.y + rect.height) / scale;
  const right = (rect.x + rect.width) / scale;
  const w = wall.width / scale, h = wall.height / scale;
  const y = Math.max(14, Math.min(h - 8, rect.y / scale - 8));
  const verticalX = Math.max(16, Math.min(w - 16, x + (right - x) / 2));
  return <svg className="kitchen-position-dimensions" viewBox={`0 0 ${w} ${h}`} width={w} height={h} aria-hidden="true">
    {[[0, x, rect.x], [right, w, wall.width - rect.x - rect.width]].map(([a, b, label], index) =>
      <g key={index}><line x1={a} x2={b} y1={y} y2={y} />
        <text x={Math.max(18, Math.min(w - 18, (a + b) / 2))} y={y - 4} textAnchor="middle">{Math.round(label)}</text></g>)}
    <line x1={verticalX} x2={verticalX} y1={bottom} y2={h} />
    <text x={verticalX} y={Math.min(h - 5, (bottom + h) / 2)} textAnchor="middle">{Math.round(wall.height - rect.y - rect.height)}</text>
  </svg>;
}

function accommodateKitchenDoorWidths(module) {
  if (foldingLiftFront(module.type, module)) return module;
  if (blindCornerFront(module)) {
    module.doorCount = 1;
    module.contentMode = "doors";
    return module;
  }
  if (module.width > 603) {
    if (module.contentMode === "doors") module.doorCount = 2;
    if (module.rear?.contentMode === "doors") module.rear = { ...module.rear, doorCount: 2 };
  }
  return module;
}

function KitchenMeasureControl({ label, value, options = [], onChange }) {
  const [manual, setManual] = useState(false);
  const numericValue = Number(value || 0);
  const cleanOptions = [...new Set(options.map(option => Number(option)).filter(Boolean))].sort((a, b) => a - b);
  const isStandard = cleanOptions.includes(numericValue);

  useEffect(() => {
    setManual(!isStandard);
  }, [isStandard, numericValue]);

  return (
    <label>{label}
      <select value={!manual && isStandard ? String(numericValue) : "especial"} onChange={event => {
        if (event.target.value === "especial") {
          setManual(true);
          return;
        }
        setManual(false);
        onChange(Number(event.target.value) || 1);
      }}>
        {cleanOptions.map(option => <option key={option} value={option}>{option} mm</option>)}
        <option value="especial">Medida especial</option>
      </select>
      {manual ? (
        <input key={numericValue} type="number" min="1" defaultValue={numericValue} onBlur={event => {
          if (Number(event.target.value) > 0 && Number(event.target.value) !== numericValue) onChange(Number(event.target.value));
        }} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }} />
      ) : null}
    </label>
  );
}

function ToggleControl({ children, checked, onChange }) {
  return <button type="button" className="compact-toggle secondary" aria-pressed={Boolean(checked)}
    onClick={() => onChange(!checked)}>{children}</button>;
}

function LedSidesControl({ value, onChange }) {
  return <label>Laterales iluminados<select value={value || "both"} onChange={event => onChange(event.target.value)}>
    <option value="both">Ambos</option><option value="left">Izquierdo</option><option value="right">Derecho</option>
  </select></label>;
}

function HandleFinishControl({ value, onChange, label = "Acabado del manijón" }) {
  return <label>{label}<select value={value || ""} onChange={event => onChange(event.target.value)}>
    <option value="">Sin especificar</option>
    {Object.entries(HANDLE_FINISHES).map(([id, finish]) => <option key={id} value={id}>{finish.label}</option>)}
  </select></label>;
}

function HandleProfileControl({ value, onChange }) {
  return <label>Perfil del manijón<select value={value || ""} onChange={event => onChange(event.target.value)}>
    <option value="">Genérico</option><option value="C">Perfil C</option><option value="J">Perfil J</option>
  </select></label>;
}

function FreeFurnitureEditor({ form, save, onNext }) {
  const [selectedId, setSelectedId] = useState("");
  const [magnet, setMagnet] = useState(true);
  const panels = React.useMemo(() => (form.freePanels || []).map(freePanel), [form.freePanels]);
  const selected = panels.find(panel => panel.id === selectedId) || panels[0];
  const setPanels = freePanels => save({ ...form, freePanels });
  function add(name, axis) {
    const panel = freePanel({ id: uniqueKitchenModuleId("placa"), name, axis });
    setPanels([...panels, panel]);
    setSelectedId(panel.id);
  }
  const boxes = React.useMemo(() => panels.map(panel => ({ ...freePanelBox(panel), color: materialColor(panel.color) })), [panels]);
  function movePanel(id, axis, target) {
    const panel = panels.find(item => item.id === id);
    if (!panel) return;
    const position = magnet ? alignFreePanel(panel, panels, axis, target) : Math.round(target);
    setPanels(panels.map(item => item.id === id ? { ...item, [axis]: position } : item));
  }
  return <>
    <div className="page-head"><h2>Mueble libre</h2><button type="button" disabled={!panels.length} onClick={onNext}>Producción</button></div>
    <div className="kitchen-toolstrip" role="group" aria-label="Agregar placas">
      {[["Lateral", "lateral"], ["Piso", "horizontal"], ["Techo", "horizontal"], ["Placa frontal", "frontal"]].map(([label, axis]) =>
        <button key={label} type="button" className="secondary" onClick={() => add(label, axis)}>+ {label}</button>)}
      <button type="button" className="danger secondary" disabled={!selected}
        onClick={() => setPanels(panels.filter(panel => panel.id !== selected.id))}>Quitar placa</button>
      <ToggleControl checked={magnet} onChange={setMagnet}>Imán</ToggleControl>
    </div>
    <section className="kitchen-editor-layout studio-layout is-render">
      <article className="studio-render room-model-preview">
        {boxes.length > 0 && <React.Suspense fallback={null}><RoomScene boxes={boxes} onSelectModule={setSelectedId}
          selectedPanelId={selected?.id} onMovePanel={movePanel} /></React.Suspense>}
      </article>
      <aside className="card kitchen-inspector">
        <label>Placa seleccionada<select value={selected?.id || ""} onChange={event => setSelectedId(event.target.value)}>
          {!selected && <option value="">Sin placas</option>}
          {panels.map((panel, index) => <option key={panel.id} value={panel.id}>{index + 1}. {panel.name}</option>)}
        </select></label>
        {selected && <form className="form-grid compact-form-grid" key={JSON.stringify(selected)} onSubmit={event => {
          event.preventDefault();
          const data = Object.fromEntries(new FormData(event.currentTarget));
          setPanels(panels.map(panel => panel.id === selected.id ? freePanel({ ...panel, ...data }) : panel));
        }}>
          <label>Nombre<input name="name" defaultValue={selected.name} required /></label>
          <label>Orientación<select name="axis" defaultValue={selected.axis}>{FREE_AXES.map(axis => <option key={axis}>{axis}</option>)}</select></label>
          {[["length", "Largo"], ["width", "Ancho"], ["thickness", "Espesor"], ["x", "X"], ["y", "Y"], ["z", "Z"]].map(([field, label]) =>
            <label key={field}>{label} (mm)<input name={field} type="number" required min={field.length > 1 ? 1 : undefined}
              defaultValue={selected[field]} /></label>)}
          <label>Material<input name="color" defaultValue={selected.color} required /></label>
          <button type="submit">Aplicar</button>
        </form>}
      </aside>
    </section>
  </>;
}

function LedInteriorControl({ value, onChange, placardDoors }) {
  const front = placardDoors === "corredizas" ? "A · Frente: 180 mm terminales / 80 mm internos"
    : placardDoors === "batientes" ? "A · a 100 mm del frente" : "B · a 80 mm del frente";
  return <label>LED interior<select value={value || ""} onChange={event => onChange(event.target.value)}>
    <option value="">Sin LED</option><option value="rear">{placardDoors ? "Atrás · a 120 mm del fondo" : "A · a 120 mm del fondo"}</option><option value="front">{front}</option>
  </select></label>;
}

function KitchenColorControl({ label, value, options = [], onChange }) {
  const listId = React.useId();
  return (
    <label>{label}
      <span className="kitchen-color-control">
        <i style={{ background: materialColor(value) }} aria-hidden="true" />
        <input list={listId} value={value || ""} onChange={event => onChange(event.target.value)} placeholder="Buscar o escribir color" />
      </span>
      <datalist id={listId}>
        {options.map(option => <option value={option} key={option} />)}
      </datalist>
    </label>
  );
}

function getKitchenEditorColorOptions() {
  const catalogColors = extractMelamineColors(loadStoredCatalog()).map(color => (
    `${color.label} - ${color.type || "Aglomerado"} ${color.thickness || "18"}mm`
  ));
  return Array.from(new Set([DEFAULT_COLOR, ...catalogColors])).sort((a, b) => a.localeCompare(b, "es"));
}

function KitchenLayoutGuides({ mode, planner, wall, wallId }) {
  const width = Number(wall?.width || planner?.plannerWidth || 0);
  const height = Number(wall?.height || planner?.plannerHeight || 0);
  const label = wallId === "island"
    ? "Vista isla"
    : wallId === "lateral"
      ? `Pared lateral ${planner?.sideWallPosition === "izquierda" ? "izquierda" : "derecha"}`
      : "Pared principal";
  return (
    <>
      <span className={`kitchen-wall-guide main wall-${wallId || "principal"}`}><em>{label}</em></span>
      <span className="kitchen-wall-measure width">{width} mm</span>
      <span className="kitchen-wall-measure height">{height} mm</span>
      {mode === "l" && wallId === "principal" ? <span className="kitchen-corner-note">L con pared lateral a la {planner?.sideWallPosition || "derecha"}</span> : null}
      {mode === "paredes" && wallId === "principal" ? <span className="kitchen-corner-note">Varias paredes: editar una vista por vez</span> : null}
    </>
  );
}

function KitchenEmptySpaces({ spaces, scale }) {
  return (
    <>
      {(spaces || []).map((space, index) => (
        <span
          key={`${space.id}-${index}-${space.x}`}
          className="kitchen-empty-space"
          style={{
            left: `${Number(space.x || 0) / scale}px`,
            top: `${Number(space.y || 0) / scale}px`,
            width: `${Number(space.width || 0) / scale}px`,
            height: `${Number(space.height || 0) / scale}px`
          }}
        >
          <em>{space.label}: {Math.round(space.width)} x {Math.round(space.height)} mm</em>
        </span>
      ))}
    </>
  );
}

function KitchenModuleBlock({ module, selected, resizable, scale, onSelect, onInspect, onDragStart }) {
  const press = useRef(null);
  const x = Number(module.x || 0) / scale;
  const y = Number(module.y || 0) / scale;
  const width = Number(module.width || 1) / scale;
  const height = Number(module.height || 1) / scale;
  const doorCount = Math.max(0, Number(module.doorCount || 0));
  const drawerSmall = Math.max(0, Number(module.drawerSmall || 0));
  const drawerLarge = Math.max(0, Number(module.drawerLarge || 0));
  const fitted = module.type === "bajoMesada" && module.wallId !== "island" && module.contentMode === "drawers";
  const drawers = fitted ? (pulloutAccessory(module) ? [{ top: 3, height: module.height - 6 }] : baseDrawerLayout(module))
    .map((front, index) => ({ ...front, key: index })) : [
    ...Array.from({ length: drawerSmall }).map((_, index) => ({ key: `s-${index}`, height: 140 })),
    ...Array.from({ length: drawerLarge }).map((_, index) => ({ key: `l-${index}`, height: 285 }))
  ];
  const shelfCount = Math.max(0, Number(module.shelves || 0));
  const frontColor = materialColor(module.frontColor);
  const interiorColor = materialColor(module.interiorColor);

  return (
    <div
      role="button"
      tabIndex={0}
      className={`${selected ? "kitchen-module-block selected" : "kitchen-module-block"} module-type-${module.type || "base"}`}
      style={{
        left: `${x}px`,
        top: `${y}px`,
        width: `${width}px`,
        height: `${height}px`,
        "--module-front": frontColor,
        "--module-interior": interiorColor,
        "--module-exterior": materialColor(module.exteriorColor)
      }}
      onClick={event => {
        event.stopPropagation();
        if (press.current && Math.hypot(event.clientX - press.current.x, event.clientY - press.current.y) < 5) onInspect();
      }}
      onPointerDown={event => {
        press.current = { x: event.clientX, y: event.clientY };
        onSelect();
        onDragStart(module, event);
      }}
      onKeyDown={event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
          onInspect();
        }
      }}
    >
      <span className="module-shell" />
      {module.type === "portaHorno" ? <>
        {[OVEN_LOWER_TOP, OVEN_UPPER_TOP].filter(top => top < module.height).map(top =>
          <span key={top} className="module-shelf" style={{ top: `${(1 - top / module.height) * 100}%` }} />)}
      </> : blindCornerFront(module) ? (() => {
        const front = blindCornerFront(module);
        return <>
          <span className="module-door" title="Frente fijo" style={{ left: front.fixedX / scale, width: front.fixedWidth / scale, borderStyle: "dashed" }} />
          <span className="module-door" title="Puerta" style={{ left: front.doorX / scale, width: front.doorWidth / scale }} />
        </>;
      })() : foldingLiftFront(module.type, module) ? <>
        <span className="module-door" style={{ left: 0, width: "100%", bottom: "50%" }} />
        <span className="module-door" style={{ left: 0, width: "100%", top: "50%", borderTop: "1px solid currentColor", borderLeft: 0 }} />
      </> : doorCount && !drawers.length ? Array.from({ length: doorCount }).map((_, index) => (
        <span key={`door-${index}`} className="module-door" style={{ left: `${(index / doorCount) * 100}%`, width: `${100 / doorCount}%` }} />
      )) : null}
      {drawers.length ? (
        <span className="module-drawer-stack" style={fitted ? { top: 0 } : module.type === "portaHorno" ? { top: `${Math.max(0, 1 - OVEN_LOWER_TOP / module.height) * 100}%` } : undefined}>
          {drawers.map(drawer => <i key={drawer.key} style={fitted
            ? { position: "absolute", insetInline: 0, top: drawer.top / scale, height: drawer.height / scale }
            : { height: `${Math.max(22, drawer.height / scale)}px` }} />)}
        </span>
      ) : null}
      {module.type !== "portaHorno" && !drawers.length && shelfCount ? Array.from({ length: shelfCount }).map((_, index) => (
        <span key={`shelf-${index}`} className="module-shelf" style={{ top: `${(shelfCount === 1 && module.shelfTop != null ? module.shelfTop / module.height : (index + 1) / (shelfCount + 1)) * 100}%` }} />
      )) : null}
      {module.visibleLeft ? <span className="visible-side left" /> : null}
      {module.visibleRight ? <span className="visible-side right" /> : null}
      {module.visibleTop ? <span className="visible-side top" /> : null}
      <strong>{module.name}</strong>
      <small>{module.width} x {module.height}</small>
      {selected && resizable && !blindCornerFront(module) && ["left", "right", "top", "bottom"].map(edge =>
        <span key={edge} className={`module-resize-handle ${edge}`} aria-hidden="true"
          onPointerDown={event => onDragStart(module, event, edge)} />)}
    </div>
  );
}

function layoutModeLabel(mode) {
  if (mode === "l") return "Cocina en L";
  if (mode === "paredes") return "Cocina con varias paredes";
  if (mode === "isla") return "Cocina con isla";
  return "Cocina lineal";
}

function LibraryItemCard({ item, typeLabel, onOpen, onAddToProject, onRemove, selected, onToggleSelect }) {
  const form = item.form || {};
  const placard = form.placard || {};
  const furnitureType = item.furnitureType || form.selectedFurnitureType || "mueble";
  const title = item.name || `${typeLabel} ${item.number || ""}`.trim();
  const measureText = summarizeFurnitureMeasure(form);
  const description = summarizeLibraryItem(item, form);

  return (
    <article className="library-tile">
      {onToggleSelect ? (
        <button
          type="button"
          className={selected ? "library-select-toggle selected" : "library-select-toggle"}
          onClick={onToggleSelect}
          aria-label={selected ? "Quitar de seleccion" : "Seleccionar mueble"}
        >
          {selected ? "1" : "+"}
        </button>
      ) : null}
      <button type="button" className="library-tile-main" onClick={onOpen}>
      <LibraryThumbnail placard={placard} furnitureType={furnitureType} />
      <span className="library-tile-body">
        <strong>{item.number ? `${item.number} - ${title}` : title}</strong>
        <em>{description}</em>
        <small>{measureText} · {formatDate(item.updatedAt)}</small>
      </span>
      </button>
      {onRemove && <button type="button" className="library-tile-action secondary danger" onClick={onRemove}
        aria-label={`Eliminar ${title}`}>Eliminar</button>}
      {onAddToProject ? (
        <button type="button" className="library-tile-action secondary" onClick={onAddToProject}>
          Agregar al proyecto
        </button>
      ) : null}
    </article>
  );
}

function LibraryThumbnail({ placard, furnitureType }) {
  const cells = Array.isArray(placard?.cells) && placard.cells.length ? placard.cells : [{ width: 1 }, { width: 1 }];
  const total = cells.reduce((sum, cell) => sum + Number(cell.width || 1), 0) || cells.length;
  let left = 0;

  return (
    <span className="library-thumb" aria-hidden="true">
      <i className="library-thumb-case" />
      {cells.map((cell, index) => {
        const width = (Number(cell.width || 1) / total) * 100;
        const style = { left: `${left}%`, width: `${width}%` };
        left += width;
        return (
          <b key={cell.id || index} style={style}>
            {cell.hasBaulera === false ? null : <u />}
            {(cell.shelves || []).slice(0, 2).map((shelf, shelfIndex) => <u key={shelf.id || shelfIndex} />)}
            {(cell.drawers || []).length ? <mark /> : null}
          </b>
        );
      })}
      <small>{furnitureType}</small>
    </span>
  );
}

function summarizeFurnitureMeasure(form) {
  const placard = form?.placard || {};
  const furniture = form?.furniture || {};
  const width = Number(placard.width || furniture.width || 0);
  const height = Number(placard.height || furniture.height || 0);
  const depth = Number(placard.depth || furniture.depth || 0);
  return [width, height, depth].filter(Boolean).join(" x ") || "Sin medidas";
}

function summarizeLibraryItem(item, form) {
  const type = FURNITURE_TYPES.find(furniture => furniture.id === (item.furnitureType || form.selectedFurnitureType))?.title || "Mueble";
  const client = item.client || [form.client?.firstName, form.client?.lastName].filter(Boolean).join(" ") || "sin cliente";
  return `${type} · ${client}`.slice(0, 64);
}

function CatalogProductRow({ product, priority, onCyclePriority, onClearPriority }) {
  return (
    <article className={priority ? "catalog-product-row is-priority" : "catalog-product-row"}>
      <span className="priority-actions">
        <button
          type="button"
          className={priority ? "priority-button active" : "priority-button"}
          onClick={onCyclePriority}
          title="Click para subir prioridad"
        >
          {priority ? `★${priority.rank}` : "☆"}
        </button>
        {priority ? (
          <button type="button" className="priority-clear-button" onClick={onClearPriority} title="Limpiar prioridad">
            ×
          </button>
        ) : null}
      </span>
      <div>
        <strong>{product.codigo}</strong>
        <span>{product.descripcion}</span>
      </div>
      <em>{formatCurrency(product.precio)}</em>
    </article>
  );
}

function MelamineColorCard({ color, customImage, onOpen, onImportImage, onSetGrain, onSetFinish, onArchive }) {
  const [imageFailed, setImageFailed] = useState(false);
  const imageUrl = customImage?.imageUrl || color.imageUrl;
  const canShowImage = imageUrl && !imageFailed;
  const hasCustomImage = Boolean(customImage?.imageUrl);
  const source = customImage ? "Archivo local" : color.source;
  const grain = customImage?.grain || color.defaultGrain;
  const searchUrl = `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(`${color.label} melamina ${color.type}`)}`;

  return (
    <article className="melamine-color-card">
      <span className="melamine-swatch" style={{ "--fallback-swatch": color.fallback }}>
        <button type="button" onClick={onOpen} aria-label={`Ampliar muestra ${color.label}`}>
          {canShowImage ? (
            <img src={imageUrl} alt={`Muestra ${color.label}`} loading="lazy" onError={() => setImageFailed(true)} />
          ) : (
            <i aria-hidden="true" />
          )}
        </button>
      </span>
      <span className="melamine-color-info">
        <strong>{color.label}</strong>
        <em>{[color.type, color.thickness ? `${color.thickness} mm` : ""].filter(Boolean).join(" · ") || "Melamina"}</em>
        <small>{canShowImage ? `Imagen: ${source}` : "Sin imagen cargada"}</small>
        <span className="melamine-status-tags">
          <b className={hasCustomImage ? "ok" : ""}>{hasCustomImage ? "Imagen cargada" : "Sin imagen"}</b>
          <b className={grain === "yes" ? "grain" : "free"}>{grain === "yes" ? "Con veta" : "Sin veta"}</b>
        </span>
      </span>
      <span className="melamine-card-actions">
        <label>
          Cargar imagen
          <input
            type="file"
            accept="image/*"
            onChange={event => {
              const file = event.target.files?.[0];
              event.target.value = "";
              onImportImage(file);
            }}
          />
        </label>
        <a href={searchUrl} target="_blank" rel="noreferrer">Buscar imagen</a>
      </span>
      <span className="melamine-grain-toggle">
        <button type="button" className={grain === "yes" ? "active" : ""} onClick={() => onSetGrain("yes")}>Veta si</button>
        <button type="button" className={grain === "no" ? "active" : ""} onClick={() => onSetGrain("no")}>Veta no</button>
      </span>
      <label>Acabado<select value={customImage?.finish || "matte"} onChange={event => onSetFinish(event.target.value)}>
        <option value="matte">Mate</option><option value="satin">Satinado</option><option value="gloss">Brillante</option>
      </select></label>
      <button type="button" className="secondary" onClick={onArchive}>Retirar color</button>
    </article>
  );
}

function MelamineImageModal({ color, onClose }) {
  const hasImage = Boolean(color.imageUrl);

  return (
    <div className="melamine-modal-backdrop" onClick={onClose}>
      <article className="melamine-modal" onClick={event => event.stopPropagation()}>
        <button type="button" className="melamine-modal-close" onClick={onClose} aria-label="Cerrar">×</button>
        <div className="melamine-modal-image" style={{ "--fallback-swatch": color.fallback }}>
          {hasImage ? <img src={color.imageUrl} alt={`Muestra ampliada ${color.label}`} /> : <i aria-hidden="true" />}
        </div>
        <div>
          <strong>{color.label}</strong>
          <span>{[color.type, color.thickness ? `${color.thickness} mm` : "", color.source].filter(Boolean).join(" · ")}</span>
        </div>
      </article>
    </div>
  );
}

function libraryTitle(view) {
  if (view === "libraryPrices") return "Precios y materiales";
  if (view === "libraryColors") return "Colores de melamina";
  return "Muebles guardados";
}

function filterLibraryItems(items, search) {
  const query = String(search || "").trim().toLowerCase();
  if (!query) return items;
  return items.filter(item => [
    item.number,
    item.name,
    item.client,
    item.furnitureType
  ].some(value => String(value || "").toLowerCase().includes(query)));
}

function filterMelamineColors(colors, images = {}, filters = {}) {
  const query = normalizeLooseText(filters.search);
  return colors.filter(color => {
    const custom = melamineSample(color, images) || {};
    const grain = custom.grain || color.defaultGrain;
    const hasImage = Boolean(custom.imageUrl || color.imageUrl);
    const haystack = normalizeLooseText(`${color.label} ${color.type} ${color.thickness} ${color.raw}`);

    if (query && !haystack.includes(query)) return false;
    if (filters.type === "aglomerado" && color.type !== "Aglomerado") return false;
    if (filters.type === "mdf" && color.type !== "MDF") return false;
    if (filters.grain === "yes" && grain !== "yes") return false;
    if (filters.grain === "no" && grain !== "no") return false;
    if (filters.image === "with" && !hasImage) return false;
    if (filters.image === "without" && hasImage) return false;
    return true;
  });
}

function formatDate(value) {
  if (!value) return "";
  try {
    return new Date(value).toLocaleDateString("es-AR");
  } catch {
    return "";
  }
}

function readMelamineLibrary() {
  try {
    const data = JSON.parse(localStorage.getItem(MELAMINE_LIBRARY_KEY) || "[]");
    return Array.isArray(data) ? data : [];
  } catch { return []; }
}

function extractMelamineColors(catalog) {
  return mergeMelamineLibrary(readMelamineLibrary(), catalog.map(buildMelamineColor)).filter(color => !color.archived);
}

function buildMelamineColor(product) {
  const description = String(product?.descripcion || "").trim();
  if (!/aglomerado|mdf/i.test(description)) return null;
  const label = cleanMelamineLabel(description);
  const swatch = findMelamineSwatch(description, label);
  const labelKey = normalizeLooseText(label);
  return {
    key: normalizeLooseText(`${label} ${detectMelamineType(description)}`),
    labelKey,
    raw: description,
    label,
    type: detectMelamineType(description),
    thickness: detectMelamineThickness(description),
    imageUrl: "",
    source: swatch ? "Referencia externa no aplicada" : "",
    fallback: fallbackMelamineColor(label),
    defaultGrain: inferDefaultGrain(label)
  };
}

function cleanMelamineLabel(description) {
  const cleaned = String(description || "")
    .replace(/\b(MELAMINA|PLACA|TABLERO|TABL\.?|AGLOMERADO|MDF|MDP|RH|HIDROFUGO|HIDR[OÓ]FUGO)\b/gi, " ")
    .replace(/\b\d+(?:[,.]\d+)?\s*MM\b/gi, " ")
    .replace(/\b\d+\s*[Xx]\s*\d+\b/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/[-_/]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return toTitleCase(cleaned || description);
}

function detectMelamineType(description) {
  if (/mdf/i.test(description)) return "MDF";
  if (/aglomerado|mdp/i.test(description)) return "Aglomerado";
  return "";
}

function detectMelamineThickness(description) {
  const match = String(description || "").match(/(\d+(?:[,.]\d+)?)\s*MM/i);
  return match ? match[1].replace(",", ".") : "";
}

function findMelamineSwatch(description, label) {
  const haystack = normalizeLooseText(`${description} ${label}`);
  return [...MELAMINE_SWATCHES]
    .sort((a, b) => b.key.length - a.key.length)
    .find(swatch => haystack.includes(swatch.key));
}

function masisaSwatchUrl(slug) {
  return `${MASISA_SWATCH_BASE}/${encodeURIComponent(slug)}.jpg?height=600&name=${encodeURIComponent(slug)}.jpg&width=600`;
}

function fallbackMelamineColor(label) {
  const text = normalizeLooseText(label);
  if (text.includes("NEGRO")) return "#1c1c1a";
  if (text.includes("BLANCO")) return "#f5f4ef";
  if (text.includes("GRIS") || text.includes("GRAFITO") || text.includes("CENIZA")) return "#9b9b95";
  if (text.includes("ROBLE") || text.includes("NOGAL") || text.includes("CEDRO") || text.includes("CEREZO") || text.includes("PERAL") || text.includes("OLMO") || text.includes("ACACIA")) return "#b88958";
  if (text.includes("VERDE")) return "#607d67";
  if (text.includes("AZUL")) return "#5c6f86";
  if (text.includes("ROJO") || text.includes("TERRACOTA")) return "#9d4b3a";
  return "#c8beb0";
}

function inferDefaultGrain(label) {
  const text = normalizeLooseText(label);
  const woodOrTexture = ["ROBLE", "NOGAL", "CEDRO", "CEREZO", "PERAL", "OLMO", "ACACIA", "FRESNO", "HAYA", "KIRI", "PARAISO", "LENGA", "GUATAMBU", "COIGUE", "CASTANO", "PINO", "HICKORY", "SAHARA", "SANTORINI", "CONCRETO", "CUMBRE", "SIERRA", "MAGMA", "LINO", "TEXTIL", "CHROMIX", "METAL", "FINELINE"];
  const plain = ["BLANCO", "NEGRO", "GRIS", "ROJO", "AZUL", "VERDE", "AMARILLO", "VISON", "ALUMINIO", "GRAFITO"];
  if (woodOrTexture.some(word => text.includes(word))) return "yes";
  if (plain.some(word => text.includes(word))) return "no";
  return "yes";
}

function buildOptimizationSettingsFromMelamine(materials, meta = {}, catalog = []) {
  const colors = [...new Set([
    ...(materials?.pieces || []).map(item => item.color),
    ...(materials?.backs || []).map(item => item.color)
  ].filter(Boolean))];
  const catalogColors = mergeMelamineLibrary(readMelamineLibrary(), (catalog || []).map(buildMelamineColor));
  return colors.reduce((settings, color) => {
    const grain = grainForMaterialColor(color, meta, catalogColors);
    if (grain === "no") settings[color] = "free";
    if (grain === "yes") settings[color] = "preserve";
    return settings;
  }, {});
}

function grainForMaterialColor(color, meta = {}, catalogColors = []) {
  const normalized = normalizeLooseText(color);
  if (normalized.includes("FONDO") || normalized.includes("CHAPADUR")) return "no";

  const parsed = buildMelamineColor({ descripcion: color });
  if (parsed?.key && meta[parsed.key]?.grain) return meta[parsed.key].grain;

  const matched = catalogColors.find(item => item.labelKey === parsed?.labelKey) || catalogColors.find(item => {
    const sameType = !parsed?.type || !item.type || parsed.type === item.type;
    return sameType && (normalized.includes(item.labelKey) || item.labelKey.includes(normalized));
  });
  const sample = melamineSample(matched, meta);
  if (sample?.grain) return sample.grain;
  return parsed?.defaultGrain || matched?.defaultGrain || (defaultOrientationForColor(color) === "free" ? "no" : "yes");
}

function melamineMetaFromImages(images = {}) {
  return Object.fromEntries(Object.entries(images).map(([key, value]) => [
    key,
    {
      grain: value?.grain || "",
      fileName: value?.fileName || "",
      importedAt: value?.importedAt || "",
      updatedAt: value?.updatedAt || ""
    }
  ]));
}

function loadMelamineMetaSnapshot() {
  return readJsonStorage(localStorage, MELAMINE_META_KEY, {});
}

function saveMelamineMetaSnapshot(images = {}) {
  localStorage.setItem(MELAMINE_META_KEY, JSON.stringify(melamineMetaFromImages(images)));
}

function normalizeLooseText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/Ñ/g, "N")
    .replace(/[^A-Z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function toTitleCase(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\b([a-záéíóúñü])/g, letter => letter.toUpperCase())
    .replace(/\bMdf\b/g, "MDF");
}

function findColorForImageFile(file, colors) {
  const name = normalizeLooseText(file.name.replace(/\.[^.]+$/, ""));
  return [...colors]
    .sort((a, b) => b.labelKey.length - a.labelKey.length)
    .find(color => {
      if (!color.labelKey) return false;
      return name.includes(color.labelKey) || color.labelKey.includes(name);
    });
}

function loadMelamineImages() {
  return openMelamineImageDb().then(db => new Promise((resolve, reject) => {
    const request = db.transaction(MELAMINE_IMAGE_STORE, "readonly").objectStore(MELAMINE_IMAGE_STORE).getAll();
    request.onsuccess = () => {
      const result = {};
      (request.result || []).forEach(item => {
        result[item.key] = item;
      });
      resolve(result);
    };
    request.onerror = () => reject(request.error);
  }));
}

function saveMelamineImages(images) {
  return openMelamineImageDb().then(db => new Promise((resolve, reject) => {
    const transaction = db.transaction(MELAMINE_IMAGE_STORE, "readwrite");
    const store = transaction.objectStore(MELAMINE_IMAGE_STORE);
    store.clear();
    Object.entries(images || {}).forEach(([key, value]) => store.put({ ...value, key }));
    transaction.oncomplete = () => {
      try { saveMelamineMetaSnapshot(images); resolve(); }
      catch (error) { reject(error); }
    };
    transaction.onabort = () => reject(transaction.error || new Error("No se pudieron guardar las muestras."));
  }));
}

function openMelamineImageDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(MELAMINE_IMAGE_DB, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(MELAMINE_IMAGE_STORE)) {
        db.createObjectStore(MELAMINE_IMAGE_STORE, { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function fileToReducedDataUrl(file) {
  const bitmap = await createImageBitmap(file);
  const max = 720;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas.toDataURL("image/jpeg", 0.82);
}

function Production({ form, onSettings, onBrief, onBack, onPlans, onDownloadProject, onSaveAndDownloadProject }) {
  const [showOptimization, setShowOptimization] = useState(false);
  const settings = form.productionSettings || {};
  const optimizationSettings = settings.orientation || {};
  const changeSetting = (key, value) => onSettings({ ...settings, [key]: value });
  const [melamineMeta, setMelamineMeta] = useState(() => loadMelamineMetaSnapshot());
  const [catalog, setCatalog] = useState(() => loadStoredCatalog());
  const [priceMap, setPriceMap] = useState(() => loadStoredPriceMap());
  const [priceFavorites] = useState(() => loadStoredPriceFavorites());
  const [priceStatus, setPriceStatus] = useState("");
  const { laborPercent = 70, laborOverride: manualLabor = "", finalPercent = 13 } = settings;
  const [aiRender, setAiRender] = useState(() => {
    const cached = loadAiClientRender(form.projectNumber || "0");
    return cached?.signature === aiRenderSignature(form) ? cached : null;
  });
  const [aiRenderStatus, setAiRenderStatus] = useState("");
  const [aiRenderLoading, setAiRenderLoading] = useState(false);
  const materials = calculateMaterialsFromForm(form);
  const melamineOptimizationDefaults = buildOptimizationSettingsFromMelamine(materials, melamineMeta, catalog);
  const effectiveOptimizationSettings = { ...melamineOptimizationDefaults, ...optimizationSettings };
  const optimization = calculateBoardOptimization(materials, effectiveOptimizationSettings);
  const budget = calculateBudget({ materials, optimization, catalog, priceMap, priceFavorites, laborPercent, laborOverride: manualLabor, finalPercent });
  const hasMaterials = materials.pieces.length || materials.backs.length || materials.hardware.length || materials.edgeBanding.length;
  const mountingIssues = React.useMemo(() => findMountingHoleConflicts(
    generatePiecePlans(form, calculateMaterialsFromForm(form), form.planEdits)
  ), [form]);

  useEffect(() => {
    loadMelamineImages().then(images => setMelamineMeta(melamineMetaFromImages(images))).catch(() => {});
  }, []);

  useEffect(() => {
    const cached = loadAiClientRender(form.projectNumber || "0");
    setAiRender(cached?.signature === aiRenderSignature(form) ? cached : null);
    setAiRenderStatus("");
  }, [form.projectNumber, form.selectedFurnitureType, form.placard, form.furniture]);

  async function loadPriceFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = "";
    setPriceStatus("Leyendo lista de precios...");
    try {
      const parsed = await parsePriceXlsx(file);
      const library = mergeMelamineLibrary(readMelamineLibrary(), [...loadStoredCatalog(), ...parsed].map(buildMelamineColor));
      localStorage.setItem(MELAMINE_LIBRARY_KEY, JSON.stringify(library));
      setCatalog(parsed);
      saveStoredCatalog(parsed);
      setPriceStatus(`Lista cargada: ${parsed.length} productos.`);
    } catch (error) {
      setPriceStatus(error.message || "No se pudo leer la lista.");
    }
  }

  function updatePriceMap(key, code) {
    const next = { ...priceMap, [key]: code };
    if (!code) delete next[key];
    setPriceMap(next);
    saveStoredPriceMap(next);
  }

  async function generateClientImagePreview() {
    setAiRenderLoading(true);
    setAiRenderStatus("Generando imagen para cliente...");
    try {
      const image = await generateAiClientRender(form, form.projectNumber || "0");
      setAiRender(image);
      setAiRenderStatus("Imagen generada. Se va a incluir en el ZIP del proyecto.");
    } catch (error) {
      setAiRenderStatus(error.message || "No se pudo generar la imagen.");
    } finally {
      setAiRenderLoading(false);
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <span className="kicker">Produccion</span>
          <h2>Materiales y herrajes</h2>
          <p>Lista tecnica calculada desde el mueble actual. La optimizacion de placas se conecta en el siguiente paso.</p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="secondary" onClick={onBrief}>Ficha de trabajo</button>
          <button type="button" className="secondary" onClick={onBack}>Volver al editor</button>
          <button type="button" onClick={onPlans}>Continuar a planos</button>
          <button type="button" className="secondary" onClick={onDownloadProject}>Descargar proyecto</button>
          <button type="button" onClick={onSaveAndDownloadProject}>Guardar y descargar</button>
        </div>
      </div>

      {mountingIssues.length > 0 && (
        <details className="card empty-panel">
          <summary>{mountingIssues.length} interferencias de montaje para revisar</summary>
          <ul>
            {mountingIssues.map((issue, index) => (
              <li key={`${issue.planId}-${index}`}>{issue.title}: {issue.labels.join(" / ")}</li>
            ))}
          </ul>
          <button type="button" className="secondary" onClick={onPlans}>Ir a planos</button>
        </details>
      )}

      {!hasMaterials ? (
        <section className="card empty-panel">
          <h3>No hay materiales calculados</h3>
          <p>Carga o edita un mueble antes de preparar produccion.</p>
        </section>
      ) : (
        <section className="production-layout">
          <div className="material-summary-card card">
            <span>Piezas 18mm<strong>{materials.totals.pieces}</strong></span>
            <span>Fondos 3mm<strong>{materials.totals.backs}</strong></span>
            <span>Herrajes<strong>{materials.totals.hardware}</strong></span>
            <span>Filo total<strong>{formatMmAsMeters(materials.totals.edgeBandingMm)}</strong></span>
          </div>

          <PriceUploadPanel catalog={catalog} priceStatus={priceStatus} loadPriceFile={loadPriceFile} />

          <AiClientRenderPanel
            image={aiRender}
            status={aiRenderStatus}
            loading={aiRenderLoading}
            onGenerate={generateClientImagePreview}
          />

          <MaterialTable title="Piezas melamina 18mm" items={groupOrderPieces(materials.pieces)} />
          <MaterialTable title="Fondos 3mm" items={groupOrderPieces(materials.backs)} />
          <MaterialTable title="Herrajes" items={materials.hardware} compact />
          <MaterialTable title="Filo / tapacanto" items={materials.edgeBanding} />

          <div className="bottom-actions production-actions">
            <button type="button" onClick={() => setShowOptimization(value => !value)}>
              {showOptimization ? "Ocultar optimizacion" : "Continuar a optimizacion de placas"}
            </button>
            <button type="button" className="secondary" onClick={onPlans}>Continuar a planos</button>
          </div>

          {showOptimization ? (
            <OptimizationSection
              optimization={optimization}
              settings={optimizationSettings}
              defaults={melamineOptimizationDefaults}
              setSettings={value => changeSetting("orientation", value)}
            />
          ) : null}

          <BudgetSection
            materials={materials}
            optimization={optimization}
            catalog={catalog}
            priceMap={priceMap}
            priceFavorites={priceFavorites}
            updatePriceMap={updatePriceMap}
            budget={budget}
            loadPriceFile={loadPriceFile}
            priceStatus={priceStatus}
            laborPercent={laborPercent}
            setLaborPercent={value => changeSetting("laborPercent", value)}
            manualLabor={manualLabor}
            setManualLabor={value => changeSetting("laborOverride", value)}
            finalPercent={finalPercent}
            setFinalPercent={value => changeSetting("finalPercent", value)}
          />
        </section>
      )}
    </>
  );
}

function AiClientRenderPanel({ image, status, loading, onGenerate }) {
  return (
    <section className="card ai-render-card">
      <div className="ai-render-copy">
        <span className="kicker">Imagen para cliente</span>
        <h3>Render IA fotorealista</h3>
        <div className="ai-render-actions">
          <button type="button" onClick={onGenerate} disabled={loading}>
            {loading ? "Generando..." : image?.dataUrl ? "Regenerar imagen" : "Generar imagen"}
          </button>
          {image?.dataUrl ? <a className="button secondary" href={image.dataUrl} download="render-ia-cliente.png">Descargar imagen</a> : null}
        </div>
        {status ? <small>{status}</small> : null}
      </div>
      <div className="ai-render-preview">
        {image?.dataUrl ? (
          <img src={image.dataUrl} alt="Render IA para cliente" />
        ) : (
          <span>
            <strong>Sin imagen generada</strong>
            <small>Se crea desde el plano y los datos del mueble cuando la API este configurada.</small>
          </span>
        )}
      </div>
    </section>
  );
}

const PLAN_RULE_SECTIONS = [
  {
    title: "Formato general",
    intro: "Base comun para los PDFs y vistas previas.",
    items: [
      "Un unico PDF por proyecto, con una pagina por plano.",
      "A4 vertical para piezas; el plano frontal puede ser horizontal si el mueble lo necesita.",
      "Margen simple, sin doble linea.",
      "Sin titulos arriba como Plano de pieza o Plano frontal.",
      "Cada plano lleva numero consecutivo de proyecto y plano.",
      "El frente se marca con un triangulo chico, no con una linea larga."
    ]
  },
  {
    title: "Rotulo",
    intro: "Debe seguir el formato del rotulo que pasaste.",
    items: [
      "Logo de Imperio Muebles como imagen donde estaba el logo de la escuela.",
      "Nombre: Almada Julian.",
      "Denominacion del proyecto: tipo de mueble o nombre del proyecto.",
      "Denominacion del plano: nombre de la pieza.",
      "Nada entre parentesis en el resultado final.",
      "Textos y logo sin superposiciones."
    ]
  },
  {
    title: "Plano frontal",
    intro: "Representa el mueble completo visto de frente.",
    items: [
      "Debe verse como el plano editable, sin bordes redondeados.",
      "Mostrar laterales, piso, techo, baulera, estantes, cajones, ordenador, percheros, botineros y extraibles.",
      "No mostrar puertas cuando se revisan componentes internos.",
      "En el frontal se pueden usar dobles lineas para representar placas de 18.5 mm.",
      "Laterales, piso y techo no son lineas simples: son placas.",
      "Los laterales no deben cortarse visualmente con estantes o baulera.",
      "Identificar los laterales de izquierda a derecha.",
      "Si techo de ordenador y piso de baulera coinciden, queda una sola pieza."
    ]
  },
  {
    title: "Planos de piezas",
    intro: "Cada pieza se revisa en su propia pagina o bloque.",
    items: [
      "Las piezas individuales llevan contorno simple, no doble.",
      "Cotas horizontales y verticales con lineas auxiliares claras.",
      "Las lineas auxiliares llegan exactamente al punto que cotan.",
      "Cotas mas chicas para evitar superposicion.",
      "Indicar material, color, cantidad y espesor.",
      "Mostrar perforaciones cuando corresponda."
    ]
  },
  {
    title: "Laterales",
    intro: "Reglas para laterales de placard.",
    items: [
      "Cada lateral tiene lado A y lado B.",
      "Lado A y lado B van como dibujos separados.",
      "Para estantes, baulera, techo/piso de cajonera y ordenador: dos perforaciones por lado correspondiente.",
      "Perforacion de estantes: Ø5 mm, indicada una sola vez como referencia.",
      "Primera perforacion a 28 mm desde el fondo.",
      "Segunda perforacion a 28 mm desde el frente de la pieza.",
      "La altura de perforacion es altura de pieza + 7 mm desde el piso."
    ]
  },
  {
    title: "Piso y techo",
    intro: "Regla especifica para placard.",
    items: [
      "Dibujar una linea de perforaciones donde va cada lateral terminal o interno.",
      "Lineas a 9 mm del borde izquierdo y derecho.",
      "Una linea centrada por cada lateral interno.",
      "Perforaciones medidas desde el fondo: 50 mm Ø5, 100 mm Ø8, 200 mm Ø8.",
      "Desde el frente: 50 mm Ø5 y 20 mm Ø8.",
      "Ejemplo placard 1000 mm con un lateral interno: 9 mm, 500 mm y 991 mm."
    ]
  },
  {
    title: "Estantes",
    intro: "Perforaciones propias del estante.",
    items: [
      "Marcar perforaciones Ø15 mm.",
      "Una a 28 mm desde atras.",
      "Una a 28 mm desde el frente.",
      "A 12 mm desde cada borde lateral.",
      "Cotas claras para ubicar cada perforacion."
    ]
  },
  {
    title: "Cajones",
    intro: "Ubicacion, frentes y guias.",
    items: [
      "Por defecto los cajones grandes van abajo y los chicos arriba.",
      "Separacion entre tapas: 3 mm.",
      "Cajon chico: lateral/trasera 100 mm, tapa 150 mm.",
      "Cajon grande placard: lateral/trasera 200 mm, tapa 300 mm.",
      "En bajo mesada la tapa grande usa 285 mm.",
      "El plano del lateral del cajon lleva linea central de guia.",
      "En el lateral del mueble se marca la altura de cada guia."
    ]
  },
  {
    title: "Percheros",
    intro: "Perforaciones de soporte.",
    items: [
      "Van al centro de la profundidad util.",
      "Primer agujero a 60 mm debajo del elemento superior.",
      "Segundo agujero a 25 mm del primero.",
      "Diametro Ø2 mm.",
      "Si hay dos percheros, el segundo va a mitad del espacio restante hacia abajo."
    ]
  },
  {
    title: "Botineros y extraibles",
    intro: "Componentes con guias o inclinacion.",
    items: [
      "Botinero inclinado 15 grados por defecto, ajustable.",
      "La inclinacion es en profundidad: atras sube y adelante baja.",
      "El frente de botinero mide 50 mm de alto y forma una L con el estante.",
      "El estante extraible forma una U con frente y trasera pegados a la base.",
      "Los extraibles llevan guias como cajon.",
      "Las guias se marcan al centro del canto de 18.5 mm.",
      "Ambos llevan filo en los cuatro bordes."
    ]
  },
  {
    title: "Profundidades",
    intro: "Diferencias segun tipo de puertas.",
    items: [
      "Con corredizas: laterales terminales, piso y techo mantienen profundidad total.",
      "Con corredizas: componentes internos quedan 100 mm menos profundos y pegados al fondo.",
      "Ejemplo 600 mm: laterales internos 500, estantes 498, lateral ordenador 498, estantes ordenador 496.",
      "Con batientes no se restan los primeros 100 mm."
    ]
  }
];

function PlansView({ form, session, onSavePlans, onBrief, onBack }) {
  const [mountingSizes, setMountingSizes] = useState(() => loadPlanStorage("imperio-v2-mounting-sizes", {}));
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [planEdits, setPlanEdits] = useState(() => form.planEdits || {});
  const [planEditHistory, setPlanEditHistory] = useState([]);
  const [savedPlanIds, setSavedPlanIds] = useState(() => form.savedPlanIds || []);
  const [draggingOperation, setDraggingOperation] = useState(null);
  const [dimensionMode, setDimensionMode] = useState(() => loadUserPlanDimensionMode(session));
  const placard = form.placard || DEFAULT_FORM.placard;
  const materials = calculateMaterialsFromForm(form);
  const plans = generatePiecePlans(form, materials, planEdits).map(plan => ({ ...plan, projectNumber: form.projectNumber }));
  const selectedPlan = plans.find(plan => plan.id === selectedPlanId) || plans[0];
  const selectedPlanIndex = Math.max(0, plans.findIndex(plan => plan.id === selectedPlan.id));

  function changeDimensionMode(mode) {
    setDimensionMode(saveUserPlanDimensionMode(session, mode));
  }

  function rememberPlanEdits(current) {
    setPlanEditHistory(history => [...history.slice(-24), current]);
  }

  function moveOperation(planId, operationId, patch) {
    setPlanEdits(current => {
      rememberPlanEdits(current);
      return {
        ...current,
        [planId]: {
          ...(current[planId] || {}),
          [operationId]: {
            ...(current[planId]?.[operationId] || {}),
            ...patch
          }
        }
      };
    });
    setSavedPlanIds(current => current.filter(id => id !== planId));
  }

  function addManualOperation(planId, operation) {
    setPlanEdits(current => {
      rememberPlanEdits(current);
      const currentPlanEdits = current[planId] || {};
      const manualOperations = Array.isArray(currentPlanEdits.__manualOperations) ? currentPlanEdits.__manualOperations : [];
      return {
        ...current,
        [planId]: {
          ...currentPlanEdits,
          __manualOperations: [...manualOperations, operation]
        }
      };
    });
    setSavedPlanIds(current => current.filter(id => id !== planId));
  }

  function deleteOperation(planId, operationId) {
    setPlanEdits(current => {
      rememberPlanEdits(current);
      const currentPlanEdits = current[planId] || {};
      const deletedOperations = Array.isArray(currentPlanEdits.__deletedOperations) ? currentPlanEdits.__deletedOperations : [];
      const manualOperations = Array.isArray(currentPlanEdits.__manualOperations) ? currentPlanEdits.__manualOperations : [];
      const nextPlanEdits = { ...currentPlanEdits };
      delete nextPlanEdits[operationId];
      return {
        ...current,
        [planId]: {
          ...nextPlanEdits,
          __manualOperations: manualOperations.filter(operation => operation.id !== operationId),
          __deletedOperations: Array.from(new Set([...deletedOperations, operationId]))
        }
      };
    });
    setSavedPlanIds(current => current.filter(id => id !== planId));
  }

  function moveDimensionOffset(planId, dimensionId, delta) {
    setPlanEdits(current => {
      rememberPlanEdits(current);
      const currentPlanEdits = current[planId] || {};
      const offsets = currentPlanEdits.__dimensionOffsets || {};
      const currentOffset = offsets[dimensionId] || { x: 0, y: 0 };
      return {
        ...current,
        [planId]: {
          ...currentPlanEdits,
          __dimensionOffsets: {
            ...offsets,
            [dimensionId]: {
              x: Math.round((Number(currentOffset.x) || 0) + Number(delta.x || 0)),
              y: Math.round((Number(currentOffset.y) || 0) + Number(delta.y || 0))
            }
          }
        }
      };
    });
    setSavedPlanIds(current => current.filter(id => id !== planId));
  }

  function moveDrawingOffset(planId, delta) {
    setPlanEdits(current => {
      rememberPlanEdits(current);
      const currentPlanEdits = current[planId] || {};
      const currentOffset = currentPlanEdits.__drawingOffset || { x: 0, y: 0 };
      return {
        ...current,
        [planId]: {
          ...currentPlanEdits,
          __drawingOffset: {
            x: Math.round((Number(currentOffset.x) || 0) + Number(delta.x || 0)),
            y: Math.round((Number(currentOffset.y) || 0) + Number(delta.y || 0))
          }
        }
      };
    });
    setSavedPlanIds(current => current.filter(id => id !== planId));
  }

  function moveEdgeOffset(planId, delta) {
    setPlanEdits(current => {
      rememberPlanEdits(current);
      const currentPlanEdits = current[planId] || {};
      const currentOffset = currentPlanEdits.__edgeOffset || { x: 0, y: 0 };
      return {
        ...current,
        [planId]: {
          ...currentPlanEdits,
          __edgeOffset: {
            x: Math.round((Number(currentOffset.x) || 0) + Number(delta.x || 0)),
            y: Math.round((Number(currentOffset.y) || 0) + Number(delta.y || 0))
          }
        }
      };
    });
    setSavedPlanIds(current => current.filter(id => id !== planId));
  }

  function undoPlanEdit() {
    setPlanEditHistory(history => {
      const previous = history[history.length - 1];
      if (!previous) return history;
      setPlanEdits(previous);
      setSavedPlanIds(current => current.filter(id => id !== selectedPlan.id));
      return history.slice(0, -1);
    });
  }

  function resetPlanEdits() {
    setPlanEdits(current => {
      const next = { ...current };
      delete next[selectedPlan.id];
      return next;
    });
    setSavedPlanIds(current => current.filter(id => id !== selectedPlan.id));
  }

  function saveCurrentPlan() {
    const nextIds = Array.from(new Set([...(form.savedPlanIds || []), selectedPlan.id]));
    const nextEdits = { ...form.planEdits };
    if (planEdits[selectedPlan.id]) nextEdits[selectedPlan.id] = planEdits[selectedPlan.id];
    else delete nextEdits[selectedPlan.id];
    setSavedPlanIds(current => Array.from(new Set([...current, selectedPlan.id])));
    onSavePlans(nextEdits, nextIds);
  }

  function saveAllPlans() {
    const nextIds = plans.map(plan => plan.id);
    setSavedPlanIds(nextIds);
    onSavePlans(planEdits, nextIds);
  }

  function goToPlan(direction) {
    if (!plans.length) return;
    const nextIndex = (selectedPlanIndex + direction + plans.length) % plans.length;
    setSelectedPlanId(plans[nextIndex].id);
  }

  return (
    <>
      <div className="page-head">
        <div>
          <span className="kicker">Planos tecnicos</span>
          <h2>Vista previa editable de planos</h2>
          <p>Revisa plano por plano antes de generar el PDF. Las perforaciones y guias se pueden mover arrastrando.</p>
        </div>
        <div className="plans-head-actions">
          <button type="button" className="secondary" onClick={onBrief}>Ficha de trabajo</button>
          <button type="button" className="secondary" onClick={onBack}>Volver a produccion</button>
          <button type="button" data-guide="save-plans" onClick={saveAllPlans}>Guardar todo</button>
        </div>
      </div>

      <section className="card plan-editor-card plan-editor-card-large">
        <div className="material-table-title">
          <div>
            <span className="kicker">Plano seleccionado</span>
            {selectedPlan.cabinetMount ? <MountingSpacePanel plan={selectedPlan} sizes={mountingSizes} onChange={sizes => {
              setMountingSizes(sizes);
              localStorage.setItem("imperio-v2-mounting-sizes", JSON.stringify(sizes));
            }} /> : null}
            {selectedPlan.hingeCount && (selectedPlan.length < 41 || selectedPlan.width < 220) ? <p role="status">La hoja no tiene espacio para el patrón de bisagras.</p> : null}
            {findMountingHoleConflicts([selectedPlan]).length ? <p role="status">Hay perforaciones de montaje superpuestas en este plano.</p> : null}
            <h3>{selectedPlan.number === 0 ? "Plano frontal del mueble" : `Plano ${selectedPlan.number}: ${selectedPlan.title}`}</h3>
          </div>
          <div className="plans-head-actions">
            <button type="button" className="ghost undo-button" disabled={!planEditHistory.length} onClick={undoPlanEdit} aria-label="Volver atras">↶</button>
            <button type="button" className="secondary plan-arrow-button" onClick={() => goToPlan(-1)} aria-label="Plano anterior">‹</button>
            <button type="button" className="secondary plan-arrow-button" onClick={() => goToPlan(1)} aria-label="Plano siguiente">›</button>
            <label className="plan-dimension-mode">
              Cotas · mi predeterminado
              <select value={dimensionMode} onChange={event => changeDimensionMode(event.target.value)} title="Se guarda como tu estilo de cotas predeterminado">
                <option value="chain">Encadenadas</option>
                <option value="origin">Desde origen</option>
                <option value="iram">IRAM base</option>
                <option value="compact">Compacta</option>
                <option value="table">Tabla</option>
                <option value="none">Sin cotas de perforacion</option>
              </select>
            </label>
            <button type="button" className="secondary" disabled={!planEdits[selectedPlan.id]} onClick={resetPlanEdits}>Reiniciar este plano</button>
            <button type="button" onClick={saveCurrentPlan}>{savedPlanIds.includes(selectedPlan.id) ? "Guardado" : "Guardar plano"}</button>
          </div>
        </div>

        <div className="plan-editor-layout">
          <div className="plan-list">
            {plans.map(plan => (
              <button
                type="button"
                key={plan.id}
                className={plan.id === selectedPlan.id ? "plan-list-item active" : "plan-list-item"}
                onClick={() => setSelectedPlanId(plan.id)}
              >
                <strong>{plan.number === 0 ? "Frontal" : `Plano ${plan.number}`}</strong>
                <span>{plan.title}</span>
                {plan.sourceModuleNames?.length ? (
                  <small className="plan-module-source">Modulo: {plan.sourceModuleNames.join(" · ")}</small>
                ) : null}
                <small>{Math.round(plan.length)} x {Math.round(plan.width)} mm · Cant. {plan.quantity}</small>
                <em>{savedPlanIds.includes(plan.id) ? "Guardado" : "Sin guardar"}</em>
              </button>
            ))}
          </div>

          <PiecePlanPreview
            plan={selectedPlan}
            placard={selectedPlan.memberPlacard || placard}
            draggingOperation={draggingOperation}
            setDraggingOperation={setDraggingOperation}
            moveOperation={moveOperation}
            addManualOperation={addManualOperation}
            deleteOperation={deleteOperation}
            dimensionOffsets={planEdits[selectedPlan.id]?.__dimensionOffsets || {}}
            moveDimensionOffset={moveDimensionOffset}
            drawingOffset={planEdits[selectedPlan.id]?.__drawingOffset || { x: 0, y: 0 }}
            moveDrawingOffset={moveDrawingOffset}
            edgeOffset={planEdits[selectedPlan.id]?.__edgeOffset || { x: 0, y: 0 }}
            moveEdgeOffset={moveEdgeOffset}
            dimensionMode={dimensionMode}
            onPrevPlan={() => goToPlan(-1)}
            onNextPlan={() => goToPlan(1)}
          />
        </div>
      </section>
    </>
  );
}

function MountingSpacePanel({ plan, sizes, onChange }) {
  const guide = Boolean(plan.cabinetMount.guideLength);
  const key = guide ? "guideHeight" : "hingeHeight";
  const result = checkCabinetMountingSpace(plan, sizes);
  return <div aria-live="polite">
    {result.issues.length ? <ul className="editor-notice">{result.issues.map((issue, index) => <li key={index}>{issue}</li>)}</ul> : null}
    {result.missing ? <p>Espacio físico sin verificar: falta la altura del herraje.</p>
      : !result.issues.length ? <p>Sin interferencias en la comprobación del lateral.</p> : null}
    <details>
      <summary>Medida del herraje</summary>
      <label>{guide ? "Altura total de la guía" : "Altura libre de la bisagra al abrir"} (mm)
        <input type="number" min="1" step="0.1" value={sizes[key] ?? ""} onChange={event => onChange({ ...sizes, [key]: event.target.value })} />
      </label>
    </details>
  </div>;
}

function loadPlanStorage(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key) || "null") || fallback;
  } catch {
    return fallback;
  }
}

function planDimensionModeStorageKey(session = loadSession()) {
  const userId = String(session?.email || "usuario-local").trim().toLowerCase();
  return `${PLAN_DIMENSION_MODE_PREFIX}:${encodeURIComponent(userId)}`;
}

function loadUserPlanDimensionMode(session = loadSession()) {
  const stored = localStorage.getItem(planDimensionModeStorageKey(session));
  return PLAN_DIMENSION_MODES.includes(stored) ? stored : "chain";
}

function saveUserPlanDimensionMode(session, mode) {
  const safeMode = PLAN_DIMENSION_MODES.includes(mode) ? mode : "chain";
  localStorage.setItem(planDimensionModeStorageKey(session), safeMode);
  return safeMode;
}

function renderPlanSvgsForExport(plans, placard, planEdits = {}, dimensionMode = "chain") {
  return plans.map(plan => {
    const html = renderToStaticMarkup(
      <PiecePlanPreview
        plan={plan}
        placard={plan.memberPlacard || placard}
        draggingOperation={null}
        setDraggingOperation={() => {}}
        moveOperation={() => {}}
        addManualOperation={() => {}}
        deleteOperation={() => {}}
        dimensionOffsets={planEdits[plan.id]?.__dimensionOffsets || {}}
        moveDimensionOffset={() => {}}
        drawingOffset={planEdits[plan.id]?.__drawingOffset || { x: 0, y: 0 }}
        moveDrawingOffset={() => {}}
        edgeOffset={planEdits[plan.id]?.__edgeOffset || { x: 0, y: 0 }}
        moveEdgeOffset={() => {}}
        dimensionMode={PLAN_DIMENSION_MODES.includes(dimensionMode) ? dimensionMode : "chain"}
        onPrevPlan={() => {}}
        onNextPlan={() => {}}
      />
    );
    const svg = html.match(/<svg[\s\S]*<\/svg>/)?.[0] || "";
    if (!svg) throw new Error(`No se pudo preparar el plano "${plan.title}" para el PDF.`);
    return {
      planId: plan.id,
      title: plan.title,
      number: plan.number,
      svg: preparePlanSvgForExport(svg)
    };
  });
}

function preparePlanSvgForExport(svg) {
  const viewBox = svg.match(/viewBox="([^"]+)"/)?.[1] || "0 0 720 940";
  const [, , width = "720", height = "940"] = viewBox.split(/\s+/);
  const cleaned = svg
    .replace(/\sstyle="[^"]*"/, "")
    .replace(/<circle[^>]*class="operation-hit-area"[^>]*\/>/g, "")
    .replace(/<circle[^>]*class="operation-hit-area"[^>]*><\/circle>/g, "")
    .replace(/<svg([^>]*)>/, `<svg$1 xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">`);
  return cleaned.replace(/<svg([^>]*)>/, `<svg$1><style>${PLAN_EXPORT_SVG_CSS}</style>`);
}

const PLAN_EXPORT_SVG_CSS = `
  text{font-family:Arial,sans-serif;fill:#111}
  .plan-sheet-bg{fill:#fff;stroke:#111;stroke-width:1}
  .plan-sheet-margin{display:none}
  .plan-title-block .rotulo-frame,.plan-title-block line{fill:none;stroke:#111;stroke-width:1}
  .piece-outline,.side-edge-preview rect{fill:none;stroke:#111;stroke-width:2}
  .manual-notch path{fill:none;stroke:#222;stroke-width:1.6;stroke-dasharray:5 4}
  .manual-notch text{font-size:11px;font-weight:700}
  .dimension-line line,.operation-dimensions line,.plan-operation line,.side-edge-preview line{stroke:#666;stroke-width:.9}
  .dimension-helper,.operation-helper,.plan-helper-line,.edge-helper{stroke:#888;stroke-width:.7}
  .dimension-arrow{fill:#666;stroke:none}
  .plan-operation circle,.side-edge-preview circle{fill:#fff;stroke:#111;stroke-width:.85}
  .operation-hit-area{fill:transparent;stroke:transparent}
  .front-plan-outline{fill:#fff;stroke:#111;stroke-width:1.4}
  .front-plan-board-fill,.front-plan-organizer-fill{fill:#d8f1ec;stroke:#111;stroke-width:.9}
  .front-plan-board,.front-plan-baulera,.front-plan-shelf,.front-plan-drawer-top{stroke:#111;stroke-width:2}
  .front-plan-drawer{fill:#eadcc0;stroke:#111;stroke-width:1}
  .front-plan-perchero{stroke:#111;stroke-width:2.4}
  .front-plan-cell-label,.front-plan-small-label,.front-plan-lateral-label text,.plan-label,.front-marker text,.plan-title-block text{fill:#111}
  .front-plan-lateral-label line{stroke:#8f8f8f}
  .plan-title-block .rotulo-head{font-size:9.5px;font-weight:800}
  .plan-title-block .rotulo-small{font-size:8.5px;font-weight:700}
  .plan-title-block .rotulo-value{font-size:9px;font-weight:700}
  .plan-title-block .rotulo-project{font-size:12px;font-weight:800}
  .operation-table-bg{fill:#fff;stroke:#111;stroke-width:.8}
  .operation-table-line{stroke:#111;stroke-width:.6}
  .operation-table-mode text{font-size:7.5px;fill:#111}
  .operation-table-title,.operation-table-head{font-weight:800}
  .operation-ref-marker rect{fill:#fff;stroke:#111;stroke-width:.6}
  .operation-ref-marker text{font-size:7px;font-weight:800;fill:#111}
`;

function PiecePlanPreview({ plan, placard, draggingOperation, setDraggingOperation, moveOperation, addManualOperation, deleteOperation, dimensionOffsets = {}, moveDimensionOffset, drawingOffset = { x: 0, y: 0 }, moveDrawingOffset, edgeOffset = { x: 0, y: 0 }, moveEdgeOffset, dimensionMode = "chain", onPrevPlan, onNextPlan }) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [panning, setPanning] = useState(null);
  const [draggingDimension, setDraggingDimension] = useState(null);
  const [draggingDrawing, setDraggingDrawing] = useState(null);
  const [selectedOperationId, setSelectedOperationId] = useState("");
  const [newOperation, setNewOperation] = useState({ x: "", y: "", diameter: 5 });
  const isLandscape = plan.sheet.width > plan.sheet.height;
  const viewBox = isLandscape ? { x: 0, y: 0, width: 980, height: 660 } : { x: 0, y: 0, width: 720, height: 940 };
  const titleBlockHeight = 126;
  const titleBlockTop = planTitleBlockTop(viewBox);
  const axes = getPlanAxes(plan);
  const operationLayout = getOperationLayout(plan, dimensionMode);
  const sideMargin = dimensionMode === "table" ? 122 : 140;
  const drawing = fitRect(
    axes.xMax,
    axes.yMax,
    viewBox.width - operationLayout.sideReserve - sideMargin,
    viewBox.height - titleBlockHeight - operationLayout.topReserve - 145
  );
  const defaultY = Math.round((viewBox.height - titleBlockHeight - drawing.height) / 2) + operationLayout.topOffset;
  const baseOrigin = {
    x: dimensionMode === "table" ? 74 : Math.round((viewBox.width - drawing.width) / 2),
    y: plan.kind === "side" ? Math.min(defaultY, titleBlockTop - drawing.height - SIDE_EDGE_CLEARANCE) : defaultY
  };
  const origin = {
    x: baseOrigin.x + Number(drawingOffset.x || 0),
    y: baseOrigin.y + Number(drawingOffset.y || 0)
  };
  const sideFront = plan.kind === "side" ? getSideFrontDirection(plan.title) : "";
  const verticalDimensionX = dimensionMode !== "table" && plan.kind === "side" && sideFront === "left"
    ? origin.x + drawing.width + 34
    : origin.x - 34;
  const verticalHelperFromX = verticalDimensionX > origin.x ? origin.x + drawing.width : origin.x;
  const scrollScale = Math.max(1, zoom);

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setPanning(null);
    setDraggingDimension(null);
    setDraggingDrawing(null);
    setSelectedOperationId("");
  }, [plan.id]);

  function toSvgPoint(event) {
    const svg = event.currentTarget?.tagName?.toLowerCase() === "svg"
      ? event.currentTarget
      : event.currentTarget?.ownerSVGElement || event.target?.ownerSVGElement;
    const rect = svg.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * viewBox.width,
      y: ((event.clientY - rect.top) / rect.height) * viewBox.height
    };
  }

  function toPlanPoint(svgPoint) {
    const rawX = (svgPoint.x - pan.x - origin.x) / drawing.scale;
    const rawY = (svgPoint.y - pan.y - origin.y) / drawing.scale;
    const planX = isMirroredSidePlan(plan) || isMirroredDoorPlan(plan) ? axes.xMax - rawX : rawX;
    const planY = plan.kind === "side" || plan.kind === "floor-top" || plan.kind === "door" ? axes.yMax - rawY : rawY;
    return {
      x: clamp(Math.round(planX), 0, axes.xMax),
      y: clamp(Math.round(planY), 0, axes.yMax)
    };
  }

  function operationPoint(operation) {
    if (operation.type === "guide-line") {
      return {
        x: ((Number(operation.x1) + Number(operation.x2)) / 2),
        y: Number(operation.y1)
      };
    }
    return { x: Number(operation.x), y: Number(operation.y) };
  }

  function operationToSvg(operation) {
    const point = operationPoint(operation);
    const visualX = isMirroredSidePlan(plan) || isMirroredDoorPlan(plan) ? axes.xMax - point.x : point.x;
    const visualY = plan.kind === "side" || plan.kind === "floor-top" || plan.kind === "door" ? axes.yMax - point.y : point.y;
    return {
      x: origin.x + visualX * drawing.scale,
      y: origin.y + visualY * drawing.scale
    };
  }

  function onPointerMove(event) {
    if (draggingDrawing && draggingDrawing.planId === plan.id) {
      const point = toSvgPoint(event);
      const mover = draggingDrawing.target === "edge" ? moveEdgeOffset : moveDrawingOffset;
      mover?.(plan.id, {
        x: point.x - draggingDrawing.startX,
        y: point.y - draggingDrawing.startY
      });
      setDraggingDrawing(current => current ? { ...current, startX: point.x, startY: point.y } : current);
      return;
    }
    if (draggingDimension && draggingDimension.planId === plan.id) {
      const point = toSvgPoint(event);
      const delta = {
        x: point.x - draggingDimension.startX,
        y: point.y - draggingDimension.startY
      };
      moveDimensionOffset?.(plan.id, draggingDimension.dimensionId, delta);
      setDraggingDimension(current => current ? { ...current, startX: point.x, startY: point.y } : current);
      return;
    }
    if (panning) {
      const point = toSvgPoint(event);
      setPan({
        x: panning.baseX + point.x - panning.startX,
        y: panning.baseY + point.y - panning.startY
      });
      return;
    }
    if (!draggingOperation || draggingOperation.planId !== plan.id) return;
    if (!draggingOperation.active) {
      const distance = Math.hypot(event.clientX - draggingOperation.clientX, event.clientY - draggingOperation.clientY);
      if (distance < 6) return;
      setDraggingOperation(current => current ? { ...current, active: true } : current);
    }
    const point = toPlanPoint(toSvgPoint(event));
    const operation = plan.operations.find(item => item.id === draggingOperation.operationId);
    if (!operation) return;
    if (operation.type === "guide-line") {
      moveOperation(plan.id, operation.id, { y1: point.y, y2: point.y });
      return;
    }
    moveOperation(plan.id, operation.id, point);
  }

  function stopDrag() {
    setDraggingOperation(null);
    setPanning(null);
    setDraggingDimension(null);
    setDraggingDrawing(null);
  }

  function startPan(event) {
    if (event.target.closest(".draggable-operation, .draggable-dimension, .draggable-piece-outline, .draggable-edge-preview")) return;
    setSelectedOperationId("");
    const point = toSvgPoint(event);
    setPanning({ startX: point.x, startY: point.y, baseX: pan.x, baseY: pan.y });
  }

  const selectedOperation = plan.operations.find(operation => operation.id === selectedOperationId);

  function createManualHole() {
    if (!addManualOperation) return;
    const x = clamp(Number(newOperation.x) || 0, 0, axes.xMax);
    const y = clamp(Number(newOperation.y) || 0, 0, axes.yMax);
    const diameter = Math.max(1, Number(newOperation.diameter) || 5);
    const id = `manual-${Date.now()}`;
    addManualOperation(plan.id, {
      id,
      type: "hole",
      x,
      y,
      diameter,
      label: "Perforacion manual"
    });
    setSelectedOperationId(id);
    setNewOperation({ x: "", y: "", diameter });
  }

  function deleteSelectedOperation() {
    if (!selectedOperation || !deleteOperation) return;
    deleteOperation(plan.id, selectedOperation.id);
    setSelectedOperationId("");
  }

  return (
    <div className="piece-plan-preview">
      <div className="plan-zoom-toolbar">
        <button type="button" className="secondary" onClick={() => setZoom(value => Math.max(.65, Number((value - .15).toFixed(2))))}>-</button>
        <span>Zoom {Math.round(zoom * 100)}%</span>
        <button type="button" className="secondary" onClick={() => setZoom(value => Math.min(2.8, Number((value + .15).toFixed(2))))}>+</button>
        <button type="button" className="ghost" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>Centrar</button>
      </div>
      <div className="plan-svg-scroll">
      <button type="button" className="plan-side-arrow plan-side-arrow-left" onClick={onPrevPlan} aria-label="Plano anterior">‹</button>
      <button type="button" className="plan-side-arrow plan-side-arrow-right" onClick={onNextPlan} aria-label="Plano siguiente">›</button>
      <svg
        viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
        className={panning ? "plan-panning" : ""}
        style={{
          width: `${Math.round(viewBox.width * scrollScale)}px`,
          height: `${Math.round(viewBox.height * scrollScale)}px`,
          maxWidth: "none",
          maxHeight: "none"
        }}
        onPointerDown={startPan}
        onPointerMove={onPointerMove}
        onPointerUp={stopDrag}
        onPointerLeave={stopDrag}
      >
        <g transform={`translate(${pan.x} ${pan.y})`}>
          <rect className="plan-sheet-bg" x="8" y="8" width={viewBox.width - 16} height={viewBox.height - 16} />
          <PlanTitleBlock viewBox={viewBox} plan={plan} />

          {plan.kind === "front-plan" ? (
            <FrontPlanDrawing plan={plan} placard={placard} origin={origin} drawing={drawing} />
          ) : plan.kind === "perspective-plan" ? (
            <PerspectivePlanDrawing plan={plan} origin={origin} drawing={drawing} />
          ) : plan.kind === "kitchen-front-plan" ? (
            <KitchenFrontPlanDrawing plan={plan} origin={origin} drawing={drawing} />
          ) : (
            <>
              <rect
                className="piece-outline draggable-piece-outline"
                x={origin.x}
                y={origin.y}
                width={drawing.width}
                height={drawing.height}
                onPointerDown={event => {
                  event.preventDefault();
                  event.stopPropagation();
                  event.currentTarget.setPointerCapture?.(event.pointerId);
                  const point = toSvgPoint(event);
                  setDraggingDrawing({ planId: plan.id, target: "drawing", startX: point.x, startY: point.y });
                }}
              />
              <ManualNotchDrawing plan={plan} origin={origin} drawing={drawing} />
              {plan.ledGrooves?.map((groove, index) => {
                const mirrored = isMirroredSidePlan(plan) || plan.kind === "floor-top";
                const center = mirrored ? axes.xMax - groove.center : groove.center;
                const horizontalWidth = groove.width * drawing.scale;
                const edge = groove.face === "canto inferior";
                const bottom = origin.y + drawing.height;
                const y = edge ? bottom - 8 * drawing.scale : origin.y;
                return <g key={groove.face}>
                  <rect x={origin.x + center * drawing.scale - horizontalWidth / 2} y={y}
                    width={horizontalWidth} height={edge ? 8 * drawing.scale : drawing.height}
                    fill="none" stroke="currentColor" strokeDasharray="4 3" />
                  <text x={origin.x} y={bottom + 36 + index * 15} className="plan-label">
                    LED · {groove.face} · {groove.width} × {groove.depth} · eje a {groove.center} del fondo
                  </text>
                </g>;
              })}
              {plan.backGroove && (() => {
                const backOnRight = plan.kind === "floor-top" || getSideFrontDirection(plan.title) === "left";
                const start = backOnRight ? plan.width - plan.backGroove.offset - plan.backGroove.width : plan.backGroove.offset;
                const grooveX = origin.x + start / plan.width * drawing.width;
                return <g>
                  <rect x={grooveX} y={origin.y} width={Math.max(1, plan.backGroove.width / plan.width * drawing.width)}
                    height={drawing.height} fill="none" stroke="currentColor" strokeDasharray="4 3" />
                  <text x={origin.x + 5} y={origin.y + drawing.height + 17} className="plan-label">Ranura desde fondo: 15 · ancho 4 · profundidad 8</text>
                </g>;
              })()}
              <EditableDimensionLine
                id="general-ancho"
                offsets={dimensionOffsets}
                onDragStart={(event, dimensionId) => {
                  event.preventDefault();
                  event.stopPropagation();
                  event.currentTarget.setPointerCapture?.(event.pointerId);
                  const point = toSvgPoint(event);
                  setDraggingDimension({ planId: plan.id, dimensionId, startX: point.x, startY: point.y });
                }}
                x1={origin.x}
                y1={origin.y - 22}
                x2={origin.x + drawing.width}
                y2={origin.y - 22}
                label={`${Math.round(axes.xMax)}`}
              />
              <EditableDimensionLine
                id="general-alto"
                offsets={dimensionOffsets}
                onDragStart={(event, dimensionId) => {
                  event.preventDefault();
                  event.stopPropagation();
                  event.currentTarget.setPointerCapture?.(event.pointerId);
                  const point = toSvgPoint(event);
                  setDraggingDimension({ planId: plan.id, dimensionId, startX: point.x, startY: point.y });
                }}
                x1={verticalDimensionX}
                y1={origin.y}
                x2={verticalDimensionX}
                y2={origin.y + drawing.height}
                label={`${Math.round(axes.yMax)}`}
                vertical
                helperFromX={verticalHelperFromX}
              />
              {plan.front ? <FrontMarker plan={plan} origin={origin} drawing={drawing} /> : null}
              {plan.kind === "side" ? (
                <SideEdgePreview
                  plan={plan}
                  origin={origin}
                  drawing={drawing}
                  axes={axes}
                  offset={edgeOffset}
                  onDragStart={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    event.currentTarget.setPointerCapture?.(event.pointerId);
                    const point = toSvgPoint(event);
                    setDraggingDrawing({ planId: plan.id, target: "edge", startX: point.x, startY: point.y });
                  }}
                />
              ) : null}
              {plan.operations.map(operation => (
                <PlanOperation
                  key={operation.id}
                  operation={operation}
                  point={operationToSvg(operation)}
                  origin={origin}
                  drawing={drawing}
                  axes={axes}
                  isSidePlan={plan.kind === "side"}
                  selected={selectedOperationId === operation.id}
                  showDiameterLabel={dimensionMode !== "table"}
                  diameterLabelOffset={dimensionOffsets[`diametro-${operation.id}`] || {}}
                  onDiameterLabelDrag={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    event.currentTarget.setPointerCapture?.(event.pointerId);
                    const point = toSvgPoint(event);
                    setDraggingDimension({ planId: plan.id, dimensionId: `diametro-${operation.id}`, startX: point.x, startY: point.y });
                  }}
                  onSelect={() => setSelectedOperationId(operation.id)}
                  onDragStart={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    event.currentTarget.setPointerCapture?.(event.pointerId);
                    setSelectedOperationId(operation.id);
                    setDraggingOperation({ planId: plan.id, operationId: operation.id, clientX: event.clientX, clientY: event.clientY, active: false });
                  }}
                />
              ))}
              <PlanOperationDimensions
                plan={plan}
                operations={plan.operations}
                origin={origin}
                drawing={drawing}
                axes={axes}
                viewBox={viewBox}
                operationToSvg={operationToSvg}
                offsets={dimensionOffsets}
                mode={dimensionMode}
                onDragStart={(event, dimensionId) => {
                  event.preventDefault();
                  event.stopPropagation();
                  event.currentTarget.setPointerCapture?.(event.pointerId);
                  const point = toSvgPoint(event);
                  setDraggingDimension({ planId: plan.id, dimensionId, startX: point.x, startY: point.y });
                }}
              />
            </>
          )}
        </g>
      </svg>
      </div>

      <div className="plan-operation-panel">
        <strong>{selectedOperation ? "Herramientas" : "Selecciona una perforacion"}</strong>
        {plan.operations.length ? [selectedOperation].filter(Boolean).map(operation => {
          const point = operationPoint(operation);
          return (
            <label key={operation.id} className="operation-edit-row">
              <span>{operation.type === "hole" ? `\u00d8${operation.diameter}` : operation.label}</span>
              <input
                type="number"
                value={Math.round(point.x)}
                onChange={event => {
                  const value = Number(event.target.value) || 0;
                  if (operation.type === "guide-line") return;
                  moveOperation(plan.id, operation.id, { x: clamp(value, 0, axes.xMax) });
                }}
                disabled={operation.type === "guide-line"}
                aria-label="Posicion X"
              />
              <input
                type="number"
                value={Math.round(point.y)}
                onChange={event => {
                  const value = Number(event.target.value) || 0;
                  if (operation.type === "guide-line") {
                    moveOperation(plan.id, operation.id, { y1: clamp(value, 0, axes.yMax), y2: clamp(value, 0, axes.yMax) });
                    return;
                  }
                  moveOperation(plan.id, operation.id, { y: clamp(value, 0, axes.yMax) });
                }}
                aria-label="Posicion Y"
              />
              {operation.type === "hole" ? (
                <input
                  type="number"
                  value={Number(operation.diameter || 1)}
                  min="1"
                  onChange={event => moveOperation(plan.id, operation.id, { diameter: Math.max(1, Number(event.target.value) || 1) })}
                  aria-label="Diametro"
                />
              ) : null}
              <button type="button" className="danger small-action" onClick={deleteSelectedOperation}>Eliminar</button>
            </label>
          );
        }) : <span>Este plano queda solo con cotas generales por ahora.</span>}
        <div className="operation-add-row">
          <span>Nueva perforacion</span>
          <input
            type="number"
            value={newOperation.x}
            onChange={event => setNewOperation(current => ({ ...current, x: event.target.value }))}
            placeholder="Ancho/X"
            aria-label="Nueva perforacion ancho"
          />
          <input
            type="number"
            value={newOperation.y}
            onChange={event => setNewOperation(current => ({ ...current, y: event.target.value }))}
            placeholder="Alto/Y"
            aria-label="Nueva perforacion alto"
          />
          <input
            type="number"
            value={newOperation.diameter}
            onChange={event => setNewOperation(current => ({ ...current, diameter: event.target.value }))}
            placeholder="Diam."
            aria-label="Nueva perforacion diametro"
          />
          <button type="button" className="secondary" onClick={createManualHole}>Agregar</button>
        </div>
      </div>
    </div>
  );
}

function ManualNotchDrawing({ plan, origin, drawing }) {
  const floorTop = plan.kind === "floor-top";
  return (plan.manualNotches || []).map((notch, index) => {
    if (!(notch.width > 0 && notch.width < plan.length && notch.depth > 0 && notch.depth < plan.width)) return null;
    const left = notch.side === "izquierda";
    const x = floorTop || !left ? origin.x + drawing.width : origin.x;
    const y = floorTop && (left !== (plan.floorTopRole === "top")) ? origin.y + drawing.height : origin.y;
    const dx = (floorTop ? -notch.depth : (left ? notch.width : -notch.width)) * drawing.scale;
    const dy = (floorTop ? (y === origin.y ? notch.width : -notch.width) : notch.depth) * drawing.scale;
    return <g className="manual-notch" key={index} pointerEvents="none">
      <path d={`M ${x + dx} ${y} V ${y + dy} H ${x}`} />
      <text x={origin.x} y={origin.y + drawing.height + 18 + index * 14}>
        {notch.name}: corte manual trasero {notch.side}, {notch.width} × {notch.depth} mm
      </text>
    </g>;
  });
}

function getPlanAxes(plan) {
  if (plan.kind === "side") {
    return {
      xMax: Number(plan.width || 1),
      yMax: Number(plan.length || 1)
    };
  }
  if (plan.kind === "drawer-side") {
    return {
      xMax: Number(plan.width || 1),
      yMax: Number(plan.length || 1)
    };
  }
  if (plan.kind === "floor-top") {
    return {
      xMax: Number(plan.width || 1),
      yMax: Number(plan.length || 1)
    };
  }
  return {
    xMax: Number(plan.length || 1),
    yMax: Number(plan.width || 1)
  };
}

function getOperationLayout(plan, dimensionMode = "chain") {
  if (dimensionMode === "table") {
    return {
      topReserve: 34,
      sideReserve: 236,
      topOffset: 34
    };
  }
  if (plan.kind === "floor-top") {
    const holes = (plan.operations || []).filter(operation => operation.type === "hole");
    const uniqueDepths = new Set(holes.map(operation => Math.round(Number(operation.x || 0))));
    const uniqueLines = new Set(holes.map(operation => Math.round(Number(operation.y || 0))));
    return {
      topReserve: Math.min(150, 54 + Math.max(0, uniqueDepths.size - 1) * 14),
      sideReserve: Math.min(310, 150 + Math.ceil(uniqueLines.size / 2) * 16),
      topOffset: 48
    };
  }
  if (plan.kind !== "side") return { topReserve: 0, sideReserve: 190, topOffset: 10 };
  const holes = (plan.operations || []).filter(operation => operation.type === "hole");
  const uniqueDepths = new Set(holes.map(operation => Math.round(Number(operation.x || 0))));
  const uniqueHeights = new Set(holes.map(operation => Math.round(Number(operation.y || 0))));
  return {
    topReserve: Math.min(170, 64 + Math.max(0, uniqueDepths.size - 1) * 15),
    sideReserve: Math.min(330, 150 + Math.ceil(uniqueHeights.size / 2) * 18),
    topOffset: 52
  };
}

function PlanOperation({ operation, point, origin, drawing, axes, isSidePlan, selected, showDiameterLabel = true, diameterLabelOffset = {}, onDiameterLabelDrag, onSelect, onDragStart }) {
  if (operation.type === "guide-line") {
    return (
      <g className={selected ? "plan-operation draggable-operation selected" : "plan-operation draggable-operation"} onClick={onSelect} onPointerDown={onDragStart}>
        <line x1={origin.x} y1={point.y} x2={origin.x + drawing.width} y2={point.y} />
        <text x={point.x + 10} y={point.y - 8}>{operation.label}</text>
      </g>
    );
  }

  const diameter = Math.max(1, Number(operation.diameter || 5));
  const minRadius = diameter <= 2 ? .75 : diameter <= 5 ? 1.2 : diameter <= 8 ? 1.8 : 2.4;
  const maxRadius = diameter <= 2 ? 2.2 : diameter <= 5 ? 4.4 : diameter <= 8 ? 6.2 : 11;
  const visibleRadius = clamp((diameter * drawing.scale) / 2, minRadius, maxRadius);
  const hitRadius = Math.max(12, visibleRadius + 7);
  const diameterLabelX = point.x + visibleRadius + 24 + Number(diameterLabelOffset.x || 0);
  const diameterLabelY = point.y - visibleRadius - 16 + Number(diameterLabelOffset.y || 0);

  return (
    <g className={selected ? "plan-operation draggable-operation selected" : "plan-operation draggable-operation"} onClick={onSelect} onPointerDown={onDragStart}>
      <circle className="operation-hit-area" cx={point.x} cy={point.y} r={hitRadius} fill="transparent" stroke="transparent" strokeWidth="0" opacity="0" />
      <circle cx={point.x} cy={point.y} r={visibleRadius} />
      {operation.hideDiameterLabel || !showDiameterLabel ? null : (
        <text
          className="draggable-dimension operation-diameter-label"
          x={diameterLabelX}
          y={diameterLabelY}
          onPointerDown={onDiameterLabelDrag}
        >
          Ø{operation.diameter}
        </text>
      )}
    </g>
  );
}

function PlanOperationDimensions({ plan, operations, origin, drawing, axes, viewBox, operationToSvg, offsets = {}, mode = "chain", onDragStart }) {
  const holes = operations
    .filter(operation => operation.type === "hole")
    .map(operation => ({ operation, point: operationToSvg(operation) }));

  if (!holes.length || mode === "none") return null;

  const floorY = origin.y + drawing.height;
  const rightX = origin.x + drawing.width;
  const isMirrored = isMirroredSidePlan(plan) || isMirroredDoorPlan(plan);
  const depthOriginX = isMirrored ? rightX : origin.x;
  const isFloorTop = plan.kind === "floor-top";
  const dimensionHoles = holes;
  const uniqueDepths = [];
  const uniqueHeights = [];

  dimensionHoles.forEach(item => {
    const x = Math.round(Number(item.operation.x || 0));
    if (!uniqueDepths.some(depth => depth.x === x)) {
      uniqueDepths.push({ ...item, x });
    }
    const y = Math.round(Number(item.operation.y || 0));
    if (!uniqueHeights.some(height => height.y === y)) {
      uniqueHeights.push({ ...item, y });
    }
  });

  uniqueDepths.sort((a, b) => a.x - b.x);
  uniqueHeights.sort((a, b) => a.y - b.y);

  if (mode === "table") {
    return (
      <PlanOperationTable
        holes={holes}
        origin={origin}
        drawing={drawing}
        viewBox={viewBox}
      />
    );
  }

  if (mode !== "chain") {
    const compactDepths = mode === "compact" ? compactDimensionItems(uniqueDepths, "x") : uniqueDepths;
    const compactHeights = mode === "compact" ? compactDimensionItems(uniqueHeights, "y") : uniqueHeights;
    const iramSpacing = mode === "iram" ? 24 : 18;
    const topBase = mode === "iram" ? Math.max(38, origin.y - 70) : Math.max(42, origin.y - 46);
    const sideBase = mode === "iram" ? rightX + 54 : rightX + 34;

    return (
      <g className={`operation-dimensions dimension-mode-${mode}`}>
        {compactDepths.map((item, index) => {
          const dimensionId = `depth-${mode}-${item.x}`;
          const offset = offsets[dimensionId] || {};
          const dimY = topBase - index * iramSpacing + Number(offset.y || 0);
          const endX = item.point.x;
          const labelX = depthOriginX + (endX - depthOriginX) / 2 + Number(offset.x || 0);
          return (
            <g key={dimensionId}>
              <line className="operation-helper" x1={depthOriginX} y1={floorY} x2={depthOriginX} y2={dimY} />
              <line className="operation-helper" x1={endX} y1={item.point.y} x2={endX} y2={dimY} />
              <ArrowDimension className="operation-dimension" x1={depthOriginX} y1={dimY} x2={endX} y2={dimY} />
              <text className="draggable-dimension" x={labelX} y={dimY - 4} onPointerDown={event => onDragStart?.(event, dimensionId)}>{Math.round(item.x)}</text>
            </g>
          );
        })}
        {compactHeights.map((item, index) => {
          const dimensionId = `height-${mode}-${item.y}`;
          const offset = offsets[dimensionId] || {};
          const useRight = mode === "iram" ? true : index % 2 === 0;
          const sideIndex = mode === "iram" ? index : Math.floor(index / 2);
          const dimX = (useRight ? Math.min(viewBox.width - 54, sideBase + sideIndex * iramSpacing) : Math.max(54, origin.x - 34 - sideIndex * iramSpacing)) + Number(offset.x || 0);
          const labelY = floorY + (item.point.y - floorY) / 2 + Number(offset.y || 0);
          return (
            <g key={dimensionId}>
              <line className="operation-helper" x1={origin.x} y1={floorY} x2={dimX} y2={floorY} />
              <line className="operation-helper" x1={item.point.x} y1={item.point.y} x2={dimX} y2={item.point.y} />
              <ArrowDimension className="operation-dimension" x1={dimX} y1={floorY} x2={dimX} y2={item.point.y} />
              <text className="draggable-dimension" x={useRight ? dimX + 5 : dimX - 5} y={labelY} textAnchor={useRight ? "start" : "end"} onPointerDown={event => onDragStart?.(event, dimensionId)}>{Math.round(item.y)}</text>
            </g>
          );
        })}
      </g>
    );
  }

  const chainDepths = [{ x: 0, point: { x: depthOriginX, y: origin.y + drawing.height } }, ...uniqueDepths];
  const chainHeights = [{ y: 0, point: { x: origin.x, y: floorY } }, ...uniqueHeights];
  const topRows = Math.max(1, chainDepths.length - 1);
  const topSpacing = Math.min(18, Math.max(10, (origin.y - 84) / topRows));

  return (
    <g className="operation-dimensions">
      {chainDepths.slice(1).map((item, index) => {
        const previous = chainDepths[index];
        const segment = Math.max(0, item.x - previous.x);
        if (segment <= 0) return null;
        const dimensionId = `depth-chain-${previous.x}-${item.x}`;
        const offset = offsets[dimensionId] || {};
        const baseDimY = isFloorTop
          ? (index % 2 === 0 ? Math.max(44, origin.y - 40 - Math.floor(index / 2) * 18) : Math.min(origin.y + drawing.height + 52, origin.y + drawing.height + 24 + Math.floor(index / 2) * 18))
          : Math.max(44, origin.y - 44 - index * topSpacing);
        const dimY = baseDimY + Number(offset.y || 0);
        const labelX = previous.point.x + (item.point.x - previous.point.x) / 2 + Number(offset.x || 0);
        return (
          <g key={`x-${previous.x}-${item.x}`}>
            <line className="operation-helper" x1={previous.point.x} y1={previous.point.y} x2={previous.point.x} y2={dimY} />
            <line className="operation-helper" x1={item.point.x} y1={item.point.y} x2={item.point.x} y2={dimY} />
            <ArrowDimension className="operation-dimension" x1={previous.point.x} y1={dimY} x2={item.point.x} y2={dimY} />
            <text className="draggable-dimension" x={labelX} y={dimY < origin.y ? dimY - 4 : dimY + 12} onPointerDown={event => onDragStart?.(event, dimensionId)}>{segment}</text>
          </g>
        );
      })}

      {chainHeights.slice(1).map((item, index) => {
        const previous = chainHeights[index];
        const segment = Math.max(0, item.y - previous.y);
        if (segment <= 0) return null;
        const useRight = index % 2 === 0;
        const sideIndex = Math.floor(index / 2);
        const dimensionId = `height-chain-${previous.y}-${item.y}`;
        const offset = offsets[dimensionId] || {};
        const baseDimX = isFloorTop
          ? (useRight ? Math.min(viewBox.width - 62, rightX + 30 + sideIndex * 22) : Math.max(62, origin.x - 30 - sideIndex * 22))
          : (useRight ? Math.min(viewBox.width - 50, rightX + 30 + sideIndex * 22) : Math.max(50, origin.x - 30 - sideIndex * 22));
        const dimX = baseDimX + Number(offset.x || 0);
        const labelY = previous.point.y + (item.point.y - previous.point.y) / 2 + Number(offset.y || 0);
        return (
          <g key={`y-${previous.y}-${item.y}`}>
            <line className="operation-helper" x1={previous.point.x} y1={previous.point.y} x2={dimX} y2={previous.point.y} />
            <line className="operation-helper" x1={item.point.x} y1={item.point.y} x2={dimX} y2={item.point.y} />
            <ArrowDimension className="operation-dimension" x1={dimX} y1={previous.point.y} x2={dimX} y2={item.point.y} />
            <text className="draggable-dimension" x={useRight ? dimX + 5 : dimX - 5} y={labelY} textAnchor={useRight ? "start" : "end"} onPointerDown={event => onDragStart?.(event, dimensionId)}>{segment}</text>
          </g>
        );
      })}
    </g>
  );
}

function PlanOperationTable({ holes, origin, drawing, viewBox }) {
  const rows = holes
    .map((item, index) => ({
      ref: `P${index + 1}`,
      x: Math.round(Number(item.operation.x || 0)),
      y: Math.round(Number(item.operation.y || 0)),
      diameter: Math.round(Number(item.operation.diameter || 0)),
      label: shortPlanLabel(item.operation.label || "Perforacion", 19),
      point: item.point,
      operationId: item.operation.id
    }))
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((row, index) => ({ ...row, ref: `P${index + 1}` }));

  if (!rows.length) return null;

  const markerRows = layoutOperationMarkers(rows);
  const tableWidth = 228;
  const headerHeight = 18;
  const rowHeight = 13;
  const safeBottom = viewBox.height - 150;
  const tableY = Math.max(42, Math.min(origin.y - 18, safeBottom - 120));
  const maxRowsPerColumn = Math.max(10, Math.floor((safeBottom - tableY - headerHeight - 14) / rowHeight));
  const columnCount = Math.min(2, Math.max(1, Math.ceil(rows.length / maxRowsPerColumn)));
  const totalWidth = tableWidth * columnCount;
  const preferredX = origin.x + drawing.width + 24;
  const tableX = clamp(Math.min(preferredX, viewBox.width - 30 - totalWidth), 34, Math.max(34, viewBox.width - 30 - tableWidth));

  return (
    <g className="operation-table-mode">
      {markerRows.map(row => {
        return (
          <g key={`marker-${row.operationId || row.ref}`} className="operation-ref-marker">
            <rect x={row.marker.x} y={row.marker.y} width={row.marker.width} height={row.marker.height} rx={2} />
            <text x={row.marker.x + row.marker.width / 2} y={row.marker.y + 9} textAnchor="middle">{row.ref}</text>
          </g>
        );
      })}

      {Array.from({ length: columnCount }).map((_, columnIndex) => {
        const slice = rows.slice(columnIndex * maxRowsPerColumn, (columnIndex + 1) * maxRowsPerColumn);
        const x = tableX + columnIndex * tableWidth;
        const height = headerHeight + 14 + slice.length * rowHeight;
        return (
          <g key={`operation-table-${columnIndex}`} transform={`translate(${x} ${tableY})`}>
            <rect className="operation-table-bg" x="0" y="0" width={tableWidth - 8} height={height} />
            <text className="operation-table-title" x="6" y="12">{columnIndex === 0 ? "TABLA PERFORACIONES" : "CONT."}</text>
            <line className="operation-table-line" x1="0" y1={headerHeight} x2={tableWidth - 8} y2={headerHeight} />
            <text className="operation-table-head" x="6" y={headerHeight + 10}>REF</text>
            <text className="operation-table-head" x="34" y={headerHeight + 10}>X</text>
            <text className="operation-table-head" x="66" y={headerHeight + 10}>Y</text>
            <text className="operation-table-head" x="98" y={headerHeight + 10}>Ø</text>
            <text className="operation-table-head" x="122" y={headerHeight + 10}>PROCESO</text>
            {slice.map((row, rowIndex) => {
              const y = headerHeight + 22 + rowIndex * rowHeight;
              return (
                <g key={`${row.ref}-${row.x}-${row.y}-${row.diameter}`}>
                  <text x="6" y={y}>{row.ref}</text>
                  <text x="34" y={y}>{row.x}</text>
                  <text x="66" y={y}>{row.y}</text>
                  <text x="98" y={y}>{row.diameter}</text>
                  <text x="122" y={y}>{row.label}</text>
                </g>
              );
            })}
          </g>
        );
      })}
    </g>
  );
}

function layoutOperationMarkers(rows) {
  const placed = [];
  return rows.map(row => {
    const width = 21;
    const height = 12;
    const options = [
      { x: 6, y: -14 },
      { x: 28, y: -14 },
      { x: -25, y: -14 },
      { x: 6, y: -30 },
      { x: 28, y: -30 },
      { x: -25, y: -30 },
      { x: 50, y: -14 },
      { x: -47, y: -14 },
      { x: 50, y: -30 },
      { x: -47, y: -30 }
    ];
    const chosen = options.find(offset => {
      const rect = { x: row.point.x + offset.x, y: row.point.y + offset.y, width, height };
      return !placed.some(other => rectanglesOverlap(rect, other));
    }) || options[0];
    const marker = { x: row.point.x + chosen.x, y: row.point.y + chosen.y, width, height };
    placed.push(marker);
    return { ...row, marker };
  });
}

function rectanglesOverlap(a, b) {
  return a.x < b.x + b.width
    && a.x + a.width > b.x
    && a.y < b.y + b.height
    && a.y + a.height > b.y;
}

function shortPlanLabel(value, maxLength = 18) {
  const text = String(value || "").replace(/\s+/g, " ").trim().toUpperCase();
  if (text.length <= maxLength) return text;
  return `${text.slice(0, Math.max(1, maxLength - 1))}.`;
}

function isMirroredSidePlan(plan) {
  const title = String(plan?.title || "").toLowerCase();
  return plan?.kind === "side" && title.includes("izquierdo");
}

function isMirroredDoorPlan(plan) {
  const title = String(plan?.title || "").toLowerCase();
  const swing = plan?.doorSwing || (title.includes("derecha") ? "right" : title.includes("izquierda") ? "left" : "");
  return plan?.kind === "door" && swing === "left";
}

function KitchenFrontPlanDrawing({ plan, origin, drawing }) {
  const wallWidth = Math.max(1, Number(plan.length || 1));
  const wallHeight = Math.max(1, Number(plan.width || 1));
  const modules = Array.isArray(plan.modules) ? plan.modules : [];
  const xScale = drawing.width / wallWidth;
  const yScale = drawing.height / wallHeight;

  return (
    <g>
      <rect className="front-plan-outline" x={origin.x} y={origin.y} width={drawing.width} height={drawing.height} />
      <DimensionLine x1={origin.x} y1={origin.y - 28} x2={origin.x + drawing.width} y2={origin.y - 28} label={`${Math.round(wallWidth)}`} />
      <DimensionLine x1={Math.max(38, origin.x - 64)} y1={origin.y} x2={Math.max(38, origin.x - 64)} y2={origin.y + drawing.height} label={`${Math.round(wallHeight)}`} vertical helperFromX={origin.x} />
      {modules.map(module => {
        const x = origin.x + Number(module.x || 0) * xScale;
        const y = origin.y + Number(module.y || 0) * yScale;
        const width = Math.max(2, Number(module.width || 1) * xScale);
        const height = Math.max(2, Number(module.height || 1) * yScale);
        const drawers = module.drawerFronts ?? [
          ...Array.from({ length: Math.max(0, Number(module.drawerSmall || 0)) }).map((_, index) => ({ key: `s-${index}`, height: 140 })),
          ...Array.from({ length: Math.max(0, Number(module.drawerLarge || 0)) }).map((_, index) => ({ key: `l-${index}`, height: 285 }))
        ];
        const doorCount = Math.max(0, Number(module.doorCount || 0));
        const shelfCount = Math.max(0, Number(module.shelves || 0));
        const barClearance = module.type === "desayunador" ? BREAKFAST_GLIDE_HEIGHT * yScale : 0;
        return (
          <g key={module.id || module.name}>
            {kitchenSupportHeight(module.type) > 0 && [...new Set(baseLegPositions(module.width, module.depth).map(leg => leg.x))].map(leg =>
              <rect key={leg} className="front-plan-outline" x={x + (leg - 10) * xScale} y={y + height}
                width={20 * xScale} height={kitchenSupportHeight(module.type) * yScale} />)}
            <rect className={module.type === "campana" ? "front-plan-outline" : "front-plan-board-fill"}
              x={x} y={y} width={width} height={height - barClearance} strokeDasharray={module.type === "campana" ? "3 2" : undefined} />
            <rect className="front-plan-outline" x={x} y={y} width={width} height={height - barClearance} />
            {barClearance > 0 && [x, x + width - BOARD_THICKNESS * xScale].map(px =>
              <rect key={px} className="front-plan-outline" x={px} y={y + height - barClearance}
                width={BOARD_THICKNESS * xScale} height={barClearance} />)}
            {module.blindCorner ? <>
              <rect className="front-plan-board-fill" x={x + module.blindCorner.fixedX * xScale} y={y} width={module.blindCorner.fixedWidth * xScale} height={height} strokeDasharray="3 2" />
              <rect className="front-plan-outline" x={x + module.blindCorner.doorX * xScale} y={y} width={module.blindCorner.doorWidth * xScale} height={height} />
            </> : module.type === "portaHorno" ? <>
              {[OVEN_LOWER_TOP, OVEN_UPPER_TOP].filter(top => top < module.height).map(top =>
                <line key={top} className="front-plan-board" x1={x} x2={x + width} y1={y + (module.height - top) * yScale} y2={y + (module.height - top) * yScale} />)}
              {doorCount === 2 && <line className="front-plan-board" x1={x + width / 2} x2={x + width / 2} y1={y + height - OVEN_LOWER_TOP * yScale} y2={y + height} />}
            </> : module.folding && doorCount ? (
              <line className="front-plan-board" x1={x} x2={x + width} y1={y + height / 2} y2={y + height / 2} />
            ) : doorCount && !drawers.length ? Array.from({ length: doorCount }).map((_, index) => (
              <line key={`door-${index}`} className="front-plan-board" x1={x + (width / doorCount) * index} y1={y + (module.fixedShelfDrop ? (module.height - baseFrontHeight(module)) * yScale : 0)} x2={x + (width / doorCount) * index} y2={y + height} />
            )) : null}
            {module.fixedShelfDrop && <line className="front-plan-shelf" x1={x} x2={x + width} y1={y + module.fixedShelfDrop * yScale} y2={y + module.fixedShelfDrop * yScale} />}
            {module.drawerFronts ? drawers.map((drawer, index) => (
              <rect key={index} className="front-plan-drawer" x={x + 3 * xScale} y={y + drawer.top * yScale}
                width={Math.max(1, (module.width - 6) * xScale)} height={drawer.height * yScale} />
            )) : drawers.length ? drawers.reduce((acc, drawer) => {
              const drawerHeight = Math.max(8, drawer.height * yScale);
              const top = acc.cursor;
              acc.items.push(<rect key={drawer.key} className="front-plan-drawer" x={x + 5} y={top} width={Math.max(4, width - 10)} height={drawerHeight} />);
              acc.cursor += drawerHeight + 2;
              return acc;
            }, { cursor: module.type === "portaHorno" ? y + (module.height - OVEN_LOWER_TOP) * yScale : y + 6, items: [] }).items : null}
            {module.type !== "portaHorno" && !drawers.length && shelfCount ? Array.from({ length: shelfCount }).map((_, index) => {
              const sy = y + (shelfCount === 1 && module.shelfTop != null ? module.shelfTop * yScale : ((index + 1) / (shelfCount + 1)) * height);
              return <line key={`shelf-${index}`} className="front-plan-shelf" x1={x + 4} y1={sy} x2={x + width - 4} y2={sy} />;
            }) : null}
            {module.type === "alacena" && !module.blindCorner && module.width >= 900 &&
              <line className="front-plan-shelf" x1={x + width / 2} x2={x + width / 2} y1={y} y2={y + height} />}
            {module.boardBack ? <text className="front-plan-small-label" x={x + width / 2} y={y + height / 2} textAnchor="middle">Fondo de placa</text> : null}
            <text className="front-plan-small-label" x={x + 6} y={Math.max(origin.y + 14, y - 6)}>{module.name || module.type}</text>
            <DimensionLine x1={x} y1={y + height + 20} x2={x + width} y2={y + height + 20} label={`${Math.round(module.width || 0)}`} />
          </g>
        );
      })}
      {(plan.surveyZones || []).map(zone => {
        const { rect } = zone;
        const x = origin.x + rect.x * xScale, y = origin.y + rect.y * yScale;
        const bottom = y + rect.height * yScale;
        const floor = origin.y + drawing.height;
        const heightFromFloor = wallHeight - rect.y - rect.height;
        return <g key={zone.id}>
          <rect x={x} y={y} width={rect.width * xScale} height={rect.height * yScale}
            fill="#fff" fillOpacity=".75" stroke="#222" strokeDasharray="3 2" />
          <text className="front-plan-small-label" x={x} y={Math.max(origin.y + 9, y - 3)}>
            {surveyZoneLabel(zone)} · {Math.round(rect.width)} × {Math.round(rect.height)}
          </text>
          {rect.x > 0 && <DimensionLine x1={origin.x} x2={x} y1={bottom} y2={bottom} label={String(Math.round(rect.x))} />}
          {heightFromFloor > 0 && <DimensionLine x1={x} x2={x} y1={bottom} y2={floor} vertical label={String(Math.round(heightFromFloor))} />}
        </g>;
      })}
    </g>
  );
}

function FrontPlanDrawing({ plan, placard, origin, drawing }) {
  if (plan.freeBoxes) return <g>{plan.freeBoxes.map(box => <rect key={box.moduleId} className="front-plan-board-fill front-plan-outline"
    x={origin.x + box.x * drawing.scale} y={origin.y + (plan.width - box.y - box.h) * drawing.scale}
    width={box.w * drawing.scale} height={box.h * drawing.scale} />)}</g>;
  const cells = plan.cells?.length ? plan.cells : placard?.cells || [];
  const totalCellWidth = cells.reduce((sum, cell) => sum + Number(cell.width || 0), 0) || plan.length;
  const totalLayoutWidth = totalCellWidth + BOARD_THICKNESS * (cells.length + 1);
  const lateralPositions = getFrontLateralPositions(cells, origin, drawing, totalLayoutWidth);
  const boardPx = (BOARD_THICKNESS / Math.max(1, totalLayoutWidth)) * drawing.width;
  let xCursor = origin.x + boardPx;

  return (
    <g>
      <rect className="front-plan-outline" x={origin.x} y={origin.y} width={drawing.width} height={drawing.height} />

      {cells.map((cell, index) => {
        const cellWidthPx = (Number(cell.width || 1) / Math.max(1, totalLayoutWidth)) * drawing.width;
        const cellX = xCursor;
        xCursor += cellWidthPx + boardPx;
        const dimensionSide = getCellDimensionSide(index, cells.length);
        return (
          <g key={cell.id || index}>
            {index > 0 ? <rect className="front-plan-board-fill" x={cellX - boardPx} y={origin.y} width={boardPx} height={drawing.height} /> : null}
            <text className="front-plan-cell-label" x={cellX + cellWidthPx / 2} y={origin.y + drawing.height + 44}>Celda {index + 1}</text>
            <DimensionLine x1={cellX} y1={origin.y + drawing.height + 26} x2={cellX + cellWidthPx} y2={origin.y + drawing.height + 26} label={`${Math.round(Number(cell.width || 0))}`} />
            <CellFrontContent cell={cell} cellX={cellX} cellWidth={cellWidthPx} origin={origin} drawing={drawing} plan={plan} cellIndex={index} cellCount={cells.length} dimensionSide={dimensionSide} />
          </g>
        );
      })}

      <rect className="front-plan-board-fill" x={origin.x} y={origin.y} width={boardPx} height={drawing.height} />
      <rect className="front-plan-board-fill" x={origin.x + drawing.width - boardPx} y={origin.y} width={boardPx} height={drawing.height} />
      <rect className="front-plan-board-fill" x={origin.x} y={origin.y} width={drawing.width} height={Math.max(2, (BOARD_THICKNESS / Math.max(1, Number(plan.width || 1))) * drawing.height)} />
      <rect className="front-plan-board-fill" x={origin.x} y={origin.y + drawing.height - Math.max(2, (BOARD_THICKNESS / Math.max(1, Number(plan.width || 1))) * drawing.height)} width={drawing.width} height={Math.max(2, (BOARD_THICKNESS / Math.max(1, Number(plan.width || 1))) * drawing.height)} />
      {lateralPositions.map((x, index) => (
        <g key={`lateral-label-${index}`} className="front-plan-lateral-label">
          <line x1={x} y1={origin.y} x2={x} y2={origin.y + 16} />
          <text x={x + 4} y={origin.y + 14}>Lateral {index + 1}</text>
        </g>
      ))}

      <DimensionLine x1={origin.x} y1={origin.y - 28} x2={origin.x + drawing.width} y2={origin.y - 28} label={`${Math.round(plan.length)}`} />
      <DimensionLine x1={Math.max(38, origin.x - 64)} y1={origin.y} x2={Math.max(38, origin.x - 64)} y2={origin.y + drawing.height} label={`${Math.round(plan.width)}`} vertical helperFromX={origin.x} />
    </g>
  );
}

function PerspectivePlanDrawing({ plan, origin, drawing }) {
  const scale = Math.min(drawing.width / (plan.length + plan.depth * .35), drawing.height / (plan.width + plan.depth * .22)) * .9;
  const t = BOARD_THICKNESS;
  const point = (x, y, z = 0) => [origin.x + 12 + (x + z * .35) * scale, origin.y + 24 + (y + (plan.depth - z) * .22) * scale];
  const polygon = (points, fill = "#f4f4f4") => <polygon points={points.map(p => point(...p).join(",")).join(" ")} fill={fill} stroke="#181818" strokeWidth="1" />;
  const line = (a, b) => {
    const [x1, y1] = point(...a), [x2, y2] = point(...b);
    return <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#181818" strokeWidth="2" />;
  };
  const front = (x, y, w, h) => polygon([[x,y], [x+w,y], [x+w,y+h], [x,y+h]], "#fff");
  const shelf = (x, y, w) => <>{polygon([[x,y], [x+w,y], [x+w,y,plan.depth], [x,y,plan.depth]])}{front(x,y,w,t)}</>;
  const upright = x => <>{polygon([[x,0], [x,0,plan.depth], [x,plan.width,plan.depth], [x,plan.width]])}{front(x,0,t,plan.width)}</>;
  const label = (p, value, angle = 0) => <text x={p[0]} y={p[1]} transform={`rotate(${angle} ${p[0]} ${p[1]})`} fill="#181818" textAnchor="middle" fontSize="13">{Math.floor(value)}</text>;
  const cellScale = (plan.length - t * (plan.cells.length + 1)) / (plan.cells.reduce((sum, cell) => sum + cell.width, 0) || 1);
  let x = t;
  return <g>
    {polygon([[0,0,plan.depth], [plan.length,0,plan.depth], [plan.length,plan.width,plan.depth], [0,plan.width,plan.depth]], "#fff")}
    {polygon([[plan.length,0], [plan.length,0,plan.depth], [plan.length,plan.width,plan.depth], [plan.length,plan.width]], "#e4e7e6")}
    {front(plan.length - t, 0, t, plan.width)}
    {shelf(0, plan.width - t, plan.length)}
    {plan.cells.map((cell, index) => {
      const start = x, width = cell.width * cellScale;
      x += width + t;
      const span = item => [start + Number(item.xStart || 0) * cellScale, Number(item.xWidth ?? cell.width) * cellScale];
      return <g key={cell.id || index}>
        {index > 0 && upright(start - t)}
        {[...cell.shelves, ...cell.shoeShelves, ...cell.pulloutShelves].map((item, i) => {
          const [left, w] = span(item);
          return <g key={i}>{shelf(left, Number(item.y || 0), w)}</g>;
        })}
        {cell.percheros.map((item, i) => {
          const [left, w] = span(item), y = Number(item.y || 0);
          return <g key={i}>{line([left,y,plan.depth/2], [left+w,y,plan.depth/2])}</g>;
        })}
        {cell.drawers.map((item, i) => {
          const [left, w] = span(item), y = Number(item.y || 0), h = Number(item.height || 0);
          return <g key={i}>{front(left,y,w,h)}{line([left+w*.4,y+h*.5], [left+w*.6,y+h*.5])}</g>;
        })}
      </g>;
    })}
    {upright(0)}
    {shelf(0, 0, plan.length)}
    {[0, plan.length].map(x => <g key={x}>{line([x,0,plan.depth], [x,-19/scale,plan.depth])}</g>)}
    {line([0,-16/scale,plan.depth], [plan.length,-16/scale,plan.depth])}
    {label(point(plan.length / 2, -23 / scale, plan.depth), plan.length)}
    {[0, plan.width].map(y => <g key={y}>{line([0,y], [-16/scale,y])}</g>)}
    {line([-13/scale,0], [-13/scale,plan.width])}
    {label(point(-19 / scale, plan.width / 2), plan.width, -90)}
    {[0, plan.depth].map(z => <g key={z}>{line([plan.length,plan.width,z], [plan.length,plan.width+26/scale,z])}</g>)}
    {line([plan.length,plan.width+23/scale,0], [plan.length,plan.width+23/scale,plan.depth])}
    {label(point(plan.length, plan.width + 17 / scale, plan.depth / 2), plan.depth, -32)}
  </g>;
}

function getFrontLateralPositions(cells, origin, drawing, totalLayoutWidth) {
  const positions = [origin.x];
  let cursor = origin.x + (BOARD_THICKNESS / Math.max(1, totalLayoutWidth)) * drawing.width;
  cells.forEach(cell => {
    cursor += (Number(cell.width || 1) / Math.max(1, totalLayoutWidth)) * drawing.width;
    positions.push(cursor);
    cursor += (BOARD_THICKNESS / Math.max(1, totalLayoutWidth)) * drawing.width;
  });
  return positions;
}

function getCellDimensionSide(index, total) {
  if (total <= 1) return "center";
  if (index < total / 2 - 0.25) return "left";
  if (index > total / 2 - 0.75) return "right";
  return "center";
}

function CellFrontContent({ cell, cellX, cellWidth, origin, drawing, plan, cellIndex, cellCount, dimensionSide }) {
  const elements = [];
  (cell.shelves || []).forEach(shelf => elements.push({ ...shelf, id: shelf.id, type: shelf.role === "baulera" ? "Piso baulera" : "Estante", y: Number(shelf.y || 0), color: shelf.role === "baulera" ? "baulera" : "shelf" }));
  (cell.shoeShelves || []).forEach(shelf => elements.push({ ...shelf, id: shelf.id, type: "Botinero", y: Number(shelf.y || 0), color: "shoe" }));
  (cell.pulloutShelves || []).forEach(shelf => elements.push({ ...shelf, id: shelf.id, type: "Extraible", y: Number(shelf.y || 0), color: "pullout" }));
  (cell.drawers || []).forEach(drawer => {
    const drawerY = Number(drawer.y || 0);
    const drawerHeight = Number(drawer.height || 1);
    elements.push({ ...drawer, id: `${drawer.id}-top`, type: "Techo cajonera", y: Number(drawer.y || 0), color: "drawer-top" });
    elements.push({ ...drawer, id: drawer.id, type: "Cajonera", y: drawerY, y2: drawerY + drawerHeight, color: "drawer" });
    if (hasDrawerBaseShelf(drawer, plan.width)) {
      elements.push({ ...drawer, id: `${drawer.id}-floor`, type: "Piso cajonera", y: drawerY + drawerHeight, color: "drawer-top" });
    }
  });
  (cell.organizers || []).forEach(organizer => {
    elements.push({ ...organizer, id: `${organizer.id}-top`, type: organizer.dividerOnly ? "Lateral divisor" : "Ordenador", y: Number(organizer.yTop || 0), y2: Number(organizer.yBottom || 0), color: organizer.dividerOnly ? "divider" : "organizer" });
  });
  (cell.percheros || []).forEach(perchero => elements.push({ ...perchero, id: perchero.id, type: "Perchero", y: Number(perchero.y || 0), color: "perchero" }));

  const yScale = drawing.height / Math.max(1, plan.width);
  const uniqueLevels = getFrontPlanDimensionLevels(elements, Number(plan.width || 1));

  return (
    <g>
      {elements.map(element => {
        const y = origin.y + element.y * yScale;
        const scoped = getFrontElementScope(cell, cellX, cellWidth, element);
        if (element.type === "Cajonera") {
          const h = Math.max(10, ((element.y2 || element.y + 1) - element.y) * yScale);
          return <rect key={element.id} className="front-plan-drawer" x={scoped.x + 6} y={y} width={Math.max(6, scoped.width - 12)} height={h} />;
        }
        if (element.color === "divider") {
          const y2 = origin.y + Number(element.y2 || element.y) * yScale;
          const splitRatio = Math.max(.18, Math.min(.82, Number(element.splitRatio || .5)));
          const dividerX = scoped.x + scoped.width * splitRatio;
          const dividerWidthPx = (BOARD_THICKNESS / Math.max(1, Number(cell.width || 1))) * cellWidth;
          const leftFace = dividerX - dividerWidthPx / 2;
          const rightFace = dividerX + dividerWidthPx / 2;
          const leftMm = Math.max(1, Math.round(Number(element.xWidth || cell.width || 1) * splitRatio - BOARD_THICKNESS / 2));
          const rightMm = Math.max(1, Math.round(Number(element.xWidth || cell.width || 1) * (1 - splitRatio) - BOARD_THICKNESS / 2));
          const labelY = Math.min(origin.y + drawing.height - 10, y2 + 18);
          return (
            <g key={element.id}>
              <rect className="front-plan-organizer-fill" x={leftFace} y={y} width={Math.max(2, dividerWidthPx)} height={Math.max(8, y2 - y)} />
              <DimensionLine x1={scoped.x} y1={labelY} x2={leftFace} y2={labelY} label={`${leftMm}`} />
              <DimensionLine x1={rightFace} y1={labelY} x2={scoped.x + scoped.width} y2={labelY} label={`${rightMm}`} />
            </g>
          );
        }
        if (element.color === "organizer") {
          const y2 = origin.y + Number(element.y2 || element.y) * yScale;
          return (
            <g key={element.id}>
              <rect className="front-plan-organizer-fill" x={scoped.x + scoped.width / 2 - 2} y={y} width="4" height={Math.max(8, y2 - y)} />
              <text className="front-plan-small-label" x={scoped.x + 8} y={y + 14}>{element.type}</text>
            </g>
          );
        }
        if (element.color === "perchero") {
          return (
            <g key={element.id}>
              <line className="front-plan-perchero" x1={scoped.x + 10} y1={y} x2={scoped.x + scoped.width - 10} y2={y} />
              <text className="front-plan-small-label" x={scoped.x + 12} y={y - 6}>{element.type}</text>
            </g>
          );
        }
        return (
          <g key={element.id}>
            <line className={`front-plan-board front-plan-${element.color}`} x1={scoped.x + 4} y1={y} x2={scoped.x + scoped.width - 4} y2={y} />
            <text className="front-plan-small-label" x={scoped.x + 8} y={y - 5}>{element.type}</text>
          </g>
        );
      })}

      {uniqueLevels.slice(0, -1).map((level, index) => {
        const next = uniqueLevels[index + 1];
        const distance = next - level;
        if (distance < 20) return null;
        const y1 = origin.y + level * yScale;
        const y2 = origin.y + next * yScale;
        const x = getVerticalDimensionX({ dimensionSide, cellX, cellWidth, origin, drawing, cellIndex, cellCount });
        const helperFromX = dimensionSide === "right" ? cellX + cellWidth : dimensionSide === "left" ? cellX : cellX + cellWidth / 2;
        return (
          <DimensionLine
            key={`${level}-${next}`}
            x1={x}
            y1={y1}
            x2={x}
            y2={y2}
            label={`${Math.round(distance)}`}
            vertical
            helperFromX={helperFromX}
          />
        );
      })}
    </g>
  );
}

function getFrontElementScope(cell, cellX, cellWidth, element) {
  const fullWidth = Math.max(1, Number(cell?.width || 1));
  const xStart = element.xStart === undefined ? 0 : Number(element.xStart || 0);
  const xWidth = element.xWidth === undefined ? fullWidth : Number(element.xWidth || fullWidth);
  return {
    x: cellX + (xStart / fullWidth) * cellWidth,
    width: Math.max(1, (xWidth / fullWidth) * cellWidth)
  };
}

function getFrontPlanDimensionLevels(elements, totalHeight) {
  const top = BOARD_THICKNESS;
  const bottom = Math.max(top, Number(totalHeight || 1) - BOARD_THICKNESS);
  const levels = [top, bottom];

  elements.forEach(element => {
    const y = Number(element.y || 0);
    if (!Number.isFinite(y)) return;

    if (element.type === "Cajonera") {
      levels.push(y);
      levels.push(Number(element.y2 || y));
      return;
    }

    if (["Estante", "Piso baulera", "Botinero", "Extraible", "Techo cajonera", "Piso cajonera"].includes(element.type)) {
      levels.push(y);
      levels.push(y + BOARD_THICKNESS);
      return;
    }

    if (element.type === "Ordenador") {
      levels.push(y);
      levels.push(Number(element.y2 || y));
      const rows = Math.max(1, Number(element.shelves ?? 1) + 1);
      const height = Number(element.y2 || y) - y;
      for (let i = 1; i < rows; i++) {
        const rowY = y + (height / rows) * i;
        levels.push(rowY);
        levels.push(rowY + BOARD_THICKNESS);
      }
      return;
    }

    if (element.type === "Perchero") {
      levels.push(y);
    }
  });

  return normalizeDimensionLevels(levels, top, bottom);
}

function normalizeDimensionLevels(levels, min, max) {
  return [...new Set(levels
    .filter(value => Number.isFinite(value) && value >= min && value <= max)
    .map(value => Math.round(value))
    .sort((a, b) => a - b))]
    .filter((value, index, list) => index === 0 || Math.abs(value - list[index - 1]) > 4);
}

function getVerticalDimensionX({ dimensionSide, cellX, cellWidth, origin, drawing, cellIndex, cellCount }) {
  const safeLeft = 52;
  const safeRight = 708;
  if (dimensionSide === "left") {
    const leftIndex = cellIndex;
    return Math.max(safeLeft, origin.x - 20 - leftIndex * 24);
  }
  if (dimensionSide === "right") {
    const rightIndex = Math.max(0, cellCount - 1 - cellIndex);
    return Math.min(safeRight, origin.x + drawing.width + 20 + rightIndex * 24);
  }
  return cellX + cellWidth / 2;
}

function ArrowDimension({ x1, y1, x2, y2, className }) {
  const span = Math.hypot(x2 - x1, y2 - y1);
  const length = Math.min(7, span / 3);
  const angle = Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI;
  const points = `0,0 ${length},${length * .28} ${length},${-length * .28}`;
  return (
    <>
      <line className={className} x1={x1} y1={y1} x2={x2} y2={y2} />
      {span > 0 && <>
        <polygon className="dimension-arrow" points={points} transform={`translate(${x1} ${y1}) rotate(${angle})`} />
        <polygon className="dimension-arrow" points={points} transform={`translate(${x2} ${y2}) rotate(${angle + 180})`} />
      </>}
    </>
  );
}

function DimensionLine({ x1, y1, x2, y2, label, vertical = false, helperFromX = null, labelOffset = {}, labelClassName = "", onLabelPointerDown = null }) {
  const midX = (x1 + x2) / 2;
  const midY = (y1 + y2) / 2;
  const labelX = (vertical ? x1 - 8 : midX) + Number(labelOffset.x || 0);
  const labelY = (vertical ? midY : y1 - 7) + Number(labelOffset.y || 0);
  return (
    <g className="dimension-line">
      {vertical ? (
        <>
          <line className="dimension-helper" x1={helperFromX ?? x1 - 8} y1={y1} x2={x1} y2={y1} />
          <line className="dimension-helper" x1={helperFromX ?? x1 - 8} y1={y2} x2={x1} y2={y2} />
        </>
      ) : (
        <>
          <line className="dimension-helper" x1={x1} y1={y1 - 8} x2={x1} y2={y1 + 8} />
          <line className="dimension-helper" x1={x2} y1={y2 - 8} x2={x2} y2={y2 + 8} />
        </>
      )}
      <ArrowDimension x1={x1} y1={y1} x2={x2} y2={y2} />
      <text
        className={labelClassName}
        x={labelX}
        y={labelY}
        transform={vertical ? `rotate(-90 ${labelX} ${labelY})` : undefined}
        onPointerDown={onLabelPointerDown || undefined}
      >
        {label}
      </text>
    </g>
  );
}

function EditableDimensionLine({ id, offsets = {}, onDragStart, ...props }) {
  const offset = offsets[id] || {};
  const xOffset = Number(offset.x || 0);
  const yOffset = Number(offset.y || 0);
  return (
    <DimensionLine
      {...props}
      x1={Number(props.x1 || 0) + xOffset}
      y1={Number(props.y1 || 0) + yOffset}
      x2={Number(props.x2 || 0) + xOffset}
      y2={Number(props.y2 || 0) + yOffset}
      helperFromX={props.helperFromX === null || props.helperFromX === undefined ? props.helperFromX : Number(props.helperFromX || 0) + xOffset}
      labelClassName="draggable-dimension"
      onLabelPointerDown={event => onDragStart?.(event, id)}
    />
  );
}

function compactDimensionItems(items, axis) {
  if (items.length <= 2) return items;
  const key = axis === "x" ? "x" : "y";
  return [items[0], items[items.length - 1]].filter((item, index, list) => index === 0 || item[key] !== list[0][key]);
}

function FrontMarker({ plan, origin, drawing }) {
  if (plan.kind === "side") {
    const side = getSideFrontDirection(plan.title);
    const x = side === "left" ? origin.x - 18 : origin.x + drawing.width + 18;
    const y = origin.y + drawing.height / 2;
    const path = side === "left"
      ? `M ${x} ${y} L ${x + 14} ${y - 10} L ${x + 14} ${y + 10} Z`
      : `M ${x} ${y} L ${x - 14} ${y - 10} L ${x - 14} ${y + 10} Z`;
    return (
      <g className="front-marker">
        <path d={path} />
      </g>
    );
  }
  if (plan.kind === "floor-top") {
    const x = origin.x - 18;
    const y = origin.y + drawing.height / 2;
    return (
      <g className="front-marker">
        <path d={`M ${x} ${y} L ${x + 14} ${y - 10} L ${x + 14} ${y + 10} Z`} />
      </g>
    );
  }
  if (plan.kind === "drawer-side") {
    const x = origin.x + drawing.width + 18;
    const y = origin.y + drawing.height / 2;
    return (
      <g className="front-marker">
        <path d={`M ${x} ${y} L ${x - 14} ${y - 10} L ${x - 14} ${y + 10} Z`} />
      </g>
    );
  }
  if (plan.kind === "door") {
    const swing = plan.doorSwing || (String(plan.title || "").toLowerCase().includes("derecha") ? "right" : "left");
    const x = swing === "right" ? origin.x + drawing.width + 18 : origin.x - 18;
    const y = origin.y + drawing.height / 2;
    const path = swing === "right"
      ? `M ${x} ${y} L ${x - 14} ${y - 10} L ${x - 14} ${y + 10} Z`
      : `M ${x} ${y} L ${x + 14} ${y - 10} L ${x + 14} ${y + 10} Z`;
    return (
      <g className="front-marker">
        <path d={path} />
      </g>
    );
  }

  const x = origin.x + drawing.width / 2;
  const y = origin.y + drawing.height + 36;
  return (
    <g className="front-marker">
      <path d={`M ${x - 10} ${y} L ${x + 10} ${y} L ${x} ${y - 14} Z`} />
    </g>
  );
}

const SIDE_EDGE_GAP = 34;
const SIDE_EDGE_HEIGHT = 12;
const SIDE_EDGE_LABEL_GAP = 20;
const SIDE_EDGE_LABEL_ROW = 13;
const SIDE_EDGE_CLEARANCE = SIDE_EDGE_GAP + SIDE_EDGE_HEIGHT + SIDE_EDGE_LABEL_GAP + SIDE_EDGE_LABEL_ROW + 12;

function SideEdgePreview({ plan, origin, drawing, axes, offset = {}, onDragStart }) {
  const y = origin.y + drawing.height + SIDE_EDGE_GAP + Number(offset.y || 0);
  const xOffset = Number(offset.x || 0);
  const h = SIDE_EDGE_HEIGHT;
  const scale = drawing.width / Math.max(1, axes.xMax);
  const frontSide = getSideFrontDirection(plan.title);
  const holeXs = [
    { key: "tarugo-frente-20", x: 20, d: 8, row: 0 },
    { key: "minifix-frente-50", x: 50, d: 8, row: 1 },
    { key: "tarugo-frente-150", x: 150, d: 8, row: 0 },
    { key: "tarugo-fondo-100", x: Math.max(0, axes.xMax - 100), d: 8, row: 0 },
    { key: "minifix-fondo-50", x: Math.max(0, axes.xMax - 50), d: 8, row: 1 }
  ];
  function visualX(mm) {
    return frontSide === "left"
      ? origin.x + xOffset + mm * scale
      : origin.x + xOffset + drawing.width - mm * scale;
  }
  return (
    <g className="side-edge-preview draggable-edge-preview" onPointerDown={onDragStart}>
      <rect x={origin.x + xOffset} y={y} width={drawing.width} height={h} />
      {holeXs.map(hole => {
        const cx = visualX(hole.x);
        const labelY = y + h + SIDE_EDGE_LABEL_GAP + hole.row * SIDE_EDGE_LABEL_ROW;
        return (
          <g key={hole.key}>
            <circle cx={cx} cy={y + h / 2} r={Math.max(2, hole.d * .28)} />
            <line className="edge-helper" x1={cx} y1={y + h / 2} x2={cx} y2={labelY - 8} />
            <text x={cx} y={labelY}>{Math.round(axes.xMax - hole.x)}</text>
          </g>
        );
      })}
      <text className="edge-title" x={origin.x + xOffset + 4} y={y - 5}>Canto superior/inferior</text>
    </g>
  );
}

function getSideFrontDirection(title) {
  const name = String(title || "").toLowerCase();
  if (name.includes("izquierdo")) return "left";
  return "right";
}

function planTitleBlockTop(viewBox) {
  return viewBox.height - 136;
}

function PlanTitleBlock({ viewBox, plan }) {
  const x = 28;
  const y = planTitleBlockTop(viewBox);
  const width = viewBox.width - 56;
  const height = 108;
  const colA = 76;
  const colB = 82;
  const colG = 206;
  const c1 = x + colA;
  const c2 = c1 + colB;
  const c3 = x + width - colG;
  const r1 = y + 20;
  const r2 = y + 39;
  const r3 = y + 62;
  const r4 = y + 85;
  const bottom = y + height;
  const today = formatPlanDate().toUpperCase();
  const drawingUser = currentUserNameFromSession().toUpperCase();
  const approvalDate = String(plan?.approvalDate || "").toUpperCase();
  const approvalUser = String(plan?.approvalUser || "").toUpperCase();
  const scaleText = String(plan?.scale || "1:3").toUpperCase();
  const projectName = String(plan?.project || "Mueble").toUpperCase();
  const planName = `${String(plan?.title || "-").toUpperCase()}${plan?.quantity > 1 ? ` · CANT. ${plan.quantity}` : ""}`;
  const projectNumber = plan?.projectNumber ? formatProjectNumber(plan.projectNumber) : "-";
  const planNumber = String(plan?.number || 1);
  const format = plan?.sheet?.width > plan?.sheet?.height ? "A4 horizontal" : "A4 vertical";
  const logoHref = typeof window !== "undefined" && window.IMPERIO_LOGO_PDF_BASE64
    ? `data:image/jpeg;base64,${window.IMPERIO_LOGO_PDF_BASE64}`
    : "/assets/sin-fondo.png";
  return (
    <g className="plan-title-block">
      <path className="rotulo-frame" d={`M ${x} ${bottom} V ${y} H ${x + width} V ${bottom}`} />
      <line x1={x} y1={r1} x2={c3} y2={r1} />
      <line x1={x} y1={r2} x2={c3} y2={r2} />
      <line x1={x} y1={r3} x2={x + width} y2={r3} />
      <line x1={c2} y1={r4} x2={x + width} y2={r4} />
      <line x1={c1} y1={y} x2={c1} y2={bottom} />
      <line x1={c2} y1={y} x2={c2} y2={bottom} />
      <line x1={c3} y1={y} x2={c3} y2={y + height} />
      <text className="rotulo-head" x={c1 + colB / 2} y={centerTextY(y, r1)} textAnchor="middle">FECHA</text>
      <text className="rotulo-head" x={c2 + (c3 - c2) / 2} y={centerTextY(y, r1)} textAnchor="middle">NOMBRE</text>
      <text className="rotulo-small" x={x + 8} y={centerTextY(r1, r2)}>Dibujado</text>
      <text className="rotulo-small" x={x + 8} y={centerTextY(r2, r3)}>Comprob.</text>
      <text className="rotulo-small" x={x + 8} y={centerTextY(r3, bottom)}>Esc. {scaleText}</text>
      <text className="rotulo-value" x={c1 + colB / 2} y={centerTextY(r1, r2)} textAnchor="middle">{today}</text>
      <text className="rotulo-value" x={c2 + (c3 - c2) / 2} y={centerTextY(r1, r2)} textAnchor="middle">{drawingUser}</text>
      <text className="rotulo-value" x={c1 + colB / 2} y={centerTextY(r2, r3)} textAnchor="middle">{approvalDate}</text>
      <text className="rotulo-value" x={c2 + (c3 - c2) / 2} y={centerTextY(r2, r3)} textAnchor="middle">{approvalUser}</text>
      <text className="rotulo-project" x={c2 + (c3 - c2) / 2} y={centerTextY(r3, r4)} textAnchor="middle">{projectName}</text>
      <text className="rotulo-project" x={c2 + (c3 - c2) / 2} y={centerTextY(r4, bottom)} textAnchor="middle">{planName}</text>
      <text className="rotulo-small" x={x + width - 10} y={centerTextY(y, r1)} textAnchor="end">{format}</text>
      <image href={logoHref} x={c3 + 28} y={r1 + 4} width={colG - 56} height={Math.max(18, r3 - r1 - 8)} preserveAspectRatio="xMidYMid meet" />
      <text className="rotulo-value" x={c3 + colG / 2} y={centerTextY(r3, r4)} textAnchor="middle">PROYECTO NA: {projectNumber}</text>
      <text className="rotulo-value" x={c3 + colG / 2} y={centerTextY(r4, bottom)} textAnchor="middle">PLANO NA: {planNumber}</text>
    </g>
  );
}

function centerTextY(y1, y2) {
  return y1 + (y2 - y1) / 2 + 3.6;
}

function currentUserNameFromSession() {
  try {
    const session = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
    const name = [session?.firstName, session?.lastName].filter(Boolean).join(" ").trim();
    return name || session?.email || "Almada Julian";
  } catch {
    return "Almada Julian";
  }
}

function formatPlanDate() {
  const now = new Date();
  return `${String(now.getDate()).padStart(2, "0")}/${String(now.getMonth() + 1).padStart(2, "0")}/${String(now.getFullYear()).slice(-2)}`;
}

function formatProjectNumber(value) {
  return String(value || "0").replace(/\D/g, "").padStart(4, "0").slice(-4);
}

function fitRect(length, width, maxW, maxH) {
  const scale = Math.min(maxW / Math.max(1, length), maxH / Math.max(1, width));
  return {
    scale,
    width: Math.max(1, length * scale),
    height: Math.max(1, width * scale)
  };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function PlanReferenceSketch() {
  return (
    <div className="plan-reference-sketch" aria-hidden="true">
      <div className="sketch-sheet sketch-front-plan">
        <i className="sheet-margin" />
        <i className="front-case" />
        <i className="front-side one" />
        <i className="front-side two" />
        <i className="front-shelf top" />
        <i className="front-shelf middle" />
        <i className="front-drawer" />
        <span>Frontal</span>
      </div>
      <div className="sketch-sheet sketch-piece-plan">
        <i className="sheet-margin" />
        <i className="piece-board" />
        <i className="piece-hole h1" />
        <i className="piece-hole h2" />
        <i className="piece-hole h3" />
        <i className="piece-dim x" />
        <i className="piece-dim y" />
        <span>Pieza</span>
      </div>
    </div>
  );
}

function PriceUploadPanel({ catalog, priceStatus, loadPriceFile }) {
  return (
    <div className="price-upload-panel price-upload-panel-prominent">
      <div>
        <strong>Lista de precios</strong>
        <p>{catalog.length ? `Lista disponible: ${catalog.length} productos.` : "Carga el Excel de precios para calcular importes."} {priceStatus}</p>
      </div>
      <label className="file-button" data-guide="price-file">
        Cargar lista de precios
        <input type="file" accept=".xlsx" onChange={loadPriceFile} />
      </label>
    </div>
  );
}

function BudgetSection({
  materials,
  optimization,
  catalog,
  priceMap,
  priceFavorites,
  updatePriceMap,
  budget,
  loadPriceFile,
  priceStatus,
  laborPercent,
  setLaborPercent,
  manualLabor,
  setManualLabor,
  finalPercent,
  setFinalPercent
}) {
  return (
    <section className="card budget-card">
      <div className="material-table-title">
        <div>
          <span className="kicker">Presupuesto</span>
          <h3>Lista de precios y totales</h3>
        </div>
      </div>

      <div className="budget-controls">
        <label>Mano de obra %<input type="number" value={laborPercent} onChange={event => setLaborPercent(Number(event.target.value) || 0)} /></label>
        <label>Mano de obra manual<input type="number" placeholder="Opcional" value={manualLabor} onChange={event => setManualLabor(event.target.value)} /></label>
        <label>Recargo final %<input type="number" value={finalPercent} onChange={event => setFinalPercent(Number(event.target.value) || 0)} /></label>
      </div>

      <div className="budget-total-grid">
        <span>Materiales<strong>{formatCurrency(budget.totalMaterials)}</strong></span>
        <span>Mano de obra<strong>{formatCurrency(budget.labor)}</strong></span>
        <span>Subtotal<strong>{formatCurrency(budget.subtotal)}</strong></span>
        <span>Precio final<strong>{formatCurrency(budget.finalPrice)}</strong></span>
      </div>

      <details className="price-detail" open>
        <summary>Detalle de precios</summary>
        <div className="price-row price-head">
          <span>Material</span>
          <span>Producto elegido</span>
          <span>Cantidad</span>
          <span>Total</span>
        </div>
        {budget.rows.map(row => (
          <PriceRow
            key={row.item.key}
            row={row}
            catalog={catalog}
            priceMap={priceMap}
            priceFavorites={priceFavorites}
            updatePriceMap={updatePriceMap}
          />
        ))}
      </details>
    </section>
  );
}

function PriceRow({ row, catalog, priceMap, priceFavorites, updatePriceMap }) {
  const [query, setQuery] = useState("");
  const key = materialKey(row.item);
  const selected = findProductForMaterial(row.item, catalog, priceMap, priceFavorites);
  const results = searchCatalog(catalog, query);
  const selectedCode = priceMap[key] || selected?.codigo || "";
  const visibleProducts = selected && !results.some(product => product.codigo === selected.codigo)
    ? [selected, ...results]
    : results;

  return (
    <div className="price-row">
      <span>
        <strong>{row.item.item}</strong>
        <small>{formatMeasure(row.item.length)} x {formatMeasure(row.item.width)} - {row.item.color}</small>
      </span>
      <span className="price-picker">
        <small>{selected ? `Elegido: ${selected.codigo} - ${selected.descripcion}` : "Sin producto elegido"}</small>
        <input
          value={query}
          placeholder="Buscar dentro de la lista..."
          onChange={event => setQuery(event.target.value)}
        />
        <select
          value={selectedCode}
          onChange={event => updatePriceMap(key, event.target.value)}
          disabled={!catalog.length}
        >
          <option value="">{catalog.length ? "Seleccionar producto..." : "Cargá una lista de precios"}</option>
          {visibleProducts.map(product => (
            <option key={product.codigo} value={product.codigo}>
              {product.codigo} - {product.descripcion} - {formatCurrency(product.precio)}
            </option>
          ))}
        </select>
        {catalog.length ? <em>{visibleProducts.length} productos disponibles{query ? " con ese filtro" : ""}.</em> : null}
      </span>
      <span>{formatNeededQuantity(row)}</span>
      <strong>{formatCurrency(row.subtotal)}</strong>
    </div>
  );
}

function formatNeededQuantity(row) {
  const needed = Number(row.quantityNeeded ?? row.item.quantity ?? 0);
  const unit = row.item.unit === "mm" ? "mm" : "u.";
  const neededText = row.item.unit === "mm" ? formatMmAsMeters(needed) : `${needed} ${unit}`;
  if (!row.product) return neededText;
  return row.detail ? `${neededText} / comprar ${row.detail}` : neededText;
}

function OptimizationSection({ optimization, settings, defaults = {}, setSettings }) {
  return (
    <details className="card optimization-master-detail" open>
      <summary className="material-table-title">
        <h3>Optimizacion de placas</h3>
        <span>{optimization.pieces.totalBoards + optimization.backs.totalBoards} placas totales</span>
      </summary>
      <section className="optimization-grid">
        <OrientationPanel optimization={optimization} settings={settings} defaults={defaults} setSettings={setSettings} />
        <OptimizationGroup title="Optimizacion placas 18mm" data={optimization.pieces} />
        <OptimizationGroup title="Optimizacion fondos 3mm" data={optimization.backs} />
      </section>
    </details>
  );
}

function OrientationPanel({ optimization, settings, defaults = {}, setSettings }) {
  const colors = [...new Set([
    ...optimization.pieces.groups.map(group => group.color),
    ...optimization.backs.groups.map(group => group.color)
  ])];
  const fromLibrary = colors.filter(color => defaults[color] && !settings[color]).length;

  return (
    <section className="card orientation-panel">
      <div>
        <span className="kicker">Vetas y rotacion</span>
        <h3>Orientacion de corte por material</h3>
        <p>La biblioteca manda por defecto: sin veta puede rotar, con veta no rota. Si cambias algo aca, queda manual para esta produccion.</p>
        <small className="orientation-summary">{fromLibrary} material(es) tomando regla desde biblioteca.</small>
      </div>
      <div className="orientation-grid">
        {colors.map(color => (
          <label key={color}>
            {color}
            <select value={settings[color] || defaults[color] || defaultOrientationForColor(color)} onChange={event => setSettings({ ...settings, [color]: event.target.value })}>
              <option value="free">Puede rotar</option>
              <option value="preserve">No rotar</option>
              <option value="grain-horizontal">Veta a lo largo</option>
              <option value="grain-vertical">Veta a lo ancho</option>
            </select>
            <small>{orientationSourceLabel(color, settings, defaults)}</small>
          </label>
        ))}
      </div>
    </section>
  );
}

function OptimizationGroup({ title, data }) {
  return (
    <section className="card optimization-card">
      <div className="material-table-title">
        <h3>{title}</h3>
        <span>{data.totalBoards} placas - {data.totalCuts} cortes estimados</span>
      </div>

      {data.groups.length ? data.groups.map(group => (
        <details className="optimization-detail" key={`${data.label}-${group.color}`} open>
          <summary>
            <strong>{group.color}</strong>
            <span>{group.boards.length} placas - {group.placedCount} piezas - {orientationLabel(group.orientation)}</span>
          </summary>
          {group.boards.map(board => (
            <div className="board-summary" key={`${group.color}-${board.number}`}>
              <div className="board-summary-head">
                <div>
                  <strong>Placa {board.number}</strong>
                  <span>Uso {Math.round(board.efficiency * 100)}% - sobrante {formatArea(board.wasteArea)}</span>
                </div>
                <BoardPreview board={board} />
              </div>
              <ol className="board-piece-list">
                {board.placements.map((piece, index) => (
                  <li key={piece.id}>
                    <span>{index + 1}. {piece.item}</span>
                    <strong>{piece.length} x {piece.width} mm{piece.rotated ? " - rotada" : ""}</strong>
                  </li>
                ))}
              </ol>
            </div>
          ))}
          {group.oversized.length ? (
            <div className="optimization-warning">
              {group.oversized.length} pieza(s) no entran con la orientacion elegida. Cambia a "Puede rotar" o revisa la medida.
            </div>
          ) : null}
        </details>
      )) : (
        <div className="material-empty">Sin piezas para optimizar.</div>
      )}

      {data.oversized.length ? (
        <div className="optimization-warning">
          Hay piezas fuera de placa con la orientacion actual. Revisa medidas u orientacion antes de generar corte.
        </div>
      ) : null}
    </section>
  );
}

function BoardPreview({ board }) {
  const margin = 5;
  const previewWidth = 100;
  const previewHeight = 66;
  const scaleX = (previewWidth - margin * 2) / Math.max(1, board.length);
  const scaleY = (previewHeight - margin * 2) / Math.max(1, board.width);
  return (
    <svg className="board-preview" viewBox={`0 0 ${previewWidth} ${previewHeight}`} role="img" aria-label={`Vista placa ${board.number}`}>
      <rect className="board-preview-bg" x={margin} y={margin} width={previewWidth - margin * 2} height={previewHeight - margin * 2}></rect>
      {board.placements.map(piece => (
        <rect
          className="board-preview-piece"
          key={piece.id}
          x={margin + piece.x * scaleX}
          y={margin + piece.y * scaleY}
          width={Math.max(1, piece.length * scaleX)}
          height={Math.max(1, piece.width * scaleY)}
        ></rect>
      ))}
    </svg>
  );
}

function defaultOrientationForColor(color) {
  const normalized = String(color || "").toLowerCase();
  return normalized.includes("blanco") || normalized.includes("fondo") ? "free" : "preserve";
}

function orientationLabel(value) {
  if (value === "free") return "puede rotar";
  if (value === "grain-horizontal") return "veta a lo largo";
  if (value === "grain-vertical") return "veta a lo ancho";
  return "sin rotar";
}

function orientationSourceLabel(color, settings = {}, defaults = {}) {
  const value = settings[color] || defaults[color] || defaultOrientationForColor(color);
  const label = orientationLabel(value);
  if (settings[color]) return `Manual: ${label}`;
  if (defaults[color] === "free") return "Biblioteca: sin veta, puede rotar";
  if (defaults[color] === "preserve") return "Biblioteca: con veta, no rotar";
  return `Automatico: ${label}`;
}

function MaterialTable({ title, items, compact = false }) {
  return (
    <details className="card material-table-card material-table-detail" open>
      <summary className="material-table-title">
        <h3>{title}</h3>
        <span>{items.length} items</span>
      </summary>
      <div className="material-table">
        <div className="material-row material-head">
          <span>Item</span>
          <span>Largo</span>
          <span>Ancho</span>
          <span>Cant.</span>
          {!compact ? <span>Color</span> : null}
        </div>
        {items.length ? items.map(item => (
          <div className="material-row" key={item.key}>
            <span>{item.item}</span>
            <span>{formatMeasure(item.length)}</span>
            <span>{formatMeasure(item.width)}</span>
            <strong>{formatQuantity(item)}</strong>
            {!compact ? <span>{item.color}</span> : null}
          </div>
        )) : (
          <div className="material-empty">Sin items para esta seccion.</div>
        )}
      </div>
    </details>
  );
}

function formatMeasure(value) {
  if (value === "-" || value === undefined || value === null || value === "") return "-";
  return `${value} mm`;
}

function formatQuantity(item) {
  if (item.unit === "mm") return formatMmAsMeters(item.quantity);
  return item.quantity;
}

function formatMmAsMeters(mm) {
  const meters = Number(mm || 0) / 1000;
  return `${meters.toFixed(2)} m`;
}

function formatArea(mm2) {
  const m2 = Number(mm2 || 0) / 1000000;
  return `${m2.toFixed(2)} m2`;
}

function formatCurrency(value) {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0
  }).format(Number(value || 0));
}

function PlacardEditor({ form, save, onUndo, canUndo, onBrief, onNext }) {
  const [surveyCanvas, setSurveyCanvas] = useState(null);
  const [dragging, setDragging] = useState(null);
  const [selectedSpace, setSelectedSpace] = useState(null);
  const [renderRotation, setRenderRotation] = useState({ x: -14, y: -30 });
  const [renderDrag, setRenderDrag] = useState(null);
  const [touchEdit, setTouchEdit] = useState(false);
  const [touchRender, setTouchRender] = useState(false);
  const [renderZoom, setRenderZoom] = useState(1);
  const placard = normalizePlacard(form.placard, form.furniture);
  const selectedIds = placard.selectedPieceIds?.length ? placard.selectedPieceIds : (placard.selectedPieceId ? [placard.selectedPieceId] : []);
  const selected = findPlacardPiece(placard, selectedIds[0]);
  const totalCellWidth = placard.cells.reduce((sum, cell) => sum + Number(cell.width || 0), 0) || 1;
  const totalLayoutWidth = totalCellWidth + BOARD_THICKNESS * (placard.cells.length + 1);
  const ajusteMm = placard.ajuste ? 80 : 0;
  const banquinaMm = placard.banquina ? 100 : 0;
  const altoUtil = Math.max(1, Number(placard.height || 1) - ajusteMm - banquinaMm);
  const mueble = { ...placard, height: altoUtil, ajuste: false, banquina: false };

  function updatePlacard(patch) {
    save({ ...form, placard: { ...placard, ...patch } });
  }

  function updatePlacardHeightSafe(patch) {
    const oldUsefulHeight = getUsefulPlacardHeight(placard);
    const nextPlacard = { ...placard, ...patch };
    const nextUsefulHeight = getUsefulPlacardHeight(nextPlacard);
    const heightChanged = Math.abs(oldUsefulHeight - nextUsefulHeight) > 1;
    save({
      ...form,
      placard: {
        ...nextPlacard,
        selectedPieceId: "",
        selectedPieceIds: [],
        cells: heightChanged
          ? placard.cells.map(cell => remapCellUsefulHeight(cell, oldUsefulHeight, nextUsefulHeight))
          : nextPlacard.cells
      }
    });
    if (heightChanged) setSelectedSpace(null);
  }

  useEffect(() => {
    function clearSelectionOnOutsideClick(event) {
      if (!selectedIds.length && !selectedSpace) return;
      if (event.target.closest(".placard-canvas, .placard-render-card, .placard-tools, .placard-inspector, .placard-top-toolbar, .add-toolbar, .selection-toolbar, .editor-undo-button")) return;
      setSelectedSpace(null);
      save({ ...form, placard: { ...placard, selectedPieceId: "", selectedPieceIds: [] } });
    }

    document.addEventListener("pointerdown", clearSelectionOnOutsideClick);
    return () => document.removeEventListener("pointerdown", clearSelectionOnOutsideClick);
  }, [form, placard, save, selectedIds.length, selectedSpace]);

  function updateCell(cellId, patch) {
    updatePlacard({
      cells: placard.cells.map(cell => cell.id === cellId ? { ...cell, ...patch } : cell)
    });
  }

  function updateNestedPiece(cellId, collection, pieceId, patch) {
    const cell = placard.cells.find(item => item.id === cellId);
    if (!cell) return;
    updateCell(cellId, {
      [collection]: cell[collection].map(piece => piece.id === pieceId ? { ...piece, ...patch } : piece)
    });
  }

function selectPiece(id, append = false) {
    setSelectedSpace(null);
    const nextIds = append
      ? (selectedIds.includes(id) ? selectedIds.filter(item => item !== id) : [...selectedIds, id])
      : [id];
    updatePlacard({ selectedPieceId: nextIds[0] || "", selectedPieceIds: nextIds });
  }

  function structurePieceClass(id, base) {
    const classes = [base];
    if (selectedIds.includes(id)) classes.push("selected");
    if (placard.pieceColors[id]) classes.push("colored");
    return classes.join(" ");
  }

  function selectSpace(cellId, space, clickCount = 1) {
    if (clickCount >= 4) {
      setSelectedSpace(null);
      updatePlacard({ selectedPieceId: placard.cells[0]?.id || "", selectedPieceIds: placard.cells.map(cell => cell.id) });
      return;
    }
    if (clickCount >= 3) {
      setSelectedSpace(null);
      updatePlacard({ selectedPieceId: cellId, selectedPieceIds: [cellId] });
      return;
    }
    if (clickCount >= 2) {
      if (space.parentSpace) {
        setSelectedSpace({ cellId, ...space.parentSpace });
        updatePlacard({ selectedPieceId: "", selectedPieceIds: [] });
        return;
      }
      setSelectedSpace(null);
      updatePlacard({ selectedPieceId: cellId, selectedPieceIds: [cellId] });
      return;
    }
    setSelectedSpace({ cellId, ...space });
    updatePlacard({ selectedPieceId: "", selectedPieceIds: [] });
  }

  function shouldAppendSelection(event) {
    return event.shiftKey || event.ctrlKey || event.metaKey || event.button === 2;
  }

  function selectedCell() {
    if (selectedSpace?.cellId) return placard.cells.find(cell => cell.id === selectedSpace.cellId);
    if (selected?.kind === "cell") return placard.cells.find(cell => cell.id === selected.cellId);
    if (selected?.cellId) return placard.cells.find(cell => cell.id === selected.cellId);
    return placard.cells[0];
  }

  function selectedTargetRange(cell, minimum = 90) {
    if (!cell || selectedSpace?.cellId !== cell.id) return null;
    const start = Number(selectedSpace.start || 0);
    const end = Number(selectedSpace.end || 0);
    if (end - start < minimum) return null;
    return { start, end };
  }

  function selectedTargetY(cell, fallback, minimum = 90) {
    const range = selectedTargetRange(cell, minimum);
    if (!range) return fallback;
    return Math.round((range.start + range.end) / 2);
  }

  function selectedSpaceWidthPatch(cell) {
    if (!cell || selectedSpace?.cellId !== cell.id || selectedSpace.xStart === undefined || selectedSpace.xWidth === undefined) return {};
    return {
      xStart: Math.max(0, Number(selectedSpace.xStart || 0)),
      xWidth: Math.max(80, Math.min(Number(cell.width || 0), Number(selectedSpace.xWidth || cell.width || 0)))
    };
  }

  function setPieceColor(color) {
    if (!selectedIds.length) return;
    const nextColors = { ...placard.pieceColors };
    selectedIds.forEach(id => {
      nextColors[id] = color;
    });
    updatePlacard({
      pieceColors: nextColors
    });
  }

  function setDoorMode(mode) {
    const recommendedDoors = mode === "corredizas" ? recommendSlidingDoors(placard.width) : mode === "sin" ? 0 : placard.doorCount || 2;
    updatePlacard({
      doors: mode,
      doorCount: recommendedDoors,
      batienteHardware: mode === "batientes" ? (placard.batienteHardware || "manijon") : placard.batienteHardware
    });
  }

  function setHasDoors(value) {
    if (value === "no") {
      setDoorMode("sin");
      return;
    }
    setDoorMode(placard.doors === "sin" ? "corredizas" : placard.doors);
  }

  function setCellCount(value) {
    const count = Math.max(1, Number(value) || 1);
    updatePlacard({ cells: resizePlacardCells(placard, count) });
  }

  function addCell() {
    setCellCount(placard.cells.length + 1);
  }

  function removeSelected() {
    if (!selectedIds.length) return;
    const cellIdsToRemove = new Set(selectedIds.filter(id => findPlacardPiece(placard, id)?.kind === "cell"));
    if (cellIdsToRemove.size) {
      if (placard.cells.length <= 1) return;
      const nextCells = placard.cells.filter(cell => !cellIdsToRemove.has(cell.id));
      updatePlacard({
        selectedPieceId: "",
        selectedPieceIds: [],
        cells: resizePlacardCells({ ...placard, cells: nextCells }, nextCells.length)
      });
      return;
    }
    const ids = new Set(selectedIds);
    const drawerIdsFromFronts = new Set(
      selectedIds
        .map(id => findPlacardPiece(placard, id))
        .filter(piece => piece?.kind === "drawerFront")
        .map(piece => piece.drawerId)
    );
    updatePlacard({
      selectedPieceId: "",
      selectedPieceIds: [],
      cells: placard.cells.map(cell => ({
        ...cell,
        shelves: cell.shelves.filter(piece => !ids.has(piece.id)),
        drawers: cell.drawers.filter(piece => !ids.has(piece.id) && !drawerIdsFromFronts.has(piece.id)),
        percheros: cell.percheros.filter(piece => !ids.has(piece.id)),
        organizers: cell.organizers.filter(piece => !ids.has(piece.id)),
        shoeShelves: cell.shoeShelves.filter(piece => !ids.has(piece.id)),
        pulloutShelves: cell.pulloutShelves.filter(piece => !ids.has(piece.id))
      }))
    });
  }

  function addShelf() {
    const cell = selectedCell();
    if (!cell) return;
    const y = selectedTargetY(cell, Math.floor(altoUtil / 2), pieceFootprint("shelf"));
    updateCell(cell.id, {
      shelves: [...cell.shelves, { id: `estante-${Date.now()}`, y, ...selectedSpaceWidthPatch(cell) }]
    });
  }

  function addBalancedPiece(collection, prefix, extra = {}, footprint = 90) {
    const cell = selectedCell();
    if (!cell) return;
    const targetRange = selectedTargetRange(cell, footprint);
    const range = targetRange || freeRanges(cell, mueble, 0, 0, collection)[0];
    if (!range) {
      notifyNoSpace(prefix);
      return;
    }
    const widthPatch = selectedSpaceWidthPatch(cell);
    const current = cell[collection].filter(piece => {
      const sameWidth = Object.keys(widthPatch).length
        ? Number(piece.xStart || 0) === Number(widthPatch.xStart || 0) && Number(piece.xWidth || cell.width || 0) === Number(widthPatch.xWidth || cell.width || 0)
        : piece.xStart === undefined && piece.xWidth === undefined;
      return piece.y >= range.start && piece.y <= range.end && sameWidth;
    });
    const nextCount = current.length + 1;
    if (range.end - range.start < nextCount * footprint) {
      notifyNoSpace(prefix);
      return;
    }
    const balanced = spreadPieces(prefix, nextCount, range.start + footprint / 2, range.end - footprint / 2)
      .map(piece => ({ ...piece, ...extra, ...widthPatch }));
    const currentIds = new Set(current.map(piece => piece.id));
    updateCell(cell.id, {
      [collection]: [
        ...cell[collection].filter(piece => !currentIds.has(piece.id)),
        ...balanced
      ]
    });
  }

  function addDrawers() {
    const cell = selectedCell();
    if (!cell) return;
    const drawer = makeDrawerBlock(mueble, 0, 1, 0);
    const range = selectedTargetRange(cell, drawer.height);
    const y = range ? range.end - drawer.height : drawer.y;
    updateCell(cell.id, {
      drawers: [{ id: `cajonera-${Date.now()}`, ...drawer, y, ...selectedSpaceWidthPatch(cell) }]
    });
  }

  function addDrawerType(type) {
    const cell = selectedCell();
    if (!cell) return;
    const widthPatch = selectedSpaceWidthPatch(cell);
    if (Object.keys(widthPatch).length && Number(widthPatch.xWidth || 0) < 150) {
      notifyNoSpace("cajones");
      return;
    }
    const current = cell.drawers.find(drawer => pieceMatchesWidthPatch(drawer, widthPatch, cell)) || { small: 0, large: 0 };
    const small = Number(current.small || 0) + (type === "small" ? 1 : 0);
    const large = Number(current.large || 0) + (type === "large" ? 1 : 0);
    const drawer = makeDrawerBlock(mueble, 0, small, large, current.fronts);
    const range = selectedTargetRange(cell, drawer.height);
    if (range) drawer.y = range.end - drawer.height;
    const blocked = getCellOccupiedRanges(cell, "drawers", widthPatch).some(range => drawer.y < range.end && drawer.y + drawer.height > range.start);
    if (blocked) {
      notifyNoSpace("cajones");
      return;
    }
    const nextDrawer = { id: current.id || `cajonera-${Date.now()}`, ...drawer, ...widthPatch };
    updateCell(cell.id, {
      drawers: current.id
        ? cell.drawers.map(item => item.id === current.id ? nextDrawer : item)
        : [...cell.drawers, nextDrawer]
    });
  }

  function addPerchero() {
    const cell = selectedCell();
    if (!cell) return;
    const baulera = cell.shelves.find(shelf => shelf.role === "baulera");
    const defaultY = baulera ? Number(baulera.y) + 60 : Math.floor(altoUtil * 0.55);
    updateCell(cell.id, {
      percheros: [...cell.percheros, { id: `perchero-${Date.now()}`, y: defaultY, ...selectedSpaceWidthPatch(cell) }]
    });
  }

  function addOrganizer() {
    const cell = selectedCell();
    if (!cell) return;
    const selectedRange = selectedTargetRange(cell, 300);
    const range = selectedRange || findOrganizerRange(cell, mueble, 0, 0);
    if (!range) {
      notifyNoSpace("ordenador");
      return;
    }
    updateCell(cell.id, {
      organizers: [...cell.organizers, { ...makeOrganizer(cell, range.start, range.end), ...selectedSpaceWidthPatch(cell) }]
    });
  }

  function addVerticalDivider() {
    const cell = selectedCell();
    if (!cell) return;
    const range = selectedTargetRange(cell, 300);
    if (!range) {
      notifyNoSpace("lateral divisor");
      return;
    }
    updateCell(cell.id, {
      organizers: [...cell.organizers, { ...makeOrganizer(cell, range.start, range.end, { dividerOnly: true }), ...selectedSpaceWidthPatch(cell) }]
    });
    setSelectedSpace(null);
  }

  function addShoeShelf() {
    const cell = selectedCell();
    if (!cell) return;
    const y = selectedTargetY(cell, Math.floor(altoUtil / 2), pieceFootprint("shoeShelf"));
    updateCell(cell.id, {
      shoeShelves: [...cell.shoeShelves, { id: `botinero-${Date.now()}`, y, angle: 15, frontHeight: 50, ...selectedSpaceWidthPatch(cell) }]
    });
  }

  function addPulloutShelf() {
    const cell = selectedCell();
    if (!cell) return;
    const y = selectedTargetY(cell, Math.floor(altoUtil / 2), pieceFootprint("pulloutShelf"));
    updateCell(cell.id, {
      pulloutShelves: [...cell.pulloutShelves, { id: `extraible-${Date.now()}`, y, frontHeight: 50, ...selectedSpaceWidthPatch(cell) }]
    });
  }

  function setCellShelvesCount(value) {
    const cell = selectedCell();
    if (!cell) return;
    const count = Math.max(0, Number(value) || 0);
    const baulera = cell.shelves.filter(shelf => shelf.role === "baulera");
    const targetRange = selectedTargetRange(cell, count * pieceFootprint("shelf"));
    const shelves = targetRange
      ? spreadPieces("estante", count, targetRange.start + 45, targetRange.end - 45).map(piece => ({ ...piece, ...selectedSpaceWidthPatch(cell) }))
      : spreadAvailablePieces(cell, "estante", count, mueble, 0, 0, "shelves");
    if (count > 0 && shelves.length < count) {
      notifyNoSpace("estantes");
      return;
    }
    updateCell(cell.id, { shelves: [...baulera, ...shelves] });
  }

  function setCellPercherosCount(value) {
    const cell = selectedCell();
    if (!cell) return;
    const count = Math.max(0, Number(value) || 0);
    if (count === 0) {
      updateCell(cell.id, { percheros: [] });
      return;
    }
    const baulera = cell.shelves.find(shelf => shelf.role === "baulera");
    const firstY = (baulera ? Number(baulera.y || 0) : 400) + 60;
    const bottomY = altoUtil - 120;
    if (firstY >= bottomY) {
      notifyNoSpace("percheros");
      return;
    }
    const percheros = [{ id: `perchero-${Date.now()}-1`, y: firstY }];
    if (count > 1) {
      percheros.push(...spreadPieces("perchero", count - 1, firstY + 120, bottomY));
    }
    updateCell(cell.id, { percheros });
  }

  function setCellShoeShelvesCount(value) {
    const cell = selectedCell();
    if (!cell) return;
    const count = Math.max(0, Number(value) || 0);
    const targetRange = selectedTargetRange(cell, count * pieceFootprint("shoeShelf"));
    const pieces = (targetRange
      ? spreadPieces("botinero", count, targetRange.start + 65, targetRange.end - 65).map(piece => ({ ...piece, ...selectedSpaceWidthPatch(cell) }))
      : spreadAvailablePieces(cell, "botinero", count, mueble, 0, 0, "shoeShelves"))
      .map(piece => ({ ...piece, angle: 15, frontHeight: 50 }));
    if (count > 0 && pieces.length < count) {
      notifyNoSpace("botineros");
      return;
    }
    updateCell(cell.id, { shoeShelves: pieces });
  }

  function setCellPulloutShelvesCount(value) {
    const cell = selectedCell();
    if (!cell) return;
    const count = Math.max(0, Number(value) || 0);
    const targetRange = selectedTargetRange(cell, count * pieceFootprint("pulloutShelf"));
    const pieces = (targetRange
      ? spreadPieces("extraible", count, targetRange.start + 65, targetRange.end - 65).map(piece => ({ ...piece, ...selectedSpaceWidthPatch(cell) }))
      : spreadAvailablePieces(cell, "extraible", count, mueble, 0, 0, "pulloutShelves"))
      .map(piece => ({ ...piece, frontHeight: 50 }));
    if (count > 0 && pieces.length < count) {
      notifyNoSpace("extraibles");
      return;
    }
    updateCell(cell.id, { pulloutShelves: pieces });
  }

  function setCellDrawerCount(kind, value) {
    const cell = selectedCell();
    if (!cell) return;
    const widthPatch = selectedSpaceWidthPatch(cell);
    if (Object.keys(widthPatch).length && Number(widthPatch.xWidth || 0) < 150) {
      notifyNoSpace("cajones");
      return;
    }
    const current = cell.drawers.find(drawer => pieceMatchesWidthPatch(drawer, widthPatch, cell)) || { small: 0, large: 0 };
    const small = kind === "small" ? Math.max(0, Number(value) || 0) : Number(current.small || 0);
    const large = kind === "large" ? Math.max(0, Number(value) || 0) : Number(current.large || 0);
    if (small + large === 0) {
      updateCell(cell.id, { drawers: current.id ? cell.drawers.filter(drawer => drawer.id !== current.id) : cell.drawers });
      return;
    }
    const drawer = makeDrawerBlock(mueble, 0, small, large, current.fronts);
    const range = selectedTargetRange(cell, drawer.height);
    if (range) drawer.y = range.end - drawer.height;
    const blocked = getCellOccupiedRanges(cell, "drawers", widthPatch).some(range => drawer.y < range.end && drawer.y + drawer.height > range.start);
    if (blocked) {
      notifyNoSpace("cajones");
      return;
    }
    const nextDrawer = { id: current.id || `cajonera-${Date.now()}`, ...drawer, ...widthPatch };
    updateCell(cell.id, {
      drawers: current.id
        ? cell.drawers.map(item => item.id === current.id ? nextDrawer : item)
        : [...cell.drawers, nextDrawer]
    });
  }

  function pieceMatchesWidthPatch(piece, widthPatch, cell) {
    if (!Object.keys(widthPatch).length) return piece.xStart === undefined && piece.xWidth === undefined;
    const pieceStart = piece.xStart === undefined ? 0 : Number(piece.xStart || 0);
    const pieceWidth = piece.xWidth === undefined ? Number(cell.width || 0) : Number(piece.xWidth || 0);
    return Math.abs(pieceStart - Number(widthPatch.xStart || 0)) < 2 && Math.abs(pieceWidth - Number(widthPatch.xWidth || 0)) < 2;
  }

  function setOrganizerActive(active) {
    const cell = selectedCell();
    if (!cell) return;
    if (!active) {
      updateCell(cell.id, { organizers: [] });
      return;
    }
    const selectedRange = selectedTargetRange(cell, 300);
    const range = selectedRange || findOrganizerRange(cell, mueble, 0, 0);
    if (!range) {
      notifyNoSpace("ordenador");
      return;
    }
    updateCell(cell.id, { organizers: [{ ...makeOrganizer(cell, range.start, range.end), ...selectedSpaceWidthPatch(cell) }] });
  }

  function updateSelectedPosition(value) {
    if (!selected) return;
    const numeric = Number(value) || 0;
    if (selected.kind === "shelf") updateNestedPiece(selected.cellId, "shelves", selected.id, { y: numeric });
    if (selected.kind === "perchero") updateNestedPiece(selected.cellId, "percheros", selected.id, { y: numeric });
    if (selected.kind === "drawer") updateNestedPiece(selected.cellId, "drawers", selected.id, { y: numeric });
    if (selected.kind === "organizer") updateNestedPiece(selected.cellId, "organizers", selected.id, { yTop: numeric });
    if (selected.kind === "shoeShelf") updateNestedPiece(selected.cellId, "shoeShelves", selected.id, { y: numeric });
    if (selected.kind === "pulloutShelf") updateNestedPiece(selected.cellId, "pulloutShelves", selected.id, { y: numeric });
  }

  function moveSelectedDrawerFront(direction) {
    if (!selected || selected.kind !== "drawerFront") return;
    const cell = placard.cells.find(item => item.id === selected.cellId);
    const drawer = cell?.drawers.find(item => item.id === selected.drawerId);
    if (!cell || !drawer) return;
    const fronts = drawer.fronts?.length ? [...drawer.fronts] : makeDrawerFronts(drawer.small, drawer.large);
    const index = fronts.findIndex(front => front.id === selected.id);
    const nextIndex = index + direction;
    if (index < 0 || nextIndex < 0 || nextIndex >= fronts.length) return;
    const nextFronts = [...fronts];
    const moved = nextFronts[index];
    nextFronts[index] = nextFronts[nextIndex];
    nextFronts[nextIndex] = moved;
    updateNestedPiece(cell.id, "drawers", drawer.id, { fronts: nextFronts });
  }

  function updateSelectedBottom(value) {
    if (!selected || selected.kind !== "organizer") return;
    updateNestedPiece(selected.cellId, "organizers", selected.id, { yBottom: Number(value) || 0 });
  }

  function updateSelectedAngle(value) {
    if (!selected || selected.kind !== "shoeShelf") return;
    updateNestedPiece(selected.cellId, "shoeShelves", selected.id, { angle: Number(value) || 15 });
  }

  function startDrag(event, piece) {
    if (event.pointerType === "touch" && !touchEdit) return;
    event.preventDefault();
    event.stopPropagation();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Si el navegador no permite capturar el puntero, el arrastre sigue con el canvas.
    }
    selectPiece(piece.id, shouldAppendSelection(event));
    setDragging(piece);
  }

  function moveDraggedPiece(event) {
    if (!dragging) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const y = Math.round(((event.clientY - rect.top) / rect.height) * altoUtil);
    const minY = 0;
    const maxY = altoUtil;
    const clampedY = Math.max(minY, Math.min(maxY, y));
    if (dragging.collection === "cells") {
      resizeCellDivider(dragging.index, event.currentTarget, event.clientX);
      return;
    }
    const targetCell = findCellAtClientX(event.currentTarget, event.clientX);
    const cell = placard.cells.find(item => item.id === dragging.cellId);
    const piece = cell?.[dragging.collection]?.find(item => item.id === dragging.id);
    if (dragging.axis === "split" && piece && cell) {
      const cellRect = event.currentTarget.querySelector(`[data-cell-id="${cell.id}"]`)?.getBoundingClientRect();
      if (!cellRect) return;
      const localX = event.clientX - cellRect.left;
      const xStartPx = (Number(piece.xStart || 0) / Number(cell.width || 1)) * cellRect.width;
      const xWidthPx = (Number(piece.xWidth || cell.width || 1) / Number(cell.width || 1)) * cellRect.width;
      const oldRatio = Math.max(.18, Math.min(.82, Number(piece.splitRatio || .5)));
      const ratio = Math.max(.18, Math.min(.82, (localX - xStartPx) / Math.max(1, xWidthPx)));
      updateCell(cell.id, resizePiecesForMovedDivider(cell, piece, oldRatio, ratio));
      return;
    }
    if (targetCell && cell && targetCell.id !== cell.id && piece && !dragging.edge) {
      const movedPiece = { ...piece, ...findSubcellWidthPatch(targetCell, event.currentTarget, event.clientX) };
      const nextCells = placard.cells.map(item => {
        if (item.id === cell.id) {
          return { ...item, [dragging.collection]: item[dragging.collection].filter(entry => entry.id !== dragging.id) };
        }
        if (item.id === targetCell.id) {
          return { ...item, [dragging.collection]: [...item[dragging.collection], movedPiece] };
        }
        return item;
      });
      updatePlacard({ cells: nextCells });
      setDragging({ ...dragging, cellId: targetCell.id });
      return;
    }
    let patch = dragging.edge === "bottom" ? { yBottom: clampedY } : dragging.edge === "top" ? { yTop: clampedY } : { y: clampedY };
    if (dragging.collection === "drawers" && piece) {
      const height = Number(piece.height || 0);
      patch = { y: Math.max(minY, Math.min(maxY - height, clampedY)) };
    }
    if (dragging.collection === "organizers" && piece) {
      const minHeight = 300;
      if (dragging.edge === "bottom") patch = { yBottom: Math.max(Number(piece.yTop || minY) + minHeight, Math.min(maxY, clampedY)) };
      if (dragging.edge === "top") patch = { yTop: Math.max(minY, Math.min(Number(piece.yBottom || maxY) - minHeight, clampedY)) };
    }
    if (!dragging.edge && dragging.collection !== "percheros") {
      patch = { ...patch, ...findSubcellWidthPatch(cell, event.currentTarget, event.clientX) };
    }
    updateNestedPiece(dragging.cellId, dragging.collection, dragging.id, patch);
  }

  function findCellAtClientX(canvas, clientX) {
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
    let cursor = 0;
    for (const cell of placard.cells) {
      const widthPx = ((Number(cell.width || 0) + BOARD_THICKNESS) / totalLayoutWidth) * rect.width;
      if (x >= cursor && x <= cursor + widthPx) return cell;
      cursor += widthPx;
    }
    return placard.cells[placard.cells.length - 1];
  }

  function findSubcellWidthPatch(cell, canvas, clientX) {
    const cellRect = canvas.querySelector(`[data-cell-id="${cell.id}"]`)?.getBoundingClientRect();
    if (!cellRect) return { xStart: undefined, xWidth: undefined };
    const localMm = Math.max(0, Math.min(Number(cell.width || 0), ((clientX - cellRect.left) / Math.max(1, cellRect.width)) * Number(cell.width || 0)));
    const divider = cell.organizers.find(item => item.dividerOnly && localMm >= Number(item.xStart || 0) && localMm <= Number(item.xStart || 0) + Number(item.xWidth || cell.width || 0));
    if (!divider) return { xStart: undefined, xWidth: undefined };
    const xStart = Number(divider.xStart || 0);
    const xWidth = Number(divider.xWidth || cell.width || 0);
    const split = Math.max(.18, Math.min(.82, Number(divider.splitRatio || .5)));
    const splitX = xStart + xWidth * split;
    if (localMm <= splitX) return { xStart, xWidth: splitX - xStart };
    return { xStart: splitX, xWidth: xStart + xWidth - splitX };
  }

  function resizePiecesForMovedDivider(cell, divider, oldRatio, newRatio) {
    const baseX = Number(divider.xStart || 0);
    const baseWidth = Number(divider.xWidth || cell.width || 0);
    const oldSplit = baseX + baseWidth * oldRatio;
    const newSplit = baseX + baseWidth * newRatio;
    const oldLeft = { xStart: baseX, xWidth: oldSplit - baseX };
    const oldRight = { xStart: oldSplit, xWidth: baseX + baseWidth - oldSplit };
    const newLeft = { xStart: baseX, xWidth: newSplit - baseX };
    const newRight = { xStart: newSplit, xWidth: baseX + baseWidth - newSplit };
    const resize = piece => {
      if (sameWidth(piece, oldLeft, cell)) return { ...piece, ...newLeft };
      if (sameWidth(piece, oldRight, cell)) return { ...piece, ...newRight };
      return piece;
    };
    return {
      organizers: cell.organizers.map(item => item.id === divider.id ? { ...item, splitRatio: newRatio } : resize(item)),
      shelves: cell.shelves.map(resize),
      drawers: cell.drawers.map(resize),
      percheros: cell.percheros.map(resize),
      shoeShelves: cell.shoeShelves.map(resize),
      pulloutShelves: cell.pulloutShelves.map(resize)
    };
  }

  function sameWidth(piece, target, cell) {
    const pieceStart = piece.xStart === undefined ? 0 : Number(piece.xStart || 0);
    const pieceWidth = piece.xWidth === undefined ? Number(cell.width || 0) : Number(piece.xWidth || 0);
    return Math.abs(pieceStart - target.xStart) < 2 && Math.abs(pieceWidth - target.xWidth) < 2;
  }

  function scalePieceToCellWidth(piece, oldWidth, newWidth) {
    if (piece.xStart === undefined && piece.xWidth === undefined) return piece;
    const ratio = Number(newWidth || 0) / Math.max(1, Number(oldWidth || 1));
    const patch = {};
    if (piece.xStart !== undefined) patch.xStart = Math.round(Number(piece.xStart || 0) * ratio);
    if (piece.xWidth !== undefined) patch.xWidth = Math.round(Number(piece.xWidth || 0) * ratio);
    return { ...piece, ...patch };
  }

  function scaleCellToWidth(cell, newWidth) {
    const oldWidth = Number(cell.width || 1);
    return {
      ...cell,
      width: newWidth,
      shelves: cell.shelves.map(piece => scalePieceToCellWidth(piece, oldWidth, newWidth)),
      drawers: cell.drawers.map(piece => scalePieceToCellWidth(piece, oldWidth, newWidth)),
      percheros: cell.percheros.map(piece => scalePieceToCellWidth(piece, oldWidth, newWidth)),
      organizers: cell.organizers.map(piece => scalePieceToCellWidth(piece, oldWidth, newWidth)),
      shoeShelves: cell.shoeShelves.map(piece => scalePieceToCellWidth(piece, oldWidth, newWidth)),
      pulloutShelves: cell.pulloutShelves.map(piece => scalePieceToCellWidth(piece, oldWidth, newWidth))
    };
  }

  function resizeCellDivider(index, canvas, clientX) {
    const rect = canvas.getBoundingClientRect();
    const pointerPercent = ((clientX - rect.left) / rect.width) * 100;
    const fixedWidth = BOARD_THICKNESS * (placard.cells.length + 1);
    const leftFixed = BOARD_THICKNESS * (index + 1);
    const rightFixed = BOARD_THICKNESS * (placard.cells.length - index - 1);
    const leftPercent = ((placard.cells.slice(0, index).reduce((sum, cell) => sum + Number(cell.width || 0), 0) + leftFixed) / totalLayoutWidth) * 100;
    const rightPercent = 100 - ((placard.cells.slice(index + 2).reduce((sum, cell) => sum + Number(cell.width || 0), 0) + rightFixed) / totalLayoutWidth) * 100;
    const leftWidth = ((Math.max(leftPercent + 6, Math.min(pointerPercent, rightPercent - 6)) / 100) * totalLayoutWidth) - (placard.cells.slice(0, index).reduce((sum, cell) => sum + Number(cell.width || 0), 0) + BOARD_THICKNESS * (index + 1));
    const pairTotal = Number(placard.cells[index].width || 0) + Number(placard.cells[index + 1].width || 0);
    const nextLeft = Math.max(120, Math.min(pairTotal - 120, Math.round(leftWidth)));
    const nextRight = Math.max(120, pairTotal - nextLeft);
    updatePlacard({
      cells: placard.cells.map((cell, cellIndex) => {
        if (cellIndex === index) return scaleCellToWidth(cell, nextLeft);
        if (cellIndex === index + 1) return scaleCellToWidth(cell, nextRight);
        return cell;
      })
    });
  }

  function stopDrag() {
    if (dragging) setDragging(null);
    if (renderDrag) setRenderDrag(null);
  }

  function startRenderDrag(event) {
    if (event.pointerType === "touch" && !touchRender) return;
    event.preventDefault();
    setRenderDrag({ x: event.clientX, y: event.clientY, rotation: renderRotation });
  }

  function moveRenderDrag(event) {
    if (!renderDrag) return;
    setRenderRotation({
      x: Math.max(-55, Math.min(25, renderDrag.rotation.x - (event.clientY - renderDrag.y) * 0.25)),
      y: renderDrag.rotation.y + (event.clientX - renderDrag.x) * 0.35
    });
  }

  const activeCell = selectedCell();
  const activeShelvesCount = activeCell ? activeCell.shelves.filter(shelf => shelf.role !== "baulera").length : 0;
  const activeDrawer = activeCell?.drawers[0];

  return (
    <>
      <div className="page-head">
        <div>
          <span className="kicker">Editor</span>
          <h2>Editor Placard</h2>
          <p>Selecciona una celda, agrega piezas y movelas desde el plano o desde los campos de medida.</p>
        </div>
        <div className="page-head-actions">
          <button type="button" className="secondary" onClick={() => {
            const preview = document.getElementById("wardrobe-room-3d");
            if (preview) { preview.open = true; preview.scrollIntoView({ block: "start" }); }
          }}>Vestidor en 3D</button>
          <button type="button" className="secondary" onClick={onBrief}>Ficha de trabajo</button>
          <button type="button" onClick={onNext}>Continuar a produccion</button>
          <button type="button" className="editor-undo-button" disabled={!canUndo} onClick={onUndo} title="Paso atrás">↶</button>
        </div>
      </div>

      <section className="placard-editor-shell">
        <div className="placard-top-toolbar card">
          <label>Alto<input type="number" value={placard.height} onChange={event => updatePlacardHeightSafe({ height: Number(event.target.value) || 1 })} /></label>
          <label>Ancho<input type="number" value={placard.width} onChange={event => updatePlacard({ width: Number(event.target.value) || 1 })} /></label>
          <label>Prof.<input type="number" value={placard.depth} onChange={event => updatePlacard({ depth: Number(event.target.value) || 1 })} /></label>
          <LedInteriorControl value={placard.ledInterior} placardDoors={placard.doors} onChange={value => updatePlacard({ ledInterior: value })} />
          {placard.ledInterior && <LedSidesControl value={placard.ledSides} onChange={value => updatePlacard({ ledSides: value })} />}
          <label>Celdas<input type="number" min="1" value={placard.cells.length} onChange={event => setCellCount(event.target.value)} /></label>
          <label>Banquina<select value={placard.banquina ? "con" : "sin"} onChange={event => updatePlacardHeightSafe({ banquina: event.target.value === "con" })}><option value="con">Con</option><option value="sin">Sin</option></select></label>
          <label>Ajuste<select value={placard.ajuste ? "con" : "sin"} onChange={event => updatePlacardHeightSafe({ ajuste: event.target.value === "con" })}><option value="con">Con</option><option value="sin">Sin</option></select></label>
          <label>Puertas<select value={placard.doors === "sin" ? "no" : "si"} onChange={event => setHasDoors(event.target.value)}><option value="si">Con</option><option value="no">Sin</option></select></label>
          {placard.doors !== "sin" ? <label>Tipo<select value={placard.doors} onChange={event => setDoorMode(event.target.value)}><option value="corredizas">Corredizas</option><option value="batientes">Batientes</option></select></label> : null}
          {placard.doors !== "sin" ? <label>Puertas<input type="number" min="1" value={placard.doorCount} onChange={event => updatePlacard({ doorCount: Number(event.target.value) || 1 })} /></label> : null}
          {placard.doors === "batientes" ? <label>Herraje<select value={placard.batienteHardware || "manijon"} onChange={event => updatePlacard({ batienteHardware: event.target.value })}><option value="manijon">Manijon</option><option value="manija">Manija</option><option value="push">Push</option></select></label> : null}
          <label>Tirador de cajones<select value={placard.drawerHardware || ""} onChange={event => updatePlacard({ drawerHardware: event.target.value })}>
            <option value="">Sin perfil de canto</option><option value="manijon">Manijón superior</option>
          </select></label>
          <HandleProfileControl value={placard.handleProfile} onChange={handleProfile => updatePlacard({ handleProfile })} />
          <HandleFinishControl value={placard.handleFinish} onChange={handleFinish => updatePlacard({ handleFinish })} />
        </div>

        <aside className="add-toolbar card" aria-label="Agregar piezas">
          <ToggleControl checked={touchEdit} onChange={setTouchEdit}>Arrastre táctil</ToggleControl>
          <button type="button" className="undo-tool-button" disabled={!canUndo} onClick={onUndo} title="Paso atras">↶</button>
          <button type="button" title="Agregar estante" onClick={() => addBalancedPiece("shelves", "estante", {}, pieceFootprint("shelf"))}>+ Est.</button>
          <button type="button" title="Agregar perchero" onClick={addPerchero}>+ Per.</button>
          <button type="button" title="Agregar cajon chico" onClick={() => addDrawerType("small")}>+ Ch.</button>
          <button type="button" title="Agregar cajon grande" onClick={() => addDrawerType("large")}>+ Gr.</button>
          <button type="button" title="Agregar ordenador" onClick={addOrganizer}>+ Ord.</button>
          <button type="button" title="Agregar botinero" onClick={() => addBalancedPiece("shoeShelves", "botinero", { angle: 15, frontHeight: 50 }, pieceFootprint("shoeShelf"))}>+ Bot.</button>
          <button type="button" title="Agregar extraible" onClick={() => addBalancedPiece("pulloutShelves", "extraible", { frontHeight: 50 }, pieceFootprint("pulloutShelf"))}>+ Ext.</button>
          <button type="button" title="Agregar lateral divisor" onClick={addVerticalDivider}>+ Lat.</button>
        </aside>

        <div className="placard-stage card">
          <div
            className={`placard-canvas${touchEdit ? "" : " allow-touch-scroll"}`}
            ref={setSurveyCanvas}
            style={{ aspectRatio: `${Math.max(1, placard.width)} / ${Math.max(1, altoUtil)}` }}
            onPointerMove={moveDraggedPiece}
            onPointerUp={stopDrag}
            onPointerCancel={stopDrag}
            onPointerLeave={stopDrag}
          >
            <button type="button" className={structurePieceClass("techo", "structure-board structure-top")} style={{ height: `${cellHeightPercent(mueble, BOARD_THICKNESS)}%` }} onClick={event => selectPiece("techo", shouldAppendSelection(event))} title="Techo"></button>
            <button type="button" className={structurePieceClass("piso", "structure-board structure-bottom")} style={{ height: `${cellHeightPercent(mueble, BOARD_THICKNESS)}%` }} onClick={event => selectPiece("piso", shouldAppendSelection(event))} title="Piso"></button>
            <button type="button" className={structurePieceClass("lateral-terminal-izq", "structure-board structure-left")} style={{ width: `${(BOARD_THICKNESS / Math.max(1, Number(placard.width || 1))) * 100}%` }} onClick={event => selectPiece("lateral-terminal-izq", shouldAppendSelection(event))} title="Lateral terminal izquierdo"></button>
            <button type="button" className={structurePieceClass("lateral-terminal-der", "structure-board structure-right")} style={{ width: `${(BOARD_THICKNESS / Math.max(1, Number(placard.width || 1))) * 100}%` }} onClick={event => selectPiece("lateral-terminal-der", shouldAppendSelection(event))} title="Lateral terminal derecho"></button>
            <div className="dimension dimension-width">{placard.width} mm</div>
            <div className="dimension dimension-height">{altoUtil} mm</div>
            {placard.cells.map((cell, index) => {
              const cellPercent = ((Number(cell.width || 0) + BOARD_THICKNESS) / totalLayoutWidth) * 100;
              return (
                <div className="placard-cell" key={cell.id} data-cell-id={cell.id} style={{ width: `${cellPercent}%`, top: 0, height: "100%" }}>
                  <div className="dimension dimension-cell">{Math.round(Number(cell.width || 0))} mm</div>
                  <button type="button" className={pieceClass(placard, selectedIds, cell.id, "cell")} onClick={event => selectPiece(cell.id, shouldAppendSelection(event))} onContextMenu={event => { event.preventDefault(); selectPiece(cell.id, true); }}>
                    <span>Celda {index + 1}</span>
                  </button>
                  <CellHoverSpaces cell={cell} placard={mueble} ajusteMm={0} banquinaMm={0} selectedSpace={selectedSpace} onSelectSpace={selectSpace} />
                  <CellVerticalDimensions cell={cell} placard={mueble} ajusteMm={0} banquinaMm={0} />
                  {cell.shelves.map(shelf => <PlanShelf key={shelf.id} placard={mueble} selectedIds={selectedIds} shelf={shelf} cell={cell} selectPiece={selectPiece} startDrag={startDrag} />)}
                  {cell.percheros.map(perchero => <PlanPerchero key={perchero.id} placard={mueble} selectedIds={selectedIds} perchero={perchero} cell={cell} selectPiece={selectPiece} startDrag={startDrag} />)}
                  {cell.organizers.map(organizer => <PlanOrganizer key={organizer.id} placard={mueble} selectedIds={selectedIds} selectedSpace={selectedSpace} organizer={organizer} cell={cell} selectPiece={selectPiece} selectSpace={selectSpace} startDrag={startDrag} />)}
                  {cell.shoeShelves.map(shelf => <PlanShoeShelf key={shelf.id} placard={mueble} selectedIds={selectedIds} shelf={shelf} cell={cell} selectPiece={selectPiece} startDrag={startDrag} />)}
                  {cell.pulloutShelves.map(shelf => <PlanPulloutShelf key={shelf.id} placard={mueble} selectedIds={selectedIds} shelf={shelf} cell={cell} selectPiece={selectPiece} startDrag={startDrag} />)}
                  {cell.drawers.map(drawer => <PlanDrawer key={drawer.id} placard={mueble} selectedIds={selectedIds} drawer={drawer} cell={cell} selectPiece={selectPiece} startDrag={startDrag} />)}
                  {index < placard.cells.length - 1 ? <button type="button" className={structurePieceClass(`lateral-interno-${index + 1}`, "cell-divider-handle")} aria-label="Mover lateral interno" onClick={event => selectPiece(`lateral-interno-${index + 1}`, shouldAppendSelection(event))} onPointerDown={event => startDrag(event, { id: `lateral-interno-${index + 1}`, collection: "cells", index })}></button> : null}
                </div>
              );
            })}
          </div>
          <div className="placard-dimensions">
            <span>Ancho {placard.width} mm</span>
            <span>Alto mueble {altoUtil} mm</span>
            <span>Prof. {placard.depth} mm</span>
          </div>
        </div>

        <FurnitureSurveyPreview form={form} furniture={mueble} bottomOffset={banquinaMm} overlayTarget={surveyCanvas}
          onMoveDivider={(index, delta) => updatePlacard({ cells: placard.cells.map((cell, i) =>
            i === index ? scaleCellToWidth(cell, Number(cell.width) + delta)
              : i === index + 1 ? scaleCellToWidth(cell, Number(cell.width) - delta) : cell
          ) })}
          onMovePiece={(cellId, collection, pieceId, y) => updateNestedPiece(cellId, collection, pieceId, { y })}
          mountingForm={{ ...form, placard, wardrobePlacements: [] }}
          onSaveNotches={manualNotches => save({ ...form, manualNotches })} />
        <RoomModelPreview placard={placard} placements={form.wardrobePlacements} surveyForm={form}
          onPlacementsChange={wardrobePlacements => save({ ...form, wardrobePlacements })} />
        <PlacardRender3D
          placard={mueble}
          rotation={renderRotation}
          zoom={renderZoom}
          setZoom={setRenderZoom}
          onPointerDown={startRenderDrag}
          onPointerMove={moveRenderDrag}
          onPointerUp={stopDrag}
          onPointerLeave={stopDrag}
          touchRender={touchRender}
          onTouchRender={setTouchRender}
        />

        {selectedIds.length > 0 && <aside className="selection-toolbar card">
          <strong>{selected?.label || "Piezas seleccionadas"}</strong>
          <label title="Color de pieza">
            Color
            <select disabled={!selectedIds.length} value={selectedIds.length === 1 ? placard.pieceColors[selectedIds[0]] || "" : ""} onChange={event => setPieceColor(event.target.value)}>
              <option value="">Blanco</option>
              <option value="Roble - Aglomerado 18mm">Roble</option>
              <option value="Negro - MDF 18mm">Negro</option>
              <option value="Gris humo - Aglomerado 18mm">Gris</option>
            </select>
          </label>
          <label title="Posicion vertical">
            Alto
            <input type="number" disabled={!selected || selected.kind === "cell" || selected.kind === "drawerFront"} value={selected?.y || selected?.yTop || ""} onChange={event => updateSelectedPosition(event.target.value)} />
          </label>
          {selected?.kind === "organizer" ? <label title="Altura final">Hasta<input type="number" value={selected.yBottom || ""} onChange={event => updateSelectedBottom(event.target.value)} /></label> : null}
          {selected?.kind === "shoeShelf" ? <label title="Inclinacion">Ang.<input type="number" value={selected.angle || 15} onChange={event => updateSelectedAngle(event.target.value)} /></label> : null}
          {selected?.kind === "drawerFront" ? <button type="button" className="tool-icon-button" onClick={() => moveSelectedDrawerFront(-1)}>↑</button> : null}
          {selected?.kind === "drawerFront" ? <button type="button" className="tool-icon-button" onClick={() => moveSelectedDrawerFront(1)}>↓</button> : null}
          <button type="button" className="tool-icon-button danger" disabled={!selected} onClick={removeSelected} title="Eliminar">×</button>
        </aside>}
        <DoorPreviewCard placard={mueble} />
      </section>
      <div className="bottom-actions editor-flow-actions">
        <button type="button" onClick={onNext}>Continuar a produccion</button>
      </div>
    </>
  );
}

function normalizePlacard(placard, furniture) {
  const normalizedPlacard = {
    ...DEFAULT_FORM.placard,
    ...placard,
    width: Number(placard?.width || furniture?.width || DEFAULT_FORM.placard.width),
    height: Number(placard?.height || furniture?.height || DEFAULT_FORM.placard.height),
    depth: Number(placard?.depth || furniture?.depth || DEFAULT_FORM.placard.depth),
    pieceColors: placard?.pieceColors || {}
  };
  return {
    ...normalizedPlacard,
    cells: normalizePlacardCellWidths(placard?.cells?.length ? placard.cells : DEFAULT_FORM.placard.cells, normalizedPlacard)
      .map(cell => normalizePlacardCell(cell, normalizedPlacard))
  };
}

function DoorPreviewCard({ placard }) {
  if (!placard || placard.doors === "sin") return null;
  const cells = placard.cells || [];
  const totalCellWidth = cells.reduce((sum, cell) => sum + Number(cell.width || 0), 0) || 1;
  const doors = placard.doors === "corredizas"
    ? Array.from({ length: Math.max(1, Number(placard.doorCount || recommendSlidingDoors(placard.width))) }).map((_, index, list) => ({
      key: `corrediza-${index}`,
      left: (index / list.length) * 100,
      width: 100 / list.length,
      label: index + 1,
      className: "sliding-door"
    }))
    : cells.flatMap((cell, cellIndex) => {
      const cellStart = cells.slice(0, cellIndex).reduce((sum, item) => sum + Number(item.width || 0), 0);
      const cellLeft = (cellStart / totalCellWidth) * 100;
      const cellWidthPercent = (Number(cell.width || 0) / totalCellWidth) * 100;
      const count = Number(cell.width || 0) > 563 ? 2 : 1;
      return Array.from({ length: count }).map((_, doorIndex) => ({
        key: `batiente-${cell.id}-${doorIndex}`,
        left: cellLeft + (cellWidthPercent / count) * doorIndex,
        width: cellWidthPercent / count,
        label: count === 2 ? `${cellIndex + 1}.${doorIndex + 1}` : `${cellIndex + 1}`,
        className: "swing-door"
      }));
    });
  const cellBoundaries = [];
  let cursor = 0;
  cells.forEach((cell, index) => {
    if (index > 0) cellBoundaries.push((cursor / totalCellWidth) * 100);
    cursor += Number(cell.width || 0);
  });

  return (
    <aside className="door-preview-card card" aria-label="Vista de puertas">
      <strong>Vista con puertas</strong>
      <div className="door-preview-box">
        {doors.map(door => (
          <span key={door.key} className={door.className} style={{ left: `${door.left}%`, width: `${door.width}%` }}>
            {door.label}
          </span>
        ))}
        {cellBoundaries.map((left, index) => <i key={`cell-${index}`} style={{ left: `${left}%` }} />)}
        {(cells || []).map((cell, index) => {
          const shelf = (cell.shelves || []).find(item => item.role === "baulera");
          if (!shelf) return null;
          const xStart = cells.slice(0, index).reduce((sum, item) => sum + Number(item.width || 0), 0);
          return (
            <b
              key={`baulera-${cell.id}`}
              style={{
                left: `${(xStart / totalCellWidth) * 100}%`,
                width: `${(Number(cell.width || 0) / totalCellWidth) * 100}%`,
                top: `${cellTopPercent(placard, shelf.y)}%`
              }}
            />
          );
        })}
      </div>
    </aside>
  );
}

function usablePlacardWidth(placard, count = placard?.cells?.length || 1) {
  return Math.max(1, Number(placard?.width || 1) - BOARD_THICKNESS * (Number(count || 1) + 1));
}

function normalizePlacardCellWidths(cells, placard) {
  const list = cells || [];
  if (!list.length) return list;
  const usable = usablePlacardWidth(placard, list.length);
  const current = list.reduce((sum, cell) => sum + Number(cell.width || 0), 0) || 1;
  if (Math.abs(current - usable) < 2) return list;
  const ratio = usable / current;
  return list.map(cell => ({ ...cell, width: Math.max(80, Math.round(Number(cell.width || 0) * ratio)) }));
}

function bauleraDefaultY() {
  return 400;
}

function getUsefulPlacardHeight(placard) {
  const ajusteMm = placard?.ajuste ? 80 : 0;
  const banquinaMm = placard?.banquina ? 100 : 0;
  return Math.max(1, Number(placard?.height || 1) - ajusteMm - banquinaMm);
}

function remapCellUsefulHeight(cell, oldHeight, newHeight) {
  const oldUseful = Math.max(1, Number(oldHeight || 1));
  const nextUseful = Math.max(1, Number(newHeight || 1));
  const scaleY = value => Math.max(0, Math.min(nextUseful - BOARD_THICKNESS, Math.round((Number(value || 0) / oldUseful) * nextUseful)));
  const drawerY = drawer => Math.max(0, nextUseful - Number(drawer.height || 0));

  return {
    ...cell,
    shelves: cell.shelves.map(shelf => ({
      ...shelf,
      y: shelf.role === "baulera" ? bauleraDefaultY() : scaleY(shelf.y)
    })),
    drawers: cell.drawers.map(drawer => ({ ...drawer, y: drawerY(drawer) })),
    percheros: cell.percheros.map(perchero => {
      const baulera = cell.shelves.find(shelf => shelf.role === "baulera");
      const oldDefault = baulera ? Number(baulera.y || 0) + 60 : null;
      const wasDefault = oldDefault !== null && Math.abs(Number(perchero.y || 0) - oldDefault) < 40;
      return { ...perchero, y: wasDefault ? bauleraDefaultY() + 60 : scaleY(perchero.y) };
    }),
    organizers: cell.organizers.map(organizer => ({
      ...organizer,
      yTop: scaleY(organizer.yTop),
      yBottom: Math.max(scaleY(organizer.yTop) + 120, Math.min(nextUseful, Math.round((Number(organizer.yBottom || 0) / oldUseful) * nextUseful)))
    })),
    shoeShelves: cell.shoeShelves.map(shelf => ({ ...shelf, y: scaleY(shelf.y) })),
    pulloutShelves: cell.pulloutShelves.map(shelf => ({ ...shelf, y: scaleY(shelf.y) }))
  };
}

function normalizePlacardCell(cell, placard) {
  const shelves = cell.shelves || [];
  const hasBaulera = shelves.some(shelf => shelf.role === "baulera");
  const normalizedShelves = hasBaulera
    ? shelves.map(shelf => {
      if (shelf.role !== "baulera") return shelf;
      const y = Number(shelf.y || 0);
      return Math.abs(y - bauleraDefaultY()) <= 40 ? { ...shelf, y: bauleraDefaultY() } : shelf;
    })
    : [{ id: `baulera-${cell.id || Date.now()}`, y: bauleraDefaultY(), role: "baulera" }, ...shelves];
  return {
    ...cell,
    shelves: normalizedShelves,
    drawers: cell.drawers || [],
    percheros: cell.percheros || [],
    organizers: cell.organizers || [],
    shoeShelves: cell.shoeShelves || [],
    pulloutShelves: cell.pulloutShelves || []
  };
}

function makePlacardCell(index, width, placard = DEFAULT_FORM.placard) {
  return {
    id: `celda-${index + 1}-${Date.now()}`,
    width,
    shelves: [{ id: `baulera-${index + 1}-${Date.now()}`, y: bauleraDefaultY(), role: "baulera" }],
    drawers: [],
    percheros: [],
    organizers: [],
    shoeShelves: [],
    pulloutShelves: []
  };
}

function makeOrganizer(cell, yTop, yBottom, options = {}) {
  const height = Math.max(300, Number(yBottom || 0) - Number(yTop || 0));
  const dividerOnly = Boolean(options.dividerOnly) || height < 500;
  const columns = dividerOnly ? 2 : Number(cell.width || 0) > 830 ? 3 : 2;
  const spaces = dividerOnly ? 1 : Math.max(3, Math.ceil(height / 350));
  return {
    id: `ordenador-${Date.now()}`,
    yTop,
    yBottom,
    columns,
    shelves: dividerOnly ? 0 : Math.max(1, spaces - 1),
    dividerOnly,
    splitRatio: dividerOnly ? .5 : undefined
  };
}

function notifyNoSpace(item) {
  showAppNotice(`No se puede agregar ${item}: no hay espacio suficiente en esa celda sin superponer piezas.`, "Espacio insuficiente");
}

function pieceFootprint(kind) {
  const sizes = {
    shelf: 90,
    perchero: 90,
    shoeShelf: 130,
    pulloutShelf: 130,
    organizer: 360
  };
  return sizes[kind] || 90;
}

function getCellOccupiedRanges(cell, excludeCollection = "", horizontalSpace = null) {
  const ranges = [];
  if (excludeCollection !== "shelves") {
    cell.shelves
      .filter(shelf => pieceOverlapsHorizontalSpace(shelf, horizontalSpace, cell))
      .forEach(shelf => ranges.push({ start: Number(shelf.y || 0), end: Number(shelf.y || 0) + BOARD_THICKNESS, source: shelf.role || "shelf" }));
  } else {
    cell.shelves
      .filter(shelf => shelf.role === "baulera" && pieceOverlapsHorizontalSpace(shelf, horizontalSpace, cell))
      .forEach(shelf => ranges.push({ start: Number(shelf.y || 0), end: Number(shelf.y || 0) + BOARD_THICKNESS, source: "baulera" }));
  }
  if (excludeCollection !== "percheros") {
    cell.percheros
      .filter(perchero => pieceOverlapsHorizontalSpace(perchero, horizontalSpace, cell))
      .forEach(perchero => ranges.push({ start: Number(perchero.y || 0) - 45, end: Number(perchero.y || 0) + 45, source: "perchero" }));
  }
  if (excludeCollection !== "shoeShelves") {
    cell.shoeShelves
      .filter(shelf => pieceOverlapsHorizontalSpace(shelf, horizontalSpace, cell))
      .forEach(shelf => ranges.push({ start: Number(shelf.y || 0) - 65, end: Number(shelf.y || 0) + 65, source: "botinero" }));
  }
  if (excludeCollection !== "pulloutShelves") {
    cell.pulloutShelves
      .filter(shelf => pieceOverlapsHorizontalSpace(shelf, horizontalSpace, cell))
      .forEach(shelf => ranges.push({ start: Number(shelf.y || 0) - 65, end: Number(shelf.y || 0) + 65, source: "extraible" }));
  }
  if (excludeCollection !== "drawers") {
    cell.drawers
      .filter(drawer => pieceOverlapsHorizontalSpace(drawer, horizontalSpace, cell))
      .forEach(drawer => ranges.push({ start: Number(drawer.y || 0), end: Number(drawer.y || 0) + Number(drawer.height || 0), source: "drawer" }));
  }
  if (excludeCollection !== "organizers") {
    cell.organizers
      .filter(organizer => !organizer.dividerOnly && pieceOverlapsHorizontalSpace(organizer, horizontalSpace, cell))
      .forEach(organizer => ranges.push({ start: Number(organizer.yTop || 0), end: Number(organizer.yBottom || 0), source: "organizer" }));
  }
  return ranges
    .filter(range => Number.isFinite(range.start) && Number.isFinite(range.end))
    .sort((a, b) => a.start - b.start);
}

function freeRanges(cell, placard, ajusteMm, banquinaMm, excludeCollection = "") {
  const min = Number(ajusteMm || 0) + 70;
  const max = Number(placard.height || 2200) - Number(banquinaMm || 0) - 70;
  const occupied = getCellOccupiedRanges(cell, excludeCollection);
  const ranges = [];
  let cursor = min;
  occupied.forEach(range => {
    const start = Math.max(min, range.start);
    const end = Math.min(max, range.end);
    if (start > cursor) ranges.push({ start: cursor, end: start });
    cursor = Math.max(cursor, end);
  });
  if (cursor < max) ranges.push({ start: cursor, end: max });
  return ranges.filter(range => range.end - range.start > 0);
}

function spreadAvailablePieces(cell, prefix, count, placard, ajusteMm, banquinaMm, excludeCollection) {
  if (count <= 0) return [];
  const size = pieceFootprint(prefix === "botinero" ? "shoeShelf" : prefix === "extraible" ? "pulloutShelf" : prefix === "perchero" ? "perchero" : "shelf");
  const ranges = freeRanges(cell, placard, ajusteMm, banquinaMm, excludeCollection)
    .sort((a, b) => (b.end - b.start) - (a.end - a.start));
  for (const range of ranges) {
    if (range.end - range.start >= count * size) {
      return spreadPieces(prefix, count, range.start + size / 2, range.end - size / 2);
    }
  }
  return [];
}

function findOrganizerRange(cell, placard, ajusteMm, banquinaMm) {
  const drawers = cell.drawers || [];
  const occupied = getCellOccupiedRanges(cell, "organizers");
  const minHeight = 520;
  const idealHeight = 1050;
  if (drawers.length) {
    const drawerTop = Math.min(...drawers.map(drawer => Number(drawer.y || 0)));
    const blockersAbove = occupied.filter(range => range.end <= drawerTop && range.source !== "drawer");
    const closestAbove = blockersAbove.length ? Math.max(...blockersAbove.map(range => range.end)) : Number(ajusteMm || 0) + 400;
    const start = closestAbove;
    const end = drawerTop;
    if (end - start >= minHeight) return { start, end };
  }
  const ranges = freeRanges(cell, placard, ajusteMm, banquinaMm, "organizers")
    .map(range => ({ start: range.start, end: Math.min(range.end, Number(placard.height || 2200) - Number(banquinaMm || 0) - 400) }))
    .filter(range => range.end - range.start >= minHeight)
    .sort((a, b) => (b.end - b.start) - (a.end - a.start));
  const range = ranges[0];
  if (!range) return null;
  const end = range.end;
  const start = Math.max(range.start, end - idealHeight);
  return { start, end };
}

function makeDrawerBlock(placard, banquinaMm, small, large, currentFronts = []) {
  const nextFronts = makeDrawerFronts(small, large, currentFronts);
  const gaps = Math.max(0, nextFronts.length - 1) * 3;
  const height = (small * 150) + (large * 300) + gaps;
  return {
    y: Number(placard.height || 2200) - Number(banquinaMm || 0) - height,
    height,
    small,
    large,
    fronts: nextFronts
  };
}

function makeDrawerFronts(small, large, currentFronts = []) {
  const desired = [
    ...Array.from({ length: Number(small || 0) }).map((_, index) => ({ type: "small", height: 150, label: `Chico ${index + 1}` })),
    ...Array.from({ length: Number(large || 0) }).map((_, index) => ({ type: "large", height: 300, label: `Grande ${index + 1}` }))
  ];
  const used = new Set();
  const preserved = desired.map(item => {
    const existing = currentFronts.find(front => !used.has(front.id) && front.type === item.type);
    if (!existing) return { ...item, id: `frente-${item.type}-${Date.now()}-${Math.random().toString(16).slice(2)}` };
    used.add(existing.id);
    return { ...existing, height: item.height, label: item.label };
  });
  return preserved;
}

function recommendSlidingDoors(width) {
  const usableWidth = Math.max(1, Number(width || 0));
  return Math.max(2, Math.ceil(usableWidth / 774));
}

function placardDepthRules(placard) {
  const total = Number(placard?.depth || 600);
  const internalBase = Math.max(1, total - (placard?.doors === "corredizas" ? 100 : 0));
  return {
    total,
    internalBase,
    internalShelf: Math.max(1, internalBase - 2),
    organizerSide: Math.max(1, internalBase - 2),
    organizerShelf: Math.max(1, internalBase - 4)
  };
}

function spreadPieces(prefix, count, startY, endY) {
  if (count <= 0) return [];
  if (count === 1) return [{ id: `${prefix}-${Date.now()}-1`, y: Math.round((Number(startY) + Number(endY)) / 2) }];
  const distance = Math.max(1, Number(endY) - Number(startY));
  const step = distance / (count + 1);
  return Array.from({ length: count }).map((_, index) => ({
    id: `${prefix}-${Date.now()}-${index + 1}`,
    y: Math.round(Number(startY) + step * (index + 1))
  }));
}

function resizePlacardCells(placard, count) {
  const width = Math.floor(usablePlacardWidth(placard, count) / count);
  const nextCells = [];
  for (let i = 0; i < count; i++) {
    const current = placard.cells[i];
    nextCells.push(current ? normalizePlacardCell({ ...current, width }, placard) : makePlacardCell(i, width, placard));
  }
  return nextCells;
}

function findPlacardPiece(placard, id) {
  if (!id) return null;
  if (id === "techo") return { id, kind: "structure", label: "Techo" };
  if (id === "piso") return { id, kind: "structure", label: "Piso" };
  if (id === "lateral-terminal-izq") return { id, kind: "structure", label: "Lateral terminal izquierdo" };
  if (id === "lateral-terminal-der") return { id, kind: "structure", label: "Lateral terminal derecho" };
  const internalMatch = String(id).match(/^lateral-interno-(\d+)$/);
  if (internalMatch) return { id, kind: "structure", label: `Lateral interno ${internalMatch[1]}` };
  for (const cell of placard.cells) {
    if (cell.id === id) return { id, kind: "cell", cellId: cell.id, label: "Celda completa" };
    const shelf = cell.shelves.find(item => item.id === id);
    if (shelf) return { ...shelf, kind: "shelf", collection: "shelves", cellId: cell.id, label: shelf.role === "baulera" ? "Piso de baulera" : "Estante" };
    const perchero = cell.percheros.find(item => item.id === id);
    if (perchero) return { ...perchero, kind: "perchero", collection: "percheros", cellId: cell.id, label: "Perchero" };
    const drawer = cell.drawers.find(item => item.id === id);
    if (drawer) return { ...drawer, kind: "drawer", collection: "drawers", cellId: cell.id, label: "Cajonera" };
    for (const drawerBlock of cell.drawers) {
      const front = (drawerBlock.fronts || makeDrawerFronts(drawerBlock.small, drawerBlock.large)).find(item => item.id === id);
      if (front) return { ...front, kind: "drawerFront", cellId: cell.id, drawerId: drawerBlock.id, label: `Cajon ${front.type === "large" ? "grande" : "chico"}` };
    }
    const organizer = cell.organizers.find(item => item.id === id);
    if (organizer) return { ...organizer, kind: "organizer", collection: "organizers", cellId: cell.id, label: "Ordenador" };
    const shoeShelf = cell.shoeShelves.find(item => item.id === id);
    if (shoeShelf) return { ...shoeShelf, kind: "shoeShelf", collection: "shoeShelves", cellId: cell.id, label: "Estante botinero" };
    const pulloutShelf = cell.pulloutShelves.find(item => item.id === id);
    if (pulloutShelf) return { ...pulloutShelf, kind: "pulloutShelf", collection: "pulloutShelves", cellId: cell.id, label: "Estante extraible" };
  }
  return null;
}

function pieceClass(placard, selectedIds, id, base) {
  const classes = [base, "plan-piece"];
  if (selectedIds.includes(id)) classes.push("selected");
  if (placard.pieceColors[id]) classes.push("colored");
  return classes.join(" ");
}

function cellTopPercent(placard, y) {
  const height = Number(placard.height || 1);
  const ajusteMm = placard.ajuste ? 80 : 0;
  const banquinaMm = placard.banquina ? 100 : 0;
  const usefulHeight = Math.max(1, height - ajusteMm - banquinaMm);
  return ((Number(y || 0) - ajusteMm) / usefulHeight) * 100;
}

function cellHeightPercent(placard, mm) {
  const height = Number(placard.height || 1);
  const ajusteMm = placard.ajuste ? 80 : 0;
  const banquinaMm = placard.banquina ? 100 : 0;
  const usefulHeight = Math.max(1, height - ajusteMm - banquinaMm);
  return (Number(mm || 0) / usefulHeight) * 100;
}

function pieceWidthStyle(cell, piece) {
  const cellWidth = Math.max(1, Number(cell?.width || 1));
  if (piece.xStart === undefined || piece.xWidth === undefined) return {};
  return {
    left: `${(Number(piece.xStart || 0) / cellWidth) * 100}%`,
    width: `${(Number(piece.xWidth || cellWidth) / cellWidth) * 100}%`
  };
}

function PlanShelf({ placard, selectedIds, shelf, cell, selectPiece, startDrag }) {
  const top = cellTopPercent(placard, shelf.y);
  const height = cellHeightPercent(placard, BOARD_THICKNESS);
  return (
    <button
      type="button"
      className={pieceClass(placard, selectedIds, shelf.id, "plan-shelf")}
      style={{ ...pieceWidthStyle(cell, shelf), top: `${top}%`, height: `${height}%` }}
      onClick={event => selectPiece(shelf.id, event.shiftKey || event.ctrlKey || event.metaKey)}
      onContextMenu={event => { event.preventDefault(); selectPiece(shelf.id, true); }}
      onPointerDown={event => startDrag(event, { id: shelf.id, cellId: cell.id, collection: "shelves" })}
    >
      {shelf.role === "baulera" ? "piso baulera" : "estante"}
    </button>
  );
}

function CellVerticalDimensions({ cell, placard, ajusteMm, banquinaMm }) {
  const points = getCellDimensionPoints(cell, placard, ajusteMm, banquinaMm);
  const segments = [];
  for (let i = 0; i < points.length - 1; i++) {
    const start = points[i];
    const end = points[i + 1];
    const distance = Math.round(end.y - start.y);
    if (distance < 35) continue;
    segments.push({ start, end, distance });
  }
  return (
    <div className="cell-vertical-dimensions" aria-hidden="true">
      {segments.map((segment, index) => {
        const top = cellTopPercent(placard, segment.start.y);
        const height = cellHeightPercent(placard, segment.end.y - segment.start.y);
        return (
          <span key={`${segment.start.key}-${segment.end.key}-${index}`} style={{ top: `${top}%`, height: `${height}%` }}>
            <em>{segment.distance} mm</em>
          </span>
        );
      })}
    </div>
  );
}

function CellHoverSpaces({ cell, placard, ajusteMm, banquinaMm, selectedSpace, onSelectSpace }) {
  const spaces = [];
  const horizontalBands = getCellHorizontalBands(cell, placard, ajusteMm, banquinaMm);

  horizontalBands.forEach(horizontalSpace => {
    const points = getCellDimensionPoints(cell, placard, ajusteMm, banquinaMm, horizontalSpace, {
      top: horizontalSpace.yTop,
      bottom: horizontalSpace.yBottom
    });
    for (let i = 0; i < points.length - 1; i++) {
      const start = points[i];
      const end = points[i + 1];
      const height = Math.round(end.y - start.y);
      if (height < 35) continue;
      const baseSpace = {
        key: `${horizontalSpace.key}-${start.key}-${end.key}-${i}`,
        start: start.y,
        end: end.y,
        top: cellTopPercent(placard, start.y),
        heightPercent: cellHeightPercent(placard, end.y - start.y),
        height
      };
      spaces.push({
        ...baseSpace,
        xStart: horizontalSpace.xStart,
        xWidth: horizontalSpace.xWidth,
        leftPercent: horizontalSpace.leftPercent,
        widthPercent: horizontalSpace.widthPercent,
        width: Math.round(horizontalSpace.xWidth),
        parentSpace: horizontalSpace.parentSpace ? { ...baseSpace, ...horizontalSpace.parentSpace } : undefined
      });
    }
  });

  return (
    <div className="cell-hover-spaces">
      {spaces.map(space => (
        <button
          type="button"
          key={space.key}
          className={selectedSpace?.cellId === cell.id && selectedSpace?.key === space.key ? "selected-space" : ""}
          style={{ left: `${space.leftPercent}%`, width: `${space.widthPercent}%`, top: `${space.top}%`, height: `${space.heightPercent}%` }}
          onClick={event => {
            event.preventDefault();
            event.stopPropagation();
            onSelectSpace(cell.id, space, event.detail);
          }}
        >
          <em>{space.width} x {space.height} mm</em>
        </button>
      ))}
    </div>
  );
}

function getCellHorizontalBands(cell, placard, ajusteMm, banquinaMm) {
  const cellWidth = Math.max(1, Number(cell.width || 1));
  const top = Number(ajusteMm || 0);
  const bottom = Number(placard.height || 2200) - Number(banquinaMm || 0);
  const fullBand = (key, yTop, yBottom) => ({
    key,
    yTop,
    yBottom,
    xStart: 0,
    xWidth: cellWidth,
    leftPercent: 0,
    widthPercent: 100
  });
  const divider = cell.organizers.find(piece => piece.dividerOnly);
  if (!divider) {
    return [fullBand("full", top, bottom)];
  }
  const dividerTop = Math.max(top, Math.min(bottom - BOARD_THICKNESS, Number(divider.yTop || top)));
  const dividerBottom = Math.max(dividerTop + BOARD_THICKNESS, Math.min(bottom, Number(divider.yBottom || bottom)));
  const xStart = Number(divider.xStart || 0);
  const xWidth = Number(divider.xWidth || cellWidth);
  const ratio = Math.max(.18, Math.min(.82, Number(divider.splitRatio || .5)));
  const dividerCenter = xStart + xWidth * ratio;
  const dividerLeftFace = Math.max(xStart, dividerCenter - BOARD_THICKNESS / 2);
  const dividerRightFace = Math.min(xStart + xWidth, dividerCenter + BOARD_THICKNESS / 2);
  const leftWidth = Math.max(1, dividerLeftFace - xStart);
  const rightStart = dividerRightFace;
  const rightWidth = Math.max(1, xStart + xWidth - rightStart);
  const parentSpace = {
    xStart,
    xWidth,
    leftPercent: (xStart / cellWidth) * 100,
    widthPercent: (xWidth / cellWidth) * 100,
    width: Math.round(xWidth)
  };
  const bands = [];
  if (dividerTop - top > 35) bands.push(fullBand("full-top", top, dividerTop));
  bands.push(
    {
      key: `${divider.id}-left`,
      yTop: dividerTop,
      yBottom: dividerBottom,
      xStart,
      xWidth: leftWidth,
      leftPercent: (xStart / cellWidth) * 100,
      widthPercent: (leftWidth / cellWidth) * 100,
      parentSpace
    },
    {
      key: `${divider.id}-right`,
      yTop: dividerTop,
      yBottom: dividerBottom,
      xStart: rightStart,
      xWidth: rightWidth,
      leftPercent: (rightStart / cellWidth) * 100,
      widthPercent: (rightWidth / cellWidth) * 100,
      parentSpace
    }
  );
  if (bottom - dividerBottom > 35) bands.push(fullBand("full-bottom", dividerBottom, bottom));
  return bands;
}

function pieceOverlapsHorizontalSpace(piece, space, cell) {
  if (!space) return true;
  const pieceStart = piece.xStart === undefined ? 0 : Number(piece.xStart || 0);
  const pieceWidth = piece.xWidth === undefined ? Number(cell.width || 0) : Number(piece.xWidth || 0);
  const pieceEnd = pieceStart + pieceWidth;
  const spaceStart = Number(space.xStart || 0);
  const spaceEnd = spaceStart + Number(space.xWidth || 0);
  const isFullPiece = piece.xStart === undefined && piece.xWidth === undefined;
  if (isFullPiece) return pieceEnd > spaceStart + 2 && pieceStart < spaceEnd - 2;
  const pieceCenter = pieceStart + pieceWidth / 2;
  return pieceCenter >= spaceStart - 2 && pieceCenter <= spaceEnd + 2;
}

function getCellDimensionPoints(cell, placard, ajusteMm, banquinaMm, horizontalSpace = null, bounds = null) {
  const top = Number(bounds?.top ?? ajusteMm ?? 0);
  const bottom = Number(bounds?.bottom ?? (Number(placard.height || 2200) - Number(banquinaMm || 0)));
  const clearTop = Math.min(bottom, top + BOARD_THICKNESS);
  const clearBottom = Math.max(clearTop, bottom - BOARD_THICKNESS);
  const points = [
    { key: "techo-cara-inferior", y: clearTop, label: "techo" },
    { key: "piso-cara-superior", y: clearBottom, label: "piso" }
  ];
  cell.shelves
    .filter(piece => pieceOverlapsHorizontalSpace(piece, horizontalSpace, cell))
    .forEach(piece => {
      const y = Number(piece.y || 0);
      const label = piece.role === "baulera" ? "baulera" : "estante";
      points.push({ key: `${piece.id}-top`, y, label });
      points.push({ key: `${piece.id}-bottom`, y: y + BOARD_THICKNESS, label });
    });
  cell.percheros
    .filter(piece => pieceOverlapsHorizontalSpace(piece, horizontalSpace, cell))
    .forEach(piece => points.push({ key: piece.id, y: Number(piece.y || 0), label: "perchero" }));
  cell.shoeShelves
    .filter(piece => pieceOverlapsHorizontalSpace(piece, horizontalSpace, cell))
    .forEach(piece => {
      const y = Number(piece.y || 0);
      points.push({ key: `${piece.id}-top`, y, label: "botinero" });
      points.push({ key: `${piece.id}-bottom`, y: y + BOARD_THICKNESS, label: "botinero" });
    });
  cell.pulloutShelves
    .filter(piece => pieceOverlapsHorizontalSpace(piece, horizontalSpace, cell))
    .forEach(piece => {
      const y = Number(piece.y || 0);
      points.push({ key: `${piece.id}-top`, y, label: "extraible" });
      points.push({ key: `${piece.id}-bottom`, y: y + BOARD_THICKNESS, label: "extraible" });
    });
  cell.drawers.filter(piece => pieceOverlapsHorizontalSpace(piece, horizontalSpace, cell)).forEach(piece => {
    points.push({ key: `${piece.id}-top`, y: Number(piece.y || 0), label: "cajonera" });
    points.push({ key: `${piece.id}-bottom`, y: Number(piece.y || 0) + Number(piece.height || 0), label: "cajonera" });
  });
  cell.organizers
    .filter(piece => !piece.dividerOnly && pieceOverlapsHorizontalSpace(piece, horizontalSpace, cell))
    .forEach(piece => {
    points.push({ key: `${piece.id}-top`, y: Number(piece.yTop || 0), label: "ordenador" });
    points.push({ key: `${piece.id}-bottom`, y: Number(piece.yBottom || 0), label: "ordenador" });
    const rows = Math.max(1, Number(piece.shelves ?? 1) + 1);
    const height = Number(piece.yBottom || 0) - Number(piece.yTop || 0);
    for (let i = 1; i < rows; i++) {
      const y = Number(piece.yTop || 0) + (height / rows) * i;
      points.push({ key: `${piece.id}-row-${i}-top`, y, label: "estante ordenador" });
      points.push({ key: `${piece.id}-row-${i}-bottom`, y: y + BOARD_THICKNESS, label: "estante ordenador" });
    }
  });
  return points
    .filter(point => Number.isFinite(point.y) && point.y >= clearTop && point.y <= clearBottom)
    .sort((a, b) => a.y - b.y)
    .filter((point, index, list) => index === 0 || Math.abs(point.y - list[index - 1].y) > 4);
}

function PlanPerchero({ placard, selectedIds, perchero, cell, selectPiece, startDrag }) {
  const top = cellTopPercent(placard, perchero.y);
  return (
    <button
      type="button"
      className={pieceClass(placard, selectedIds, perchero.id, "plan-perchero")}
      style={{ ...pieceWidthStyle(cell, perchero), top: `${top}%` }}
      onClick={event => selectPiece(perchero.id, event.shiftKey || event.ctrlKey || event.metaKey)}
      onContextMenu={event => { event.preventDefault(); selectPiece(perchero.id, true); }}
      onPointerDown={event => startDrag(event, { id: perchero.id, cellId: cell.id, collection: "percheros" })}
    >
      perchero
    </button>
  );
}

function PlanOrganizer({ placard, selectedIds, selectedSpace, organizer, cell, selectPiece, selectSpace, startDrag }) {
  const visualJoin = organizer.dividerOnly ? 1 : 0;
  const clampedTopMm = Math.max(0, Math.min(Number(placard.height || 0) - BOARD_THICKNESS, Number(organizer.yTop || 0) - visualJoin));
  const clampedBottomMm = Math.max(clampedTopMm + BOARD_THICKNESS, Math.min(Number(placard.height || 0), Number(organizer.yBottom || 0) + visualJoin));
  const top = cellTopPercent(placard, clampedTopMm);
  const height = cellHeightPercent(placard, Math.max(BOARD_THICKNESS, clampedBottomMm - clampedTopMm));
  const columns = organizer.dividerOnly ? 2 : Number(organizer.columns || (Number(cell.width || 0) > 830 ? 3 : 2));
  const rows = organizer.dividerOnly ? 1 : Math.max(1, Number(organizer.shelves ?? 1) + 1);
  const rowHeight = Math.max(1, Number(organizer.yBottom || 0) - Number(organizer.yTop || 0)) / rows;
  const organizerXWidth = Number(organizer.xWidth || cell.width || 0);
  const splitRatio = Math.max(.18, Math.min(.82, Number(organizer.splitRatio || .5)));
  if (organizer.dividerOnly) {
    const cellWidth = Math.max(1, Number(cell.width || 1));
    const lineLeft = ((Number(organizer.xStart || 0) + organizerXWidth * splitRatio) / cellWidth) * 100;
    return (
      <button
        type="button"
        className={pieceClass(placard, selectedIds, organizer.id, "plan-divider")}
        style={{ left: `${lineLeft}%`, top: `${top}%`, height: `${height}%` }}
        onClick={event => selectPiece(organizer.id, event.shiftKey || event.ctrlKey || event.metaKey)}
        onContextMenu={event => { event.preventDefault(); selectPiece(organizer.id, true); }}
        onPointerDown={event => startDrag(event, { id: organizer.id, cellId: cell.id, collection: "organizers", axis: "split" })}
      >
        <span>lateral divisor</span>
      </button>
    );
  }
  const columnSlices = organizer.dividerOnly
    ? [{ left: 0, width: splitRatio }, { left: splitRatio, width: 1 - splitRatio }]
    : Array.from({ length: columns }).map((_, index) => ({ left: index / columns, width: 1 / columns }));
  const parentSpace = {
    key: `${organizer.id}-parent`,
    start: Number(organizer.yTop || 0),
    end: Number(organizer.yBottom || 0),
    xStart: Number(organizer.xStart || 0),
    xWidth: organizerXWidth,
    width: Math.round(organizerXWidth),
    height: Math.round(Number(organizer.yBottom || 0) - Number(organizer.yTop || 0))
  };
  return (
    <button
      type="button"
      className={pieceClass(placard, selectedIds, organizer.id, organizer.dividerOnly ? "plan-organizer divider-only" : "plan-organizer")}
      style={{ ...pieceWidthStyle(cell, organizer), top: `${top}%`, height: `${height}%`, "--cols": columns, "--rows": rows }}
      onClick={event => selectPiece(organizer.id, event.shiftKey || event.ctrlKey || event.metaKey)}
      onContextMenu={event => { event.preventDefault(); selectPiece(organizer.id, true); }}
      onPointerDown={event => startDrag(event, { id: organizer.id, cellId: cell.id, collection: "organizers" })}
    >
      <span>{organizer.dividerOnly ? "lateral divisor" : "ordenador"}</span>
      {Array.from({ length: columns - 1 }).map((_, index) => {
        const left = organizer.dividerOnly ? splitRatio * 100 : ((index + 1) / columns) * 100;
        return (
          <i
            key={`v-${index}`}
            className="org-vertical"
            style={{ left: `${left}%` }}
            onClick={event => {
              event.preventDefault();
              event.stopPropagation();
              selectPiece(organizer.id, event.shiftKey || event.ctrlKey || event.metaKey);
            }}
            onPointerDown={event => {
              event.preventDefault();
              event.stopPropagation();
              startDrag(event, { id: organizer.id, cellId: cell.id, collection: "organizers", axis: organizer.dividerOnly ? "split" : undefined });
            }}
          ></i>
        );
      })}
      {!organizer.dividerOnly ? Array.from({ length: rows - 1 }).map((_, index) => <i key={`h-${index}`} className="org-horizontal" style={{ top: `${((index + 1) / rows) * 100}%` }}></i>) : null}
      {!organizer.dividerOnly ? (
        <div className="organizer-hover-spaces">
          {Array.from({ length: rows }).flatMap((_, rowIndex) => (
            columnSlices.map((slice, columnIndex) => {
            const start = Number(organizer.yTop || 0) + rowHeight * rowIndex;
            const end = start + rowHeight;
            const key = `${organizer.id}-space-${rowIndex}-${columnIndex}`;
            const xStart = Number(organizer.xStart || 0) + organizerXWidth * slice.left;
            const xWidth = organizerXWidth * slice.width;
            return (
              <b
                key={key}
                className={selectedSpace?.cellId === cell.id && selectedSpace?.key === key ? "selected-space" : ""}
                style={{
                  left: `${slice.left * 100}%`,
                  top: `${(rowIndex / rows) * 100}%`,
                  width: `${slice.width * 100}%`,
                  height: `${100 / rows}%`
                }}
                onClick={event => {
                  event.preventDefault();
                  event.stopPropagation();
                  selectSpace(cell.id, {
                    key,
                    start,
                    end,
                    xStart,
                    xWidth,
                    width: Math.round(xWidth),
                    height: Math.round(rowHeight),
                    parentSpace
                  }, event.detail);
                }}
                onPointerDown={event => {
                  event.preventDefault();
                  event.stopPropagation();
                }}
              >
                <em>{Math.round(xWidth)} x {Math.round(rowHeight)} mm</em>
              </b>
            );
            })
          ))}
        </div>
      ) : null}
      <b className="org-edge org-top" onPointerDown={event => startDrag(event, { id: organizer.id, cellId: cell.id, collection: "organizers", edge: "top" })}></b>
      <b className="org-edge org-bottom" onPointerDown={event => startDrag(event, { id: organizer.id, cellId: cell.id, collection: "organizers", edge: "bottom" })}></b>
    </button>
  );
}

function PlanShoeShelf({ placard, selectedIds, shelf, cell, selectPiece, startDrag }) {
  const top = cellTopPercent(placard, shelf.y);
  return (
    <button
      type="button"
      className={pieceClass(placard, selectedIds, shelf.id, "plan-shoe-shelf")}
      style={{ ...pieceWidthStyle(cell, shelf), top: `${top}%`, "--angle": `${Number(shelf.angle || 15) * -1}deg` }}
      onClick={event => selectPiece(shelf.id, event.shiftKey || event.ctrlKey || event.metaKey)}
      onContextMenu={event => { event.preventDefault(); selectPiece(shelf.id, true); }}
      onPointerDown={event => startDrag(event, { id: shelf.id, cellId: cell.id, collection: "shoeShelves" })}
    >
      <span>botinero {shelf.angle || 15} deg</span>
      <i className="front-rail"></i>
      <b className="depth-mark"></b>
    </button>
  );
}

function PlanPulloutShelf({ placard, selectedIds, shelf, cell, selectPiece, startDrag }) {
  const top = cellTopPercent(placard, shelf.y);
  return (
    <button
      type="button"
      className={pieceClass(placard, selectedIds, shelf.id, "plan-pullout-shelf")}
      style={{ ...pieceWidthStyle(cell, shelf), top: `${top}%` }}
      onClick={event => selectPiece(shelf.id, event.shiftKey || event.ctrlKey || event.metaKey)}
      onContextMenu={event => { event.preventDefault(); selectPiece(shelf.id, true); }}
      onPointerDown={event => startDrag(event, { id: shelf.id, cellId: cell.id, collection: "pulloutShelves" })}
    >
      <span>extraible</span>
      <i className="front-rail"></i>
      <em className="back-rail"></em>
    </button>
  );
}

function PlanDrawer({ placard, selectedIds, drawer, cell, selectPiece, startDrag }) {
  const top = cellTopPercent(placard, drawer.y);
  const height = cellHeightPercent(placard, Number(drawer.height || 450));
  const shelfHeight = cellHeightPercent(placard, BOARD_THICKNESS);
  const roofTop = cellTopPercent(placard, Math.max(0, Number(drawer.y || 0) - BOARD_THICKNESS));
  const floorTop = cellTopPercent(placard, Number(drawer.y || 0) + Number(drawer.height || 0));
  const isFloating = hasDrawerBaseShelf(drawer, placard.height);
  const fronts = drawer.fronts?.length ? drawer.fronts : makeDrawerFronts(drawer.small, drawer.large);
  const totalFrontHeight = fronts.reduce((sum, item) => sum + Number(item.height || 0), 0) || 1;
  return (
    <>
      <span className="plan-drawer-shelf drawer-roof" style={{ ...pieceWidthStyle(cell, drawer), top: `${roofTop}%`, height: `${shelfHeight}%` }}></span>
      {isFloating ? <span className="plan-drawer-shelf drawer-floor" style={{ ...pieceWidthStyle(cell, drawer), top: `${floorTop}%`, height: `${shelfHeight}%` }}></span> : null}
      <button
        type="button"
        className={pieceClass(placard, selectedIds, drawer.id, "plan-drawer")}
        style={{ ...pieceWidthStyle(cell, drawer), top: `${top}%`, height: `${height}%` }}
        onClick={event => selectPiece(drawer.id, event.shiftKey || event.ctrlKey || event.metaKey)}
        onContextMenu={event => { event.preventDefault(); selectPiece(drawer.id, true); }}
        onPointerDown={event => startDrag(event, { id: drawer.id, cellId: cell.id, collection: "drawers" })}
      >
        <span>{Number(drawer.small || 0) + Number(drawer.large || 0)} cajones</span>
        <div className="drawer-drag-zone" aria-hidden="true"></div>
        <div className="drawer-front-stack">
          {fronts.map(front => (
            <span
              key={front.id}
              className={selectedIds.includes(front.id) ? "drawer-front selected-front" : "drawer-front"}
              style={{ height: `${(Number(front.height || 0) / totalFrontHeight) * 100}%` }}
              onClick={event => {
                event.preventDefault();
                event.stopPropagation();
                selectPiece(front.id, event.shiftKey || event.ctrlKey || event.metaKey);
              }}
              onDoubleClick={event => {
                event.preventDefault();
                event.stopPropagation();
                selectPiece(drawer.id, event.shiftKey || event.ctrlKey || event.metaKey);
              }}
              onPointerDown={event => {
                event.stopPropagation();
              }}
            >
              {front.type === "large" ? "grande" : "chico"}
            </span>
          ))}
        </div>
      </button>
    </>
  );
}

function PlacardRender3D({ placard, rotation, zoom, setZoom, onPointerDown, onPointerMove, onPointerUp, onPointerLeave, touchRender, onTouchRender }) {
  const width = Number(placard.width || 1);
  const height = Number(placard.height || 1);
  const depth = Number(placard.depth || 1);
  const scale = Math.min(250 / width, 280 / height);
  const modelWidth = Math.max(180, width * scale);
  const modelHeight = Math.max(190, height * scale);
  const modelDepth = Math.max(55, depth * scale * 0.45);
  const depthScale = modelDepth / Math.max(1, depth);
  const depthRules = placardDepthRules(placard);
  const internalZ = (depthRules.total - depthRules.internalBase) * depthScale;
  const thick = Math.max(3, BOARD_THICKNESS * scale);
  const totalCellWidth = placard.cells.reduce((sum, cell) => sum + Number(cell.width || 0), 0) || 1;

  const boardColor = id => materialColor(placard.pieceColors?.[id]);
  const pieces = [];
  const structurePieces = [];

  structurePieces.push({ id: "lateral-terminal-izq", label: "lateral", x: 0, y: 0, w: thick, h: modelHeight, color: boardColor("lateral-terminal-izq"), boardDepth: modelDepth });
  structurePieces.push({ id: "lateral-terminal-der", label: "lateral", x: modelWidth - thick, y: 0, w: thick, h: modelHeight, color: boardColor("lateral-terminal-der"), boardDepth: modelDepth });
  structurePieces.push({ id: "techo", label: "techo", x: 0, y: 0, w: modelWidth, h: thick, color: boardColor("techo"), boardDepth: modelDepth });
  structurePieces.push({ id: "piso", label: "piso", x: 0, y: modelHeight - thick, w: modelWidth, h: thick, color: boardColor("piso"), boardDepth: modelDepth });

  let cursor = 0;
  placard.cells.forEach((cell, index) => {
    const cellW = (Number(cell.width || 0) / totalCellWidth) * modelWidth;
    const cellX = cursor;
    if (index > 0) {
      structurePieces.push({ id: `lateral-interno-${index}`, label: "lateral interno", x: cellX - thick / 2, y: 0, w: thick, h: modelHeight, color: boardColor(`lateral-interno-${index}`), boardDepth: modelDepth });
    }
    cell.shelves.forEach(shelf => {
      pieces.push({
        id: shelf.id,
        label: shelf.role === "baulera" ? "baulera" : "estante",
        x: cellX,
        y: Number(shelf.y || 0) * scale,
        w: cellW,
        h: thick,
        color: boardColor(shelf.id),
        boardDepth: depthRules.internalShelf * depthScale,
        z: internalZ
      });
    });
    cell.organizers.forEach(organizer => {
      const xStart = organizer.xStart === undefined ? 0 : Number(organizer.xStart || 0);
      const xWidth = organizer.xWidth === undefined ? Number(cell.width || 0) : Number(organizer.xWidth || 0);
      const localX = cellX + (xStart / Number(cell.width || 1)) * cellW;
      const localW = (xWidth / Number(cell.width || 1)) * cellW;
      const yTopMm = Math.max(0, Math.min(height - BOARD_THICKNESS, Number(organizer.yTop || 0)));
      const yBottomMm = Math.max(yTopMm + BOARD_THICKNESS, Math.min(height, Number(organizer.yBottom || 0)));
      const yTop = yTopMm * scale;
      const yBottom = yBottomMm * scale;
      if (organizer.dividerOnly) {
        const split = Math.max(.18, Math.min(.82, Number(organizer.splitRatio || .5)));
        pieces.push({ id: organizer.id, label: "divisor", x: localX + localW * split - thick / 2, y: yTop, w: thick, h: yBottom - yTop, color: boardColor(organizer.id), boardDepth: depthRules.organizerSide * depthScale, z: internalZ });
      } else {
        const cols = Math.max(2, Number(organizer.columns || 2));
        for (let i = 1; i < cols; i++) {
          pieces.push({ id: `${organizer.id}-lat-${i}`, label: "ordenador", x: localX + (localW / cols) * i - thick / 2, y: yTop, w: thick, h: yBottom - yTop, color: boardColor(organizer.id), boardDepth: depthRules.organizerSide * depthScale, z: internalZ });
        }
        const rows = Math.max(1, Number(organizer.shelves ?? 1) + 1);
        for (let i = 1; i < rows; i++) {
          pieces.push({ id: `${organizer.id}-est-${i}`, label: "estante ordenador", x: localX, y: yTop + ((yBottom - yTop) / rows) * i, w: localW, h: thick, color: boardColor(organizer.id), boardDepth: depthRules.organizerShelf * depthScale, z: internalZ });
        }
      }
    });
    cell.drawers.forEach(drawer => {
      const xStart = drawer.xStart === undefined ? 0 : Number(drawer.xStart || 0);
      const xWidth = drawer.xWidth === undefined ? Number(cell.width || 0) : Number(drawer.xWidth || 0);
      const localX = cellX + (xStart / Number(cell.width || 1)) * cellW;
      const localW = (xWidth / Number(cell.width || 1)) * cellW;
      const y = Number(drawer.y || 0) * scale;
      const h = Number(drawer.height || 0) * scale;
      pieces.push({ id: `${drawer.id}-techo`, label: "techo cajonera", x: localX, y: Math.max(0, y - thick), w: localW, h: thick, color: boardColor(drawer.id), boardDepth: depthRules.internalShelf * depthScale, z: internalZ });
      if (hasDrawerBaseShelf(drawer, height)) {
        pieces.push({ id: `${drawer.id}-piso`, label: "piso cajonera", x: localX, y: y + h, w: localW, h: thick, color: boardColor(drawer.id), boardDepth: depthRules.internalShelf * depthScale, z: internalZ });
      }
      pieces.push({ id: drawer.id, label: "cajones", x: localX, y, w: localW, h, color: boardColor(drawer.id), drawer: true, fronts: drawer.fronts?.length ? drawer.fronts : makeDrawerFronts(drawer.small, drawer.large), boardDepth: depthRules.internalBase * depthScale * .72, z: internalZ });
    });
    cell.percheros.forEach(perchero => {
      const xStart = perchero.xStart === undefined ? 0 : Number(perchero.xStart || 0);
      const xWidth = perchero.xWidth === undefined ? Number(cell.width || 0) : Number(perchero.xWidth || 0);
      const localX = cellX + (xStart / Number(cell.width || 1)) * cellW;
      const localW = (xWidth / Number(cell.width || 1)) * cellW;
      pieces.push({
        id: perchero.id,
        label: "perchero",
        x: localX + Math.max(3, thick),
        y: Number(perchero.y || 0) * scale,
        w: Math.max(12, localW - Math.max(6, thick * 2)),
        h: Math.max(4, thick * .45),
        color: "#5d48b4",
        rod: true,
        z: internalZ + (depthRules.internalBase * depthScale * .5)
      });
    });
    cell.shoeShelves.forEach(shelf => {
      pieces.push(renderHorizontalAccessory(cell, cellX, cellW, shelf, "botinero", scale, boardColor(shelf.id), depthRules.internalShelf * depthScale, internalZ));
    });
    cell.pulloutShelves.forEach(shelf => {
      pieces.push(renderHorizontalAccessory(cell, cellX, cellW, shelf, "extraible", scale, boardColor(shelf.id), depthRules.internalShelf * depthScale, internalZ));
    });
    cursor += cellW;
  });
  const renderPieces = [...pieces, ...structurePieces];

  return (
    <aside
      className={`placard-render-card card${touchRender ? " touch-render-active" : " allow-touch-scroll"}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={onPointerLeave}
    >
      <div className="render-title">
        <strong>Render 3D</strong>
        <div className="render-actions">
          <span onPointerDown={event => event.stopPropagation()}>
            <ToggleControl checked={touchRender} onChange={onTouchRender}>Giro táctil</ToggleControl>
          </span>
          <button type="button" onPointerDown={event => event.stopPropagation()} onClick={() => setZoom(value => Math.max(.7, Number((value - .1).toFixed(2))))}>-</button>
          <span>{Math.round(zoom * 100)}%</span>
          <button type="button" onPointerDown={event => event.stopPropagation()} onClick={() => setZoom(value => Math.min(1.45, Number((value + .1).toFixed(2))))}>+</button>
        </div>
      </div>
      <div className="render-viewport">
        <div
          className="render-model"
          style={{
            width: `${modelWidth}px`,
            height: `${modelHeight}px`,
            "--depth": `${modelDepth}px`,
            transform: `scale(${zoom}) rotateX(${rotation.x}deg) rotateY(${rotation.y}deg)`
          }}
        >
          <div className="render-back" style={{ transform: `translateZ(${-modelDepth}px)` }}></div>
          {renderPieces.map(piece => (
            <span
              key={piece.id}
              className={piece.rod ? "render-rod" : piece.drawer ? "render-board render-drawer-block" : piece.shoe ? "render-board render-shoe-shelf" : piece.pullout ? "render-board render-pullout-shelf" : "render-board"}
              style={{
                left: `${piece.x}px`,
                top: `${piece.y}px`,
                width: `${Math.max(2, piece.w)}px`,
                height: `${Math.max(2, piece.h)}px`,
                "--board-color": piece.color,
                "--piece-depth": piece.rod ? `${modelDepth * .42}px` : `${piece.boardDepth || modelDepth}px`,
                "--piece-z": `${piece.z || 0}px`,
                "--shoe-rotation": `-${piece.angle || 15}deg`
              }}
              title={piece.label}
            >
              {piece.drawer ? <DrawerRenderFronts fronts={piece.fronts} /> : null}
              {piece.shoe ? <i className="render-front-rail"></i> : null}
              {piece.pullout ? <><i className="render-front-rail"></i><i className="render-back-rail"></i></> : null}
            </span>
          ))}
        </div>
      </div>
    </aside>
  );
}

function DrawerRenderFronts({ fronts = [] }) {
  const total = fronts.reduce((sum, front) => sum + Number(front.height || 0), 0) || 1;
  return (
    <i className="render-drawer-fronts">
      {fronts.map(front => (
        <b key={front.id} style={{ height: `${(Number(front.height || 0) / total) * 100}%` }}></b>
      ))}
    </i>
  );
}

function renderHorizontalAccessory(cell, cellX, cellW, piece, label, scale, color, depth = 80, z = 0) {
  const xStart = piece.xStart === undefined ? 0 : Number(piece.xStart || 0);
  const xWidth = piece.xWidth === undefined ? Number(cell.width || 0) : Number(piece.xWidth || 0);
  return {
    id: piece.id,
    label,
    x: cellX + (xStart / Number(cell.width || 1)) * cellW,
    y: Number(piece.y || 0) * scale,
    w: (xWidth / Number(cell.width || 1)) * cellW,
    h: Math.max(3, BOARD_THICKNESS * scale),
    color,
    boardDepth: depth,
    z,
    shoe: label === "botinero",
    pullout: label === "extraible",
    angle: Number(piece.angle || 15)
  };
}

function materialColor(name) {
  if (!name) return "#f7f6f1";
  const lower = String(name).toLowerCase();
  if (lower.includes("negro")) return "#242424";
  if (lower.includes("gris")) return "#8f9692";
  if (lower.includes("roble")) return "#b48a5f";
  if (lower.includes("blanco")) return "#f7f6f1";
  return "#a47b53";
}

function MeasuredChecklist({ title, labels, values, environments, onChange }) {
  return (
    <details className="card form-section-block brief-fold">
      <summary>{title}</summary>
      <div className="survey-folds">
        {Object.entries(labels).map(([key, label]) => {
          const entry = values[key];
          return (
            <details className="survey-fold" key={key}>
              <summary data-guide={key === "tomaCorriente" ? "survey-fields" : undefined}>
                {label}{entry?.active && <small>{entry.points?.length || 0} ubic.</small>}
              </summary>
              <div className="survey-fold-fields">
                <ToggleControl checked={Boolean(entry?.active)} onChange={active => onChange(key, { active })}>Presente en el ambiente</ToggleControl>
                <SurveyPointFields points={entry?.points || []} environments={environments}
                  onChange={points => onChange(key, { active: true, points })} />
                <label>Observaciones<textarea value={entry?.measurements || ""} onChange={event => onChange(key, { measurements: event.target.value })} /></label>
              </div>
            </details>
          );
        })}
      </div>
    </details>
  );
}

function getFurnitureSurveyZones(form, environmentId, wallId, wall) {
  return wallSurveyPoints(form, environmentId, wallId, wall).map(zone => ({ ...zone, label: surveyZoneLabel(zone) }));
}

function surveyZoneLabel(zone) {
  return (zone.group === "installations" ? INSTALLATION_LABELS : OBSTACLE_LABELS)[zone.key] || zone.key;
}

function FurnitureSurveyPreview({ form, furniture, bottomOffset = 0, onSaveNotches, onMovePiece, onMoveDivider, overlayTarget, mountingForm, placement }) {
  const [open, setOpen] = useState(false);
  const [activeEnvironment, setActiveEnvironment] = useState("");
  const [selectedWall, setWallId] = useState("principal");
  const [selectedOffset, setOffset] = useState(0);
  const wallId = placement?.wall || selectedWall;
  const offset = placement?.x ?? selectedOffset;
  const [installations, setInstallations] = useState(true);
  const [obstacles, setObstacles] = useState(true);
  const environments = form.environments || [];
  const environment = environments.find(item => item.id === activeEnvironment) || environments[0];
  const width = Number(furniture.width);
  const height = Number(furniture.height);
  if (!(width > 0 && height > 0) || !environment) return null;
  const layout = form.kitchenLayout || {};
  const wall = {
    width: Math.max(1, Number(wallId === "lateral" ? (placement ? environment.availableDepth : layout.plannerSideWidth) : environment.totalWidth) || width + offset),
    height: Math.max(1, Number(wallId === "lateral" && !placement ? layout.plannerSideHeight : environment.totalHeight) || height + bottomOffset)
  };
  const module = { x: offset, y: wall.height - height - bottomOffset, width, height };
  const pieces = cabinetSurveyPieces(module, BOARD_THICKNESS);
  const depth = Number(furniture.depth);
  const horizontal = furniture.cells ? [
    { ...pieces[2], depth, name: "Techo", role: "top" },
    { ...pieces[3], depth, name: "Piso", role: "floor" }
  ] : [];
  if (bottomOffset) pieces.push({
    x: offset + 15, y: wall.height - bottomOffset, width: Math.max(1, width - 30), height: bottomOffset, z: 15
  });
  let cellX = offset + BOARD_THICKNESS;
  const movable = [];
  const dividers = [];
  for (const [index, cell] of (furniture.cells || []).entries()) {
    for (const shelf of cell.shelves || []) {
      const piece = { x: cellX + Number(shelf.xStart || 0), y: module.y + Number(shelf.y || 0),
        width: Number(shelf.xWidth ?? cell.width), height: BOARD_THICKNESS };
      pieces.push(piece);
      horizontal.push({ ...piece, depth: placardDepthRules(furniture).internalShelf, name: `Estante de celda ${index + 1}`, shelfId: shelf.id, shelf, cell });
      if (shelf.role !== "baulera") movable.push({ ...piece, item: shelf, cell, collection: "shelves", name: `Estante de celda ${index + 1}`, anchor: 0 });
    }
    for (const [collection, label, anchor, fixedHeight] of [
      ["drawers", "Cajonera", 0, null], ["shoeShelves", "Botinero", 65, 130],
      ["pulloutShelves", "Extraíble", 65, 130], ["percheros", "Perchero", 45, 90]
    ]) {
      for (const item of cell[collection] || []) {
        const componentHeight = fixedHeight ?? Number(item.height);
        if (!(componentHeight > 0)) continue;
        const piece = { x: cellX + Number(item.xStart || 0), y: module.y + Number(item.y || 0) - anchor,
          width: Number(item.xWidth ?? cell.width), height: componentHeight };
        pieces.push(piece);
        movable.push({ ...piece, item, cell, collection, anchor, name: `${label} de celda ${index + 1}` });
      }
    }
    cellX += Number(cell.width || 0);
    if (index < furniture.cells.length - 1) {
      const divider = { x: cellX, y: module.y + BOARD_THICKNESS, width: BOARD_THICKNESS, height: Math.max(0, height - 2 * BOARD_THICKNESS), depth };
      pieces.push(divider);
      dividers.push({ divider, index });
    }
    cellX += BOARD_THICKNESS;
  }
  const zones = getFurnitureSurveyZones(form, environment.id, wallId, wall);
  const warnings = zones.filter(zone => pieces.some(piece => overlapsSurveyRect(piece, zone.rect)));
  const mountingConflicts = candidate => findMountingHoleConflicts(generatePiecePlans(candidate, calculateMaterialsFromForm(candidate)));
  const baseline = open && mountingForm ? mountingConflicts(mountingForm) : [];
  const conflictKey = issue => JSON.stringify([issue.planId, ...[issue.a, issue.b].sort()]);
  const knownConflicts = new Set(baseline.map(conflictKey));
  const dividerMoves = open && onMoveDivider ? dividers.flatMap(({ divider, index }) => {
    const left = mountingForm.placard.cells[index];
    const right = mountingForm.placard.cells[index + 1];
    if ([left, right].some(cell => cell.organizers?.length || cell.drawers?.length)) return [];
    const transpose = rect => ({ ...rect, x: rect.y, y: rect.x, width: rect.height, height: rect.width, downOnly: false });
    const target = suggestVerticalClearance(transpose(divider), zones.map(zone => transpose(zone.rect)),
      divider.x - Number(left.width) + 120, divider.x + Number(right.width) - 120 + divider.width, [], x => {
        const delta = x - divider.x;
        const cells = mountingForm.placard.cells.map((cell, i) => i === index ? scaleCellToWidth(cell, Number(cell.width) + delta)
          : i === index + 1 ? scaleCellToWidth(cell, Number(cell.width) - delta) : cell);
        return !mountingConflicts({ ...mountingForm, placard: { ...mountingForm.placard, cells } })
          .some(issue => !knownConflicts.has(conflictKey(issue)));
      });
    return target === null ? [] : [{ index, delta: target - divider.x }];
  }) : [];
  const adjustments = open && onMovePiece ? movable.flatMap(piece => {
    if (piece.cell.organizers.length) return [];
    const withoutPiece = { ...piece.cell, [piece.collection]: piece.cell[piece.collection].filter(item => item.id !== piece.item.id) };
    const blocked = getCellOccupiedRanges(withoutPiece).map(range => ({
      x: piece.x, y: module.y + range.start, width: piece.width, height: range.end - range.start, margin: 0, depth: Infinity
    }));
    const target = suggestVerticalClearance(piece, zones.map(zone => zone.rect), module.y + BOARD_THICKNESS,
      module.y + height - BOARD_THICKNESS, blocked, y => {
        const nextY = y - module.y + piece.anchor;
        const next = { ...mountingForm, placard: { ...mountingForm.placard,
          cells: mountingForm.placard.cells.map(cell => cell.id === piece.cell.id ? {
            ...cell, [piece.collection]: cell[piece.collection].map(item => item.id === piece.item.id ? { ...item, y: nextY } : item)
          } : cell)
        } };
        return !mountingConflicts(next).some(issue => !knownConflicts.has(conflictKey(issue)));
      });
    return target === null ? [] : [{ ...piece, nextY: target - module.y + piece.anchor }];
  }) : [];
  const notches = zones.filter(zone => zone.group === "obstacles" && zone.label === OBSTACLE_LABELS.columna)
    .flatMap(zone => horizontal.flatMap(piece => {
      const notch = cornerNotch(piece, zone.rect);
      return notch ? [{ ...notch, name: piece.name, id: zone.id, role: piece.role, shelfId: piece.shelfId }] : [];
    }));
  const surveyMarks = zones.filter(zone => zone.group === "installations" ? installations : obstacles).map(({ id, rect, label, group }) =>
    <rect key={id} x={rect.x} y={rect.y} width={rect.width} height={rect.height} fill={group === "installations" ? "#39a9dc" : "#db8a3b"}><title>{label}</title></rect>
  );
  return <details className="card furniture-survey-preview" onToggle={event => setOpen(event.currentTarget.open)}>
    {overlayTarget && open && createPortal(
      <svg aria-label="Instalaciones y obstaculos sobre el placard" role="img" className="placard-survey-overlay"
        viewBox={`${module.x} ${module.y} ${width} ${height}`} preserveAspectRatio="none">{surveyMarks}</svg>, overlayTarget
    )}
    <summary>Relevamiento de pared</summary>
    <div className="form-grid compact-form-grid">
      <label>Ambiente<select value={environment.id} onChange={event => setActiveEnvironment(event.target.value)}>
        {environments.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      <label>Pared<select value={wallId} disabled={Boolean(placement)} onChange={event => setWallId(event.target.value)}>
        <option value="principal">Principal</option><option value="lateral">Lateral</option>
      </select></label>
      <label>Posición desde la izquierda (mm)<input type="number" min="0" value={offset} readOnly={Boolean(placement)} onChange={event => setOffset(Math.max(0, Number(event.target.value) || 0))} /></label>
    </div>
    <div className="layout-mode-grid kitchen-planner-options">
      <button type="button" aria-pressed={installations} className={installations ? "selected" : "secondary"} onClick={() => setInstallations(value => !value)}>Instalaciones</button>
      <button type="button" aria-pressed={obstacles} className={obstacles ? "selected" : "secondary"} onClick={() => setObstacles(value => !value)}>Obstáculos</button>
    </div>
    {!onMoveDivider && <svg role="img" aria-label="Vista frontal de pared y mueble" viewBox={`0 0 ${wall.width} ${wall.height}`}>
      <rect width={wall.width} height={wall.height} fill="none" stroke="currentColor" strokeWidth="8" />
      <rect {...module} fill="#708884" fillOpacity=".18" />
      {pieces.map((piece, index) => <rect key={index} {...piece} fill="currentColor" />)}
      {surveyMarks}
    </svg>}
    {dividerMoves.map(({ index, delta }) => <div className="editor-notice" key={index}>
      <span>Lateral interno {index + 1}: {Math.abs(delta).toFixed(1)} mm hacia la {delta < 0 ? "izquierda" : "derecha"}</span>
      <button type="button" className="secondary" onClick={() => onMoveDivider(index, delta)}>Mover lateral</button>
    </div>)}
    {warnings.length ? <ul className="editor-notice">{warnings.map(zone => <li key={zone.id}>Posible interferencia: {zone.label}</li>)}</ul> : null}
    {placement && (offset + width > wall.width || module.y < 0) ? <p className="editor-notice">El placard excede las medidas cargadas de esta pared.</p> : null}
    {baseline.length ? <ul className="editor-notice">{baseline.map((issue, index) =>
      <li key={index}>{issue.title}: se superponen las perforaciones de {issue.labels.join(" y ")}.</li>
    )}</ul> : null}
    {adjustments.map(piece => <div className="editor-notice" key={piece.item.id}>
      <p>{piece.name}: {piece.item.y} → {piece.nextY} mm desde arriba.</p>
      <button type="button" className="secondary" onClick={() => onMovePiece(piece.cell.id, piece.collection, piece.item.id, piece.nextY)}>Aplicar movimiento</button>
    </div>)}
    {notches.length ? <div className="editor-notice">
      <strong>Mochetas sugeridas (sin aplicar al despiece)</strong>
      <ul>{notches.map((notch, index) => <li key={`${notch.id}-${index}`}>{notch.name}: esquina trasera {notch.side}, {notch.width} × {notch.depth} mm.</li>)}</ul>
      {onSaveNotches ? <button type="button" className="secondary" onClick={() => onSaveNotches(notches)}>Marcar cortes manuales en planos</button> : null}
    </div> : null}
    {onSaveNotches && form.manualNotches?.length ? <button type="button" className="secondary" onClick={() => onSaveNotches([])}>Quitar marcas de mocheta de los planos</button> : null}
  </details>;
}

function sameResizeHardware(before, after) {
  const signature = module => calculateMaterialsFromForm({
    selectedFurnitureType: "cocina",
    kitchenLayout: { modules: [module] }
  }).hardware.map(({ item, length, width, quantity }) => JSON.stringify([item, length, width, quantity])).sort().join("|");
  return signature(before) === signature(after);
}

function IslandPlacement({ layout, modules, openRequest, onChange }) {
  const drag = useRef(null);
  const svg = useRef(null);
  const panel = useRef(null);
  const [draft, setDraft] = useState(null);
  const [selectedId, setSelectedId] = useState("");
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    if (!openRequest || !panel.current) return;
    panel.current.open = true;
    const frame = requestAnimationFrame(() => {
      const summary = panel.current?.querySelector("summary");
      summary?.scrollIntoView({ block: "start", inline: "nearest" });
      summary?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [openRequest]);
  const position = kitchenIslandPlacement(layout, modules);
  const { width, depth, right, reference, baseDepth, reachesSide } = position;
  const { x, z, width: span, depth: thickness } = islandFloorBounds(layout, modules, position);
  const gap = z - reference, sideGap = right ? width - span - x : x;
  const minDepth = baseDepth + thickness, minGap = baseDepth - reference;
  const maxGap = Math.max(minGap, depth - thickness - reference);
  const fits = span <= width && minDepth <= depth;
  const visibleModules = kitchenRenderScope(layout, modules).modules;
  const selected = visibleModules.find(module => module.id === selectedId);
  const hasIsland = modules.some(module => module.wallId === "island");
  const selectedRect = selected && kitchenFloorRect(layout, selected, position);
  function translateIsland(nextX, nextZ, patch) {
    const edits = Object.fromEntries(modules.filter(module => module.wallId === "island").map(module => {
      const rect = kitchenFloorRect(layout, module, position);
      return [module.id, { floorPosition: { x: rect.x + nextX - x, z: rect.z + nextZ - z } }];
    }));
    onChange(patch, edits);
  }
  function moveBy(dx, dz) {
    const nextX = Math.max(0, Math.min(width - span, x + dx));
    const nextZ = Math.max(0, Math.min(depth - thickness, z + dz));
    translateIsland(nextX, nextZ, { islandSideGap: right ? width - span - nextX : nextX, islandFrontGap: Math.max(0, nextZ - reference) });
  }
  function dragPatch(event) {
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.current.getScreenCTM().inverse());
    const { rect, point: start } = drag.current;
    return moveKitchenFloorRect(rect, rect.x + point.x - start.x, rect.z + point.y - start.y, position);
  }
  function applyPosition(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const read = key => values.get(key) === "" ? NaN : Number(values.get(key));
    const room = read("islandRoomDepth"), front = read("islandFrontGap"), side = read("islandSideGap");
    if (![room, front, side].every(Number.isFinite) || room <= 0 || front < 0 || side < 0) {
      setFeedback("Ingresá una profundidad mayor que cero y separaciones válidas en milímetros.");
      return;
    }
    const patch = { islandRoomDepth: room, islandFrontGap: front, islandSideGap: side };
    if (front + .5 < minGap) {
      setFeedback(`Desde esa referencia, la separación mínima es de ${Math.ceil(minGap)} mm para no invadir los bajos.`);
      return;
    }
    if (span > width || reference + front + thickness > room + .5) {
      const required = Math.ceil(Math.max(minDepth, reference + front + thickness));
      setFeedback(span > width ? "El conjunto supera el ancho de la pared principal."
        : `Con esa profundidad, la separación frontal posible es de ${Math.ceil(minGap)} a ${Math.floor(room - thickness - reference)} mm. Para la separación solicitada hacen falta al menos ${required} mm de profundidad.`);
      return;
    }
    if (side > width - span + .5) {
      setFeedback(`La separación lateral máxima es de ${Math.floor(Math.max(0, width - span))} mm.`);
      return;
    }
    translateIsland(right ? width - span - side : side, reference + front, patch);
    setFeedback("Ubicación aplicada.");
  }
  function numberField(label, field, value) {
    return <label>{label}<input key={value} name={field} type="number" min="0" defaultValue={Math.round(value)} /></label>;
  }
  return <details ref={panel} className="kitchen-editor-fold island-position-panel" open>
    <summary>Planta del ambiente · Mover muebles</summary>
    {hasIsland && <><form className="form-grid compact-form-grid" noValidate onSubmit={applyPosition}>
      <label>Referencia frontal<select value={layout.islandFrom} onChange={event => {
        const islandFrom = event.target.value;
        onChange({ islandFrom, islandFrontGap: Math.max(0, z - (islandFrom === "wall" ? 0 : baseDepth)) });
      }}><option value="bases">Frente de los bajos</option><option value="wall">Pared principal</option></select></label>
      {numberField("Separación frontal (mm)", "islandFrontGap", gap)}
      <label>Referencia lateral<select value={layout.islandSide} onChange={event => {
        const islandSide = event.target.value;
        onChange({ islandSide, islandSideGap: islandSide === "right" ? width - span - x : x });
      }}><option value="left">Izquierda</option><option value="right">Derecha</option></select></label>
      {numberField("Separación lateral (mm)", "islandSideGap", sideGap)}
      {numberField("Profundidad total del ambiente (mm)", "islandRoomDepth", depth)}
      <button type="submit" className="form-wide">Aplicar ubicación</button>
      {feedback && <small className="form-wide" role="status">{feedback}</small>}
    </form>
    <div className="island-clearances">
      <span>Paso frente a los bajos: <strong>{Math.round(z - baseDepth)} mm</strong></span>
      <span>Espacio lateral: <strong>{Math.round(x)} mm</strong> izq. / <strong>{Math.round(width - span - x)} mm</strong> der.</span>
      <span>Separación frontal admisible: <strong>{Math.round(minGap)}–{Math.round(maxGap)} mm</strong></span>
    </div>
    {!fits && <p role="status">{depth < minDepth
      ? `Hacen falta al menos ${Math.ceil(minDepth)} mm de profundidad para ubicar el conjunto sin superponerlo con los bajos.`
      : "La isla no entra en el ancho disponible."}</p>}
    {reachesSide && <p role="status">El conjunto toca muebles de la pared lateral.</p>}
    <div className="island-nudge" role="group" aria-label="Mover isla de a 50 milímetros">
      {[[0, -50, "↑", "Hacia los bajos"], [-50, 0, "←", "A la izquierda"], [50, 0, "→", "A la derecha"], [0, 50, "↓", "Lejos de los bajos"]]
        .map(([dx, dz, symbol, label]) => <button key={label} type="button" className="secondary"
          title={label + " 50 mm"} aria-label={label + " 50 mm"} onClick={() => moveBy(dx, dz)}>{symbol}</button>)}
    </div>
    </>}
    <svg ref={svg} viewBox={`0 0 ${width} ${depth}`} aria-label="Planta del piso completo"
      style={{ display: "block", width: "100%", aspectRatio: `${width} / ${depth}`, border: "1px solid currentColor" }}>
      <rect width={width} height={depth} fill="#dae2df" />
      <path d={`M0 0 H${width}`} stroke="#364541" strokeWidth="5" vectorEffect="non-scaling-stroke" />
      {visibleModules.map(module => {
        const rect = { ...kitchenFloorRect(layout, module, position), ...(draft?.id === module.id ? draft.floorPosition : {}) };
        const active = selectedId === module.id;
        return <g key={module.id}>
          <rect role="button" tabIndex={0} aria-label={module.name} aria-pressed={active} x={rect.x} y={rect.z}
            width={rect.width} height={rect.depth} fill={active ? "#1a6558" : module.wallId === "island" ? "#4c8276" : "#546a63"}
            stroke={active ? "#f1cb72" : "#293e37"} strokeWidth={active ? 2.5 : 1} vectorEffect="non-scaling-stroke"
            style={{ cursor: "grab", touchAction: "none" }}
            onPointerDown={event => {
              if (event.button !== 0 || drag.current) return;
              setSelectedId(module.id);
              event.currentTarget.setPointerCapture(event.pointerId);
              const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.current.getScreenCTM().inverse());
              drag.current = { id: module.id, rect, point, pointerId: event.pointerId };
            }}
            onPointerMove={event => {
              if (drag.current?.pointerId === event.pointerId) setDraft({ id: module.id, floorPosition: dragPatch(event) });
            }}
            onPointerUp={event => {
              if (drag.current?.pointerId !== event.pointerId) return;
              const floorPosition = dragPatch(event);
              drag.current = null;
              setDraft(null);
              if (floorPosition.x !== rect.x || floorPosition.z !== rect.z || draft) onChange({}, { [module.id]: { floorPosition } });
            }}
            onPointerCancel={() => { drag.current = null; setDraft(null); }}
            onKeyDown={event => {
              if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedId(module.id); }
            }} />
          <text x={rect.x + rect.width / 2} y={rect.z + rect.depth / 2} textAnchor="middle" dominantBaseline="middle"
            fill="white" fontSize={Math.min(rect.width / 14, rect.depth / 4, width / 48)} pointerEvents="none">{module.name}</text>
        </g>;
      })}
    </svg>
    {selected && <div className="form-grid compact-form-grid">
      <strong className="form-wide">{selected.name}</strong>
      <KitchenPositionInput label="Mueble desde la izquierda" value={(draft?.floorPosition || selectedRect).x}
        onChange={value => onChange({}, { [selected.id]: { floorPosition: moveKitchenFloorRect(selectedRect, value, selectedRect.z, position) } })} />
      <KitchenPositionInput label="Mueble desde la pared principal" value={(draft?.floorPosition || selectedRect).z}
        onChange={value => onChange({}, { [selected.id]: { floorPosition: moveKitchenFloorRect(selectedRect, selectedRect.x, value, position) } })} />
      <KitchenPositionInput label="Altura del mueble desde el piso"
        value={Math.max(0, getKitchenWallSpec(layout, selected.wallId).height - selected.y - selected.height)}
        onChange={value => {
          const height = getKitchenWallSpec(layout, selected.wallId).height;
          onChange({}, { [selected.id]: { y: Math.max(0, height - selected.height - Math.max(kitchenSupportHeight(selected.type), value)) } });
        }} />
    </div>}
  </details>;
}

function RoomModelPreview({ layout, modules = [], placard, placements = [], onPlacementsChange, surveyForm, onApplyFinish, integrated = false, onSelectFurniture }) {
  const [showDimensions, setShowDimensions] = useState(false);
  const [showAppliances, setShowAppliances] = useState(true);
  const [scope, setScope] = useState("all");
  const visibility = layout ? kitchenRenderScope(layout, modules, scope) : null;
  const showsWall = wallId => visibility?.visible.includes(wallId || "principal");
  const [open, setOpen] = useState(integrated);
  const [lighting, setLighting] = useState("warm");
  const [showSurvey, setShowSurvey] = useState(true);
  const [images, setImages] = useState({});
  const [previewFinish, setPreviewFinish] = useState("");
  const [rotateGrain, setRotateGrain] = useState(false);
  const [finishModule, setFinishModule] = useState("");
  const [finishPart, setFinishPart] = useState("frontColor");
  const [finishMode, setFinishMode] = useState(false);
  const [sampleSize, setSampleSize] = useState(null);
  const [sampleError, setSampleError] = useState("");
  const renderCatalog = open ? mergeMelamineLibrary(readMelamineLibrary(), loadStoredCatalog().map(buildMelamineColor)) : [];
  const finishOptions = renderCatalog.filter(color => !color.archived);
  const materialsByName = new Map(renderCatalog.map(color => [color.labelKey, color]));
  const fallbackFinishes = [
    { key: "plain-white", label: "Blanco", raw: DEFAULT_COLOR },
    { key: "plain-gray", label: "Gris", raw: "Gris - Aglomerado 18mm" },
    { key: "plain-black", label: "Negro", raw: "Negro - Aglomerado 18mm" }
  ];
  const chosenFinish = [...finishOptions, ...fallbackFinishes].find(item => item.key === previewFinish);
  const [photoId, setPhotoId] = useState("");
  const [photo, setPhoto] = useState(null);
  const photos = (surveyForm?.environments || []).flatMap(environment =>
    (environment.photos || []).filter(item => item?.id && item.wallId).map(item => ({ ...item, environment: environment.name }))
  );
  const selectedPhoto = photos.find(item => item.id === photoId);
  useEffect(() => {
    if (!open || !photoId) return undefined;
    let active = true;
    let url;
    loadSurveyPhoto(photoId).then(blob => {
      if (!active) return;
      if (blob) url = URL.createObjectURL(blob);
      setPhoto({ id: photoId, url });
    }).catch(() => { if (active) setPhoto({ id: photoId }); });
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [open, photoId]);
  useEffect(() => {
    if (open) loadMelamineImages().then(setImages).catch(() => {});
  }, [open]);
  const saved = placard && open ? loadLibraryFurniture().filter(item => item.form?.selectedFurnitureType === "placard") : [];
  const available = [
    ...placements.map(item => ({ id: item.id, name: item.snapshot?.name || "Placard no disponible", form: item.snapshot })),
    ...saved.filter(item => !placements.some(entry => entry.id === item.id))
  ];
  const boxes = [];
  const lights = [];
  const ledColor = lighting === "cold" ? "#d6e9ff" : "#ffd4a4";
  function drawLed(put, x, y, z, w, h, d, down = false) {
    const previous = boxes.length;
    put(x, y, z, w, h, d, ledColor);
    if (boxes.length === previous) return;
    const strip = boxes.at(-1);
    strip.led = true;
    const steps = down ? Math.max(1, Math.ceil(w / 400)) : 2;
    for (let i = 0; i < steps; i++) {
      const fraction = (i + .5) / steps;
      const alongX = strip.w >= strip.d;
      lights.push({
        position: [strip.x + (down && alongX ? strip.w * fraction : strip.w / 2),
          strip.y + (down ? -14 : strip.h * fraction),
          strip.z + (down && !alongX ? strip.d * fraction : strip.d / 2)],
        down, intensity: down ? 420000 : 30000
      });
    }
  }
  const board = (x, y, z, w, h, d, color, material) => {
    const materialColorEntry = buildMelamineColor({ descripcion: material });
    const entry = materialsByName.get(materialColorEntry?.labelKey || normalizeLooseText(material));
    const sample = melamineSample(entry || materialColorEntry, images) || images[normalizeLooseText(material)];
    if (w > 0 && h > 0 && d > 0) boxes.push({ x, y, z, w, h, d, color, texture: sample?.imageUrl,
      finish: sample?.finish, physicalTexture: true, sampleWidth: sample?.sampleWidth, sampleHeight: sample?.sampleHeight });
  };
  const width = Number(layout?.plannerWidth || placard?.width || 3000);
  const sideWidth = Number(layout?.plannerSideWidth || 2400);
  const height = Number(layout?.plannerHeight || placard?.height || 2400);
  const islandPosition = layout && kitchenIslandPlacement(layout, modules);
  if (open && layout) {
    board(0, -25, 0, visibility.floor.width, 25, visibility.floor.depth, "#aebbb4");
    if (visibility.walls.includes("principal")) board(0, 0, -28, width, height, 28, "#cdd6d0");
    if (visibility.walls.includes("lateral")) board(layout.sideWallPosition === "izquierda" ? -28 : width, 0, 0, 28, Number(layout.plannerSideHeight || height), sideWidth, "#d4ddd7");
    boxes.forEach(box => { box.architecture = true; });
    const environmentId = layout.surveyEnvironmentId || surveyForm?.environments?.[0]?.id;
    if (surveyForm && environmentId) for (const wallId of visibility.walls) {
      const wall = getKitchenWallSpec(layout, wallId);
      const records = [
        ...getFurnitureSurveyZones(surveyForm, environmentId, wallId, wall),
        ...(surveyForm.photoProposalZones?.[environmentId]?.[wallId] || []).map(rect => ({ rect, group: "obstacles" }))
      ];
      for (const { rect, label } of records) {
        const y = wall.height - rect.y - rect.height;
        const depth = Math.max(8, Math.min(500, Number(rect.depth) || 8));
        const count = boxes.length;
        if (/foco|luminaria/i.test(label || "")) {
          const x = rect.x + rect.width / 2;
          const level = y + rect.height / 2;
          const reach = Math.max(40, depth + 25);
          lights.push(wallId === "principal" ? [x, level, reach] : layout.sideWallPosition === "izquierda"
            ? [reach, level, sideWidth - x] : [width - reach, level, x]);
        }
        if (!showSurvey) continue;
        for (const [dx, dy, w, h, d, color, z] of surveyFixtureParts(label || rect.kind || rect.label || "", rect.width, rect.height, depth)) {
          const x = rect.x + dx;
          if (wallId === "principal") board(x, y + dy, 1 + z, w, h, d, color);
          else if (layout.sideWallPosition === "izquierda") board(1 + z, y + dy, sideWidth - x - w, d, h, w, color);
          else board(width - d - 1 - z, y + dy, x, d, h, w, color);
        }
        for (let i = count; i < boxes.length; i++) boxes[i].architecture = true;
      }
    }
    for (const module of visibility.modules) {
      const t = BOARD_THICKNESS;
      const wall = getKitchenWallSpec(layout, module.wallId);
      const y = Math.max(kitchenSupportHeight(module.type), wall.height - module.y - module.height);
      const lateral = module.wallId === "lateral";
      const left = layout.sideWallPosition === "izquierda";
      const floor = kitchenFloorRect(layout, module, islandPosition);
      const leftExposed = cabinetSideExposed(module, modules, "left", layout);
      const rightExposed = cabinetSideExposed(module, modules, "right", layout);
      const put = (x, bottom, z, w, h, d, color, material, movement, surface = "interiorColor") => {
        const previous = boxes.length;
        if (lateral) board(floor.x + (left ? z : module.depth - z - d), y + bottom,
          floor.z + (left ? module.width - x - w : x), d, h, w, color, material);
        else board(floor.x + x, y + bottom, floor.z + z, w, h, d, color, material);
        if (movement && boxes.length > previous) boxes.at(-1).motion = {
          ...movement, hardware: movement.foldLeaf === "upper" || movement.internalDrawer ? null : module.handles, profile: module.handleProfile, handleFinish: module.handleFinish, angle: lateral ? (left ? Math.PI / 2 : -Math.PI / 2) : 0, span: w
        };
        if (boxes.length > previous) {
          const box = boxes.at(-1);
          box.moduleId = module.id;
          const part = movement ? "frontColor" : surface;
          const sample = melamineSample(chosenFinish, images) || images[previewFinish];
          if (finishMode && (module.id === finishModule || finishModule === "__all__")
            && (finishPart === "all" || part === finishPart || (finishPart === "body" && part !== "frontColor") || (finishPart === "exteriorColor" && part === "frontColor")) && (chosenFinish || sample?.imageUrl)) {
            if (chosenFinish) box.color = materialColor(chosenFinish.raw);
            box.texture = sample?.imageUrl;
            box.finish = sample?.finish;
            box.sampleWidth = sample?.sampleWidth;
            box.sampleHeight = sample?.sampleHeight;
            box.rotateGrain = rotateGrain;
          }
        }
      };
      const inside = materialColor(module.interiorColor);
      if (module.type === "campana") {
        if (showAppliances) {
          const band = Math.min(48, module.height);
          put(0, 0, 0, module.width, band, module.depth, "#aab4b6");
          put(module.width * .16, band, 0, module.width * .68, module.height - band, module.depth * .68, "#818d91");
          put(module.width * .09, -.8, module.depth * .13, module.width * .82, .8, module.depth * .65, "#454f54");
          for (let i = 0; i < 3; i++) put(module.width * (.77 + i * .055), band * .45, module.depth, 8, 7, 3, "#32393a");
        }
        continue;
      }
      if (showAppliances && module.modelId === "hood-upper") {
        const duct = Math.min(150, module.width / 3, module.depth / 2);
        put((module.width - duct) / 2, t, Math.min(35, module.depth / 4), duct, module.height - 2 * t, duct, "#a1a7a8");
      }
      const leftMaterial = leftExposed ? module.exteriorColor : module.interiorColor;
      const rightMaterial = rightExposed ? module.exteriorColor : module.interiorColor;
      if (module.type === "desayunador") {
        const frame = breakfastGeometry(module, t);
        const glide = BREAKFAST_GLIDE_HEIGHT;
        for (const [x, material] of [[0, leftMaterial], [module.width - t, rightMaterial]]) {
          put(x, glide, 0, t, frame.height, module.depth, materialColor(material), material, null, "exteriorColor");
          for (const z of [Math.min(35, module.depth / 4), Math.max(0, module.depth - 55)]) {
            put(x, 0, z, t, glide, Math.min(20, module.depth - z), "#454c49");
          }
        }
        put(t, glide, frame.backZ, frame.span, frame.height, t, materialColor(module.exteriorColor), module.exteriorColor, null, "exteriorColor");
        for (const rail of frame.rails) put(t, module.height - t, rail.z, frame.span, t, rail.depth, inside, module.interiorColor);
        continue;
      }
      put(0, 0, 0, t, module.height, module.depth, materialColor(leftMaterial), leftMaterial, null, leftExposed ? "exteriorColor" : "interiorColor");
      put(module.width - t, 0, 0, t, module.height, module.depth, materialColor(rightMaterial), rightMaterial, null, rightExposed ? "exteriorColor" : "interiorColor");
      if (module.type === "cubreHeladera") {
        const span = module.width - 2 * t;
        put(t, module.height - t, 0, span, t, module.depth, inside, module.interiorColor);
        for (const bottom of fridgeRailLevels(module.height)) put(t, bottom, 0, span, 80, t, inside, module.interiorColor);
        for (const x of [0, module.width - t]) for (const z of [35, module.depth - 55]) put(x, -20, z, t, 20, 20, "#36403d");
        if (showAppliances) {
          const h = module.height - t - 30, front = module.depth - 10;
          put(t + 10, -20, 28, span - 20, h + 20, front - 28, "#9ba8ad");
          for (const [bottom, doorHeight] of [[-13, h * .32], [h * .32 - 7, h * .68 - 6]]) {
            put(t + 12, bottom, front, span - 24, doorHeight, 18, "#cad0d1");
            put(t + 32, bottom + doorHeight * .45, front + 18, 10, Math.min(165, doorHeight / 3), 13, "#4d575c");
          }
        }
        continue;
      }
      if (module.type === "alacena") for (const x of [0, module.width - t]) {
        put(x, -.8, 0, t, .8, module.depth, materialColor(module.exteriorColor), module.exteriorColor, null, "exteriorColor");
      }
      const coloredFloor = ["alacena", "portaMicroondas"].includes(module.type) || isLiftUpper(module.type);
      const floorMaterial = coloredFloor ? module.exteriorColor : module.interiorColor;
      put(t, 0, 0, module.width - 2 * t, t, module.type === "portaMicroondas" ? MICROWAVE_FLOOR_DEPTH : module.depth,
        materialColor(floorMaterial), floorMaterial, null, coloredFloor ? "exteriorColor" : "interiorColor");
      const regularBase = module.type === "bajoMesada" && module.wallId !== "island" && !blindCornerFront(module);
      if ((regularBase || module.type === "isla") && (module.modelId === "base-hob" || module.topConstruction !== "full")) {
        put(t, module.height - 80, 0, module.width - 2 * t, 80, t, inside, module.interiorColor);
        put(t, module.height - t, module.depth - 80, module.width - 2 * t, t, 80, inside, module.interiorColor);
      } else put(t, module.height - t, 0, module.width - 2 * t, t, module.depth, inside, module.interiorColor);
      if (module.modelId === "base-hob") {
        put(t, module.height - HOB_SHELF_DROP - t, 0, module.width - 2 * t, t, module.depth, inside, module.interiorColor);
        if (module.hobCover && module.contentMode !== "doors") put(t, module.height - HOB_SHELF_DROP, module.depth, module.width - 2 * t, HOB_SHELF_DROP, t, materialColor(module.frontColor), module.frontColor);
      }
      if (showAppliances && module.type === "portaMicroondas") {
        const span = module.width - 2 * t - 20;
        const h = Math.min(285, module.height - 2 * t - 8);
        put(t + 10, t + 2, 25, span, h, module.depth - 25, "#8e989c");
        put(t + 16, t + 11, module.depth, span * .74, h - 18, 5, "#252b2d");
        put(t + 23 + span * .76, t + h * .7, module.depth, span * .17, 16, 5, "#557560");
      }
      const upperCase = coloredFloor && !blindCornerFront(module);
      const oven = module.type === "portaHorno";
      if (regularBase || upperCase || oven) {
        const inset = module.backMount === "inset";
        const margin = inset ? t - 7 : regularBase ? 3 : 1;
        put(margin, margin, inset ? (upperCase ? 12 : 15) : -3, module.width - 2 * margin, module.height - 2 * margin, 3, inside, module.interiorColor);
      }
      const divider = upperCase && module.type === "alacena" && module.width >= 900;
      if (module.type === "alacena" && module.ledUnder && module.depth >= 126) {
        drawLed(put, 0, -2, 114, module.width, 2, 12, true);
      }
      const innerLed = ledPosition(module.ledInterior, module.depth);
      if (innerLed !== null && module.height > 2 * t) {
        if (module.ledSides !== "right") drawLed(put, t, t, innerLed - 6, 2, module.height - 2 * t, 12);
        if (module.ledSides !== "left") drawLed(put, module.width - t - 2, t, innerLed - 6, 2, module.height - 2 * t, 12);
      }
      if (module.type === "isla") {
        const access = islandAccess(module);
        const bays = islandBays(module, t);
        const split = access === "both" && bays.length === 2 && module.islandSplit;
        const dividerX = bays.length === 2 ? bays[1].x - t : null;
        if (dividerX !== null) put(dividerX, t, access === "front" ? t : 0, t, module.height - 2 * t,
          access === "both" ? module.depth : module.depth - t, inside, module.interiorColor);
        if (access !== "both") put(t, t, access === "rear" ? module.depth - t : 0, module.width - 2 * t,
          module.height - 2 * t, t, materialColor(module.exteriorColor), module.exteriorColor, null, "exteriorColor");
        for (const bay of bays) {
          const sides = split ? [bay.index ? "rear" : "front"] : access === "both" ? ["front", "rear"] : [access];
          if (split) put(bay.x, t, bay.index ? module.depth - t : 0, bay.width, module.height - 2 * t, t,
            materialColor(module.exteriorColor), module.exteriorColor);
          for (const side of sides) {
            const rear = side === "rear";
            const face = rear ? module.rear || module : module;
            const z = rear ? -t : module.depth;
            const direction = rear ? -1 : 1;
            const faceDepth = sides.length === 2 ? Math.floor(module.depth / 2) : module.depth - t;
            const finish = materialColor(face.frontColor);
            if (face.contentMode === "drawers") {
              const heights = [...Array(Math.max(0, Math.min(20, Math.floor(face.drawerSmall || 0)))).fill(140),
                ...Array(Math.max(0, Math.min(20, Math.floor(face.drawerLarge || 0)))).fill(285)];
              let top = module.height;
              heights.forEach((height, i) => {
                top -= height;
                if (top >= 0) put(bay.start + 2, top + 2, z, bay.span - 4, height - 4, t, finish, face.frontColor,
                  { kind: "drawer", direction, travel: faceDepth * .68, groupOpening: heights.length === 1 ? 1 : .45 + .55 * i / (heights.length - 1) });
              });
            } else {
              const count = Math.min(2, Math.max(1, bays.length > 1 ? Math.ceil(bay.span / 603) : face.doorCount || Math.ceil(bay.span / 603)));
              const span = bay.span / count;
              if (face.contentMode === "doors") for (let i = 0; i < count; i++) {
                const swing = islandDoorSwing(face, bay, bays.length, rear);
                const hinge = count === 1 ? (swing === "right" ? 1 : -1) * direction : i ? 1 : -1;
                put(bay.start + i * span + 1.5, 3, z, span - 3, module.height - 6, t, finish, face.frontColor, { kind: "door", direction, hinge });
              }
              const shelves = Math.min(20, Math.max(0, Math.floor(face.shelves ?? 1)));
              for (let i = 0; i < shelves; i++) put(bay.x, module.height * (i + 1) / (shelves + 1) - t,
                rear ? 10 : module.depth - faceDepth, bay.width, t, faceDepth - 10, inside, module.interiorColor);
            }
          }
        }
        for (const leg of baseLegPositions(module.width, module.depth))
          put(leg.x - 10, -BASE_LEG_HEIGHT, leg.z - 10, 20, BASE_LEG_HEIGHT, 20, "#484a48");
        const plinth = module.exteriorColor || module.frontColor;
        put(0, -BASE_LEG_HEIGHT, module.depth - 45, module.width, BASE_LEG_HEIGHT, t, materialColor(plinth), plinth, null, "exteriorColor");
        continue;
      }
      if (divider) {
        const rear = module.backMount === "inset" ? 16 : 0;
        put((module.width - t) / 2, t, rear, t, module.height - 2 * t, module.depth - rear - 5, inside, module.interiorColor);
        const center = ledPosition(module.ledInterior, module.depth - rear - 5);
        if (center !== null) for (const x of [(module.width - t) / 2 - 2, (module.width + t) / 2])
          drawLed(put, x, t, rear + center - 6, 2, module.height - 2 * t, 12);
      }
      if (module.type !== "isla" && kitchenSupportHeight(module.type)) for (const leg of baseLegPositions(module.width, module.depth)) {
        put(leg.x - 10, -BASE_LEG_HEIGHT, leg.z - 10, 20, BASE_LEG_HEIGHT, 20, "#484a48");
      }
      if (oven) {
        const rear = module.backMount === "inset" ? 19 : 0;
        const inner = module.width - 2 * t;
        for (const top of [OVEN_LOWER_TOP, OVEN_UPPER_TOP]) if (top < module.height)
          put(t, top - t, rear, inner, t, module.depth - rear, inside, module.interiorColor);
        const finish = materialColor(module.frontColor);
        if (showAppliances && module.height >= OVEN_UPPER_TOP) {
          const ovenHeight = OVEN_UPPER_TOP - OVEN_LOWER_TOP - t - 6;
          put(t + 3, OVEN_LOWER_TOP + 3, 20, inner - 6, ovenHeight, module.depth - 20, "#333c41");
          put(t + 12, OVEN_LOWER_TOP + 30, module.depth, inner - 24, ovenHeight - 100, 8, "#171e22");
          put(t + 16, OVEN_UPPER_TOP - 115, module.depth + 8, inner - 32, 14, 18, "#a4aeb0");
          put(t + 20, OVEN_UPPER_TOP - 83, module.depth, inner - 40, 45, 6, "#929c9e");
        }
        const fronts = (count, bottom, height, lift, swing = module.doorSwing) => {
          const span = module.width / count;
          for (let i = 0; i < count; i++) put(i * span + 1.5, bottom + 3, module.depth, span - 3, height - 6, t, finish, module.frontColor,
            { kind: "door", lift, direction: 1, hinge: count === 1 ? (swing === "right" ? 1 : -1) : i === 0 ? -1 : 1 });
        };
        if (module.contentMode === "drawers") {
          const draws = baseDrawerLayout(module, OVEN_LOWER_TOP);
          draws.forEach((drawer, index) => {
            put(3, OVEN_LOWER_TOP - drawer.top - drawer.height, module.depth, module.width - 6, drawer.height, t, finish, module.frontColor,
              { kind: "drawer", direction: 1, travel: module.depth * .68, groupOpening: draws.length === 1 ? 1 : .45 + .55 * index / (draws.length - 1) });
          });
        } else {
          fronts(Math.min(2, Math.max(1, module.doorCount)), 0, Math.min(module.height, OVEN_LOWER_TOP), false);
          put(t, OVEN_LOWER_TOP / 2 - t, rear, inner, t, module.depth - rear - 10, inside, module.interiorColor);
        }
        const upperHeight = module.height - OVEN_UPPER_TOP;
        if (upperHeight >= 100) {
          fronts(module.width > 603 ? 2 : 1, OVEN_UPPER_TOP, upperHeight, module.ovenUpperOpening !== "side", module.ovenUpperSwing);
          put(t, OVEN_UPPER_TOP + upperHeight / 2 - t, rear, inner, t, module.depth - rear - 10, inside, module.interiorColor);
        }
        continue;
      }
      if (regularBase) {
        const plinthMaterial = module.exteriorColor || module.frontColor;
        const plinthColor = materialColor(plinthMaterial);
        if (module.floorPosition) put(0, -BASE_LEG_HEIGHT, module.depth - 45, module.width, BASE_LEG_HEIGHT, t, plinthColor, plinthMaterial);
        for (const [exposed, x] of [[leftExposed, 0], [rightExposed, module.width - t]]) if (exposed) {
          put(x, -BASE_LEG_HEIGHT, 0, t, BASE_LEG_HEIGHT, module.depth - 45, plinthColor, plinthMaterial, null, "exteriorColor");
        }
      }
      const faces = [[module, module.depth], ...(module.rear ? [[module.rear, -t]] : [])];
      const blind = blindCornerFront(module);
      if (blind) {
        const finish = materialColor(module.frontColor);
        put(blind.fixedX, 3, module.depth, blind.fixedWidth, module.height - 6, t, finish, module.frontColor, null, "exteriorColor");
        put(blind.doorX, 3, module.depth, blind.doorWidth, module.height - 6, t, finish, module.frontColor,
          { kind: "door", direction: 1, hinge: blind.side === "right" ? 1 : -1 });
        put(t, module.height / 2, 0, module.width - 2 * t, t, module.depth - 20, inside, module.interiorColor);
        continue;
      }
      for (const [face, z] of faces) {
        const accessory = regularBase && pulloutAccessory(face);
        if (accessory) {
          put(3, 3, z, module.width - 6, module.height - 6, t, materialColor(face.frontColor), face.frontColor,
            { kind: "drawer", direction: 1, travel: module.depth * .68, boxHeight: 100, boxSpan: module.width - 2 * t - 8, accessory, showBin: true });
          continue;
        }
        const faceHeight = baseFrontHeight(face, module.height);
        const fitted = regularBase && face.contentMode === "drawers" ? baseDrawerLayout(face, faceHeight) : null;
        const cutlery = fitted && hiddenCutlerySlot(face, fitted, module.height);
        const drawers = fitted ?? [...Array(Math.max(0, Math.min(20, Math.floor(face.drawerSmall || 0)))).fill(140), ...Array(Math.max(0, Math.min(20, Math.floor(face.drawerLarge || 0)))).fill(285)];
        const doors = face.contentMode === "doors" ? Math.max(0, Math.floor(face.doorCount || 0)) : 0;
        if (drawers.length && face.contentMode === "drawers") {
          let top = module.height;
          for (const [index, h] of drawers.entries()) {
            const travel = module.depth * (module.rear ? .32 : .68);
            const motion = { kind: "drawer", direction: z < 0 ? -1 : 1, travel,
              groupOpening: drawers.length === 1 ? 1 : .45 + .55 * index / (drawers.length - 1) };
            if (fitted) {
              const drawerMotion = { ...motion, boxSpan: module.width - 2 * t - 8 };
              put(3, faceHeight - h.top - h.height, z, module.width - 6, h.height, t,
                materialColor(face.frontColor), face.frontColor, index === cutlery?.index ? { ...drawerMotion, boxHeight: 100 } : drawerMotion);
              if (index === cutlery?.index) {
                const insideInset = t + 31;
                put(insideInset, cutlery.upperBottom, z - 35, module.width - 2 * insideInset, 100, t,
                  inside, module.interiorColor, { ...motion, boxHeight: 100, internalDrawer: true, groupOpening: 0 });
              }
              continue;
            }
            const slotHeight = Math.min(h, top); top -= slotHeight;
            put(2, top + 2, z, module.width - 4, slotHeight - 4, t, materialColor(face.frontColor), face.frontColor,
              motion);
          }
        } else if (doors) {
          const folding = foldingLiftFront(module.type, face);
          if (folding) {
            const bottom = (module.height - 2 * folding.height - folding.gap) / 2;
            for (const leaf of ["lower", "upper"]) {
              put((module.width - folding.width) / 2, bottom + (leaf === "upper" ? folding.height + folding.gap : 0),
                z, folding.width, folding.height, t, materialColor(face.frontColor), face.frontColor,
                { kind: "door", lift: true, direction: 1, foldLeaf: leaf, foldGroup: module.id, foldGap: folding.gap });
            }
          } else {
            const span = module.width / doors;
            const doorHeight = faceHeight - 4;
            for (let i = 0; i < doors; i++) put(i * span + 2, 2, z, span - 4, doorHeight, t, materialColor(face.frontColor), face.frontColor, { kind: "door", lift: isLiftUpper(module.type) || (module.type === "alacena" && face.doorOpening === "lift"), direction: z < 0 ? -1 : 1, hinge: doors === 1 ? (face.doorSwing === "right" ? 1 : -1) * (z < 0 ? -1 : 1) : i === 0 ? -1 : 1 });
          }
        }
        if (face === module && module.modelId !== "base-hob" && ["open", "doors"].includes(face.contentMode)) {
          const count = Math.min(100, Math.max(0, Number(face.shelves) || 0));
          for (let i = 0; i < count; i++) {
            const top = count === 1 && face.shelfTop != null ? face.shelfTop : module.height * (i + 1) / (count + 1);
            const rearInset = module.backMount === "inset" ? (regularBase ? 19 : upperCase ? 16 : 0) : 0;
            const setback = regularBase || upperCase ? 10 : 20;
            const shelfWidth = (module.width - 2 * t - (divider ? t : 0)) / (divider ? 2 : 1);
            for (const x of divider ? [t, (module.width + t) / 2] : [t])
              put(x, module.height - top - t, rearInset, shelfWidth, t, module.depth - setback - rearInset, inside, module.interiorColor);
          }
        }
      }
      if (module.wallId === "island" && !module.rear && module.islandBack === "board") put(0, 0, 0, module.width, module.height, t, materialColor(module.exteriorColor));
      if (module.type === "despensero" || (regularBase && !module.rear && module.modelId !== "base-hob")) for (const row of pantryDrawerLayout(module)) {
        put(t + 4, row.bottom + 2, module.depth - 55, module.width - 2 * t - 8, row.height - 4, t, inside, module.interiorColor,
          { kind: "drawer", direction: 1, travel: module.depth * .68, groupOpening: 0, boxHeight: row.height - 12 });
      }
    }
    for (const [wallId, savedCounter] of Object.entries(layout.counters || {})) {
      if (!savedCounter || !showsWall(wallId) || (wallId === "lateral" && layout.mode === "lineal") ||
        (wallId === "island" && !modules.some(module => module.wallId === "island"))) continue;
      const edges = wallId === "island" ? islandCounterEdges(modules.filter(module => module.wallId === "island")) : null;
      const counter = edges ? { ...savedCounter, depth: islandCounterDepth(edges, savedCounter) } : savedCounter;
      const anchor = wallId === "island" ? modules.filter(module => module.wallId === "island" && module.type === "isla")
        .sort((a, b) => a.x - b.x)[0] : null;
      const counterAnchor = anchor && kitchenFloorRect(layout, anchor, islandPosition);
      const putCounter = (x, y, z, w, h, d, color, material) => {
        x += counter.x;
        if (wallId === "island") board(x + (counterAnchor ? counterAnchor.x - anchor.x : islandPosition.x - islandPosition.start), y,
          z + (counterAnchor?.z ?? islandPosition.z) + islandCounterOffset(edges, counter.depth), w, h, d, color, material);
        else if (wallId !== "lateral") board(x, y, z, w, h, d, color, material);
        else if (layout.sideWallPosition === "izquierda") board(z, y, sideWidth - x - w, d, h, w, color, material);
        else board(width - z - d, y, x, d, h, w, color, material);
      };
      const { width: span, depth, height: y, thickness: t } = counter;
      const material = counter.finish === "melamina" ? counter.color : undefined;
      const color = material ? materialColor(material) : counter.finishColor || COUNTER_FINISHES[counter.finish] || COUNTER_FINISHES.melamina;
      const sink = counterFixtureRect(counter, "sink", wallId === "island"
        ? islandSinkRuns(modules.filter(module => module.wallId === "island")) : null);
      if (sink) {
        const { w: sinkW, d: sinkD, x: sx, z: sz } = sink;
        for (const [x, z, w, d] of [[0, 0, sx, depth], [sx + sinkW, 0, span - sx - sinkW, depth],
          [sx, 0, sinkW, sz], [sx, sz + sinkD, sinkW, depth - sz - sinkD]]) putCounter(x, y, z, w, t, d, color, material);
        const steel = "#9ba6a9";
        putCounter(sx, y - 140, sz, sinkW, 4, sinkD, steel);
        for (const [x, z, w, d] of [[sx, sz, 4, sinkD], [sx + sinkW - 4, sz, 4, sinkD],
          [sx, sz, sinkW, 4], [sx, sz + sinkD - 4, sinkW, 4]]) putCounter(x, y - 140, z, w, t + 140, d, steel);
      } else putCounter(0, y, 0, span, t, depth, color, material);
      const hob = counterFixtureRect(counter, "hob");
      if (showAppliances && hob) {
        const { w: hw, d: hd, x: hx, z: hz } = hob;
        putCounter(hx, y + t, hz, hw, 5, hd, "#242829");
        for (const dx of [.27, .71]) for (const dz of [.28, .70]) {
          const size = Math.min(hw, hd) * .23;
          putCounter(hx + hw * dx - size / 2, y + t + 5, hz + hd * dz - size / 2, size, 4, size, "#52595a");
        }
      }
    }
    for (const run of kitchenPlinths(modules.filter(module => !module.floorPosition))) {
      if (!showsWall(run.wallId)) continue;
      if (run.wallId === "lateral" && layout.mode === "lineal") continue;
      const h = getKitchenWallSpec(layout, run.wallId).height;
      const y = Math.max(0, h - run.bottom - BASE_LEG_HEIGHT);
      const z = Math.max(0, run.depth - 45);
      const color = materialColor(run.color);
      if (run.wallId === "principal") board(run.x, y, z, run.length, BASE_LEG_HEIGHT, BOARD_THICKNESS, color, run.color);
      else if (layout.sideWallPosition === "izquierda") board(z, y, sideWidth - run.x - run.length, BOARD_THICKNESS, BASE_LEG_HEIGHT, run.length, color, run.color);
      else board(width - z - BOARD_THICKNESS, y, run.x, BOARD_THICKNESS, BASE_LEG_HEIGHT, run.length, color, run.color);
    }
  } else if (open && placard) {
    const models = [{ model: placard, wall: "principal", x: 0 }, ...placements.flatMap(placement => {
      const item = placement.snapshot;
      return item ? [{ ...placement, model: normalizePlacard(item.placard, item.furniture) }] : [];
    })];
    const span = Math.max(1, ...models.filter(item => item.wall === "principal").map(item => item.x + item.model.width));
    const roomDepth = Math.max(1600, ...models.filter(item => item.wall === "lateral").map(item => item.x + item.model.width));
    for (const { model, wall, x: cursor } of models) {
      const put = (x, y, z, w, h, d, color, material) => wall === "lateral"
        ? board(span - z - d, y, x, d, h, w, color, material)
        : board(x, y, z, w, h, d, color, material);
      const t = BOARD_THICKNESS;
      const h = getUsefulPlacardHeight(model);
      const base = model.banquina ? 100 : 0;
      const color = id => materialColor(model.pieceColors?.[id]);
      function addPlacardFront(x, y, z, w, h, material, motion) {
        if (w < 1 || h < 1) return;
        put(x, y, z, w, h, t, materialColor(material), material);
        const box = boxes.at(-1);
        box.motion = { ...motion, span: w, angle: wall === "lateral" ? -Math.PI / 2 : 0, direction: 1,
          profile: model.handleProfile, handleFinish: model.handleFinish };
      }
      put(cursor, base, 0, model.width, t, model.depth, color("piso"), model.pieceColors?.piso);
      put(cursor, base + h - t, 0, model.width, t, model.depth, color("techo"), model.pieceColors?.techo);
      put(cursor, base + t, 0, t, h - 2 * t, model.depth, color("lateral-terminal-izq"), model.pieceColors?.["lateral-terminal-izq"]);
      put(cursor + model.width - t, base + t, 0, t, h - 2 * t, model.depth, color("lateral-terminal-der"), model.pieceColors?.["lateral-terminal-der"]);
      const terminalLed = ledPosition(model.ledInterior, model.depth, model.doors);
      if (terminalLed !== null) for (const x of [...(model.ledSides === "right" ? [] : [cursor + t]), ...(model.ledSides === "left" ? [] : [cursor + model.width - t - 2])])
        drawLed(put, x, base + t, terminalLed - 6, 2, h - 2 * t, 12);
      let x = cursor + t;
      for (const [index, cell] of model.cells.entries()) {
        for (const shelf of cell.shelves || []) put(x + Number(shelf.xStart || 0), base + h - Number(shelf.y || 0) - t, 0, Number(shelf.xWidth ?? cell.width), t, placardDepthRules(model).internalShelf, color(shelf.id), model.pieceColors?.[shelf.id]);
        for (const drawer of cell.drawers || []) {
          const depth = placardDepthRules(model).internalBase;
          const shelfDepth = placardDepthRules(model).internalShelf;
          const fronts = drawer.fronts?.length ? drawer.fronts : makeDrawerFronts(drawer.small, drawer.large);
          let top = base + h - Number(drawer.y || 0);
          const drawerX = x + Number(drawer.xStart || 0);
          const drawerWidth = Number(drawer.xWidth ?? cell.width);
          const drawerMaterial = model.pieceColors?.[drawer.id];
          put(drawerX, top, 0, drawerWidth, t, shelfDepth, materialColor(drawerMaterial), drawerMaterial);
          if (hasDrawerBaseShelf(drawer, h))
            put(drawerX, top - Number(drawer.height || 0) - t, 0, drawerWidth, t, shelfDepth, materialColor(drawerMaterial), drawerMaterial);
          for (const [i, front] of fronts.entries()) {
            const height = Number(front.height || 0);
            top -= height;
            addPlacardFront(x + Number(drawer.xStart || 0) + 4, top + 2, depth - t,
              Number(drawer.xWidth ?? cell.width) - 8, height - 4,
              model.pieceColors?.[front.id] || model.pieceColors?.[drawer.id],
              { kind: "drawer", hardware: model.drawerHardware, travel: depth * .65, groupOpening: fronts.length <= 1 ? 1 : .45 + .55 * i / (fronts.length - 1) });
          }
        }
        if (model.doors === "batientes") {
          const count = cell.width > 563 ? 2 : 1;
          const span = (cell.width + t) / count;
          for (let i = 0; i < count; i++)
            addPlacardFront(x - t / 2 + i * span + 1.5, base + 4, model.depth, span - 3, h - 8,
              model.pieceColors?.puertas, { kind: "door", hardware: model.batienteHardware, hinge: i ? 1 : -1 });
        }
        for (const rod of cell.percheros || []) {
          const middle = placardDepthRules(model).internalBase / 2;
          put(x + Number(rod.xStart || 0), base + h - Number(rod.y || 0), middle,
            Number(rod.xWidth ?? cell.width), 20, 20, "#707774");
        }
        x += cell.width;
        if (index < model.cells.length - 1) {
          const depth = placardDepthRules(model).internalBase;
          put(x, base + t, 0, t, h - 2 * t, depth, color(`lateral-interno-${index + 1}`));
          const center = ledPosition(model.ledInterior, depth, model.doors, true);
          if (center !== null) for (const side of [x - 2, x + t]) drawLed(put, side, base + t, center - 6, 2, h - 2 * t, 12);
        }
        x += t;
      }
    }
    board(0, -25, 0, span, 25, roomDepth, "#aebbb4");
    boxes.at(-1).architecture = true;
    board(0, 0, -25, span, placard.height, 25, "#d4ddd7");
    boxes.at(-1).architecture = true;
    if (models.some(item => item.wall === "lateral")) {
      board(span, 0, 0, 25, placard.height, roomDepth, "#d4ddd7");
      boxes.at(-1).architecture = true;
    }
  }
  return <details id={placard ? "wardrobe-room-3d" : "kitchen-room-3d"} open={integrated || undefined}
    className={`room-model-preview kitchen-editor-fold${integrated ? " studio-render" : ""}`} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary data-guide={integrated ? undefined : "room-view"}>Render {placard ? "del vestidor" : ""}</summary>
    {open ? <>
      {placard ? <div className="layout-mode-grid kitchen-planner-options">
        {available.map(item => {
          const placement = placements.find(entry => entry.id === item.id);
          const update = patch => onPlacementsChange(placements.map(entry => entry.id === item.id ? { ...entry, ...patch } : entry));
          return <div key={item.id}>
            <button type="button" className={placement ? "selected" : "secondary"} aria-pressed={Boolean(placement)}
              onClick={() => onPlacementsChange(placement ? placements.filter(entry => entry.id !== item.id)
                : [...placements, { id: item.id, snapshot: wardrobeSnapshot(item), wall: "lateral", x: Math.max(Number(placard.depth) || 0,
                  ...placements.filter(entry => entry.wall === "lateral").map(entry => entry.x +
                    (Number(entry.snapshot?.placard?.width) || 0))
                ) }])}>{item.name}</button>
            {placement ? <>
              <label>Pared<select value={placement.wall} onChange={event => update({ wall: event.target.value })}>
                <option value="principal">Principal</option><option value="lateral">Lateral derecha</option>
              </select></label>
              <label>Distancia desde la esquina (mm)<input type="number" min="0" value={placement.x}
                onChange={event => update({ x: Math.max(0, Number(event.target.value) || 0) })} /></label>
              {surveyForm && item.form ? <PlacedPlacardSurvey form={surveyForm} savedForm={item.form} placement={placement} /> : null}
              {!item.form ? <p role="status">No se encuentra el placard original. No se incluye en producción.</p> : null}
            </> : null}
          </div>;
        })}
      </div> : null}
      {photos.length ? <label>Vista del ambiente
        <select value={photoId} onChange={event => { setPhoto(null); setPhotoId(event.target.value); }}>
          <option value="">3D libre</option>
          {photos.map(item => <option key={item.id} value={item.id}>{item.environment} · {item.wallId === "lateral" ? "Lateral" : "Principal"} · {item.name}</option>)}
        </select>
      </label> : null}
      {selectedPhoto && photo?.id === photoId && !photo.url ? <p role="status">La foto no está disponible en este navegador.</p> : null}
      {layout && <ToggleControl checked={showSurvey} onChange={setShowSurvey}>Instalaciones y obstáculos</ToggleControl>}
      {layout && kitchenCornerOverlap(layout, modules) && <p role="alert">Los cuerpos se cruzan en la esquina. Corregí la distribución en el editor antes de evaluar la apertura de frentes.</p>}
      {layout && <div className="page-head-actions">
        <button type="button" className="secondary" aria-pressed={finishMode} onClick={() => setFinishMode(!finishMode)}>Acabados</button>
        {finishMode && <>
        <label>Módulo<select value={finishModule} onChange={event => setFinishModule(event.target.value)}>
          <option value="">Seleccionar módulo</option>
          <option value="__all__">Todos los módulos</option>
          {modules.map(module => <option key={module.id} value={module.id}>{module.name}</option>)}
        </select></label>
        <label>Superficie<select value={finishPart} onChange={event => setFinishPart(event.target.value)}>
          <option value="all">Mueble completo</option>
          <option value="body">Cuerpo sin frentes</option>
          <option value="frontColor">Frentes</option><option value="exteriorColor">Exterior</option><option value="interiorColor">Interior</option>
        </select></label>
        <label>Muestra de melamina<select value={previewFinish} onChange={event => { setPreviewFinish(event.target.value); setSampleSize(null); setSampleError(""); }}>
          <option value="">Acabado del proyecto</option>
          {[...finishOptions, ...fallbackFinishes].map(item => <option key={item.key} value={item.key}>{item.label}{images[item.key]?.imageUrl ? " · Textura" : ""}</option>)}
          {Object.entries(images).filter(([key, item]) => item.imageUrl && !finishOptions.some(option => option.key === key)).map(([key, item]) => <option key={key} value={key}>{item.name || key}</option>)}
        </select></label>
        {images[previewFinish]?.imageUrl && <ToggleControl checked={rotateGrain} onChange={setRotateGrain}>Girar veta 90°</ToggleControl>}
        {images[previewFinish]?.imageUrl && ["sampleWidth", "sampleHeight"].map((field, index) => <label key={field}>{index ? "Alto de la muestra (mm)" : "Ancho de la muestra (mm)"}
          <input type="number" min="1" value={sampleSize?.[field] ?? images[previewFinish]?.[field] ?? 300}
            onChange={event => setSampleSize({ ...sampleSize, [field]: event.target.value })} />
        </label>)}
        {sampleSize && previewFinish && <button type="button" className="secondary" onClick={async () => {
          const sample = images[previewFinish];
          const sampleWidth = Number(sampleSize.sampleWidth ?? sample?.sampleWidth ?? 300);
          const sampleHeight = Number(sampleSize.sampleHeight ?? sample?.sampleHeight ?? 300);
          if (![sampleWidth, sampleHeight].every(value => Number.isFinite(value) && value > 0)) {
            setSampleError("Ingresá medidas de muestra mayores a cero.");
            return;
          }
          try {
            const stored = await loadMelamineImages();
            const next = { ...stored, [previewFinish]: { ...stored[previewFinish], sampleWidth, sampleHeight } };
            await saveMelamineImages(next);
            setImages(next); setSampleSize(null); setSampleError("");
          } catch {
            setSampleError("No se pudo guardar la escala de la muestra.");
          }
        }}>Guardar escala de muestra</button>}
        {sampleError && <p role="alert">{sampleError}</p>}
        <button type="button" disabled={!finishModule || !chosenFinish || !onApplyFinish} onClick={() => {
          const material = chosenFinish;
          if (!material) return;
          onApplyFinish(finishModule, finishPart, material.raw);
          setPreviewFinish("");
        }}>Aplicar al módulo</button>
        <button type="button" className="secondary" onClick={() => { setPreviewFinish(""); setRotateGrain(false); }}>Cancelar prueba</button>
        </>}
      </div>}
      <label>Iluminación del mueble<select value={lighting} onChange={event => setLighting(event.target.value)}>
        <option value="warm">Cálida</option><option value="cold">Fría</option><option value="off">Apagada</option>
      </select></label>
      {layout && <ToggleControl checked={showDimensions} onChange={setShowDimensions}>Medidas</ToggleControl>}
      {layout && <label>Ver en 3D<select value={visibility.scope} onChange={event => { setScope(event.target.value); setPhotoId(""); }}>
        <option value="all">Cocina completa</option>
        <option value="principal">Solo pared principal</option>
        {visibility.groups.includes("lateral") && <option value="lateral">Solo pared lateral</option>}
        {visibility.groups.includes("island") && <option value="island">Solo isla y desayunador</option>}
      </select></label>}
      {layout && <ToggleControl checked={showAppliances} onChange={setShowAppliances}>Electrodomésticos</ToggleControl>}
      <React.Suspense fallback={<p>Cargando 3D…</p>}>
        <RoomScene key={`${selectedPhoto?.id || "free"}:${visibility?.scope || "all"}`} boxes={boxes} lights={lights} lighting={lighting} photoId={selectedPhoto?.id} photoAlignment={selectedPhoto?.alignment}
          finishMode={finishMode} onSelectModule={id => { setFinishModule(id); onSelectFurniture?.(id); }}
          onGeneratePhoto={surveyForm ? references => generateAiClientRender(surveyForm, surveyForm.projectNumber || "0", references) : undefined}
          photoUrl={selectedPhoto && photo?.id === photoId ? photo.url : null} photoWall={selectedPhoto?.wallId}
          dimensions={showDimensions ? (visibility?.modules || []).map(module => ({
            id: module.id, label: `${module.width} × ${module.height} × ${module.depth} mm`
          })) : []}
          leftWall={layout?.sideWallPosition === "izquierda"} />
      </React.Suspense>
    </> : null}
  </details>;
}

function PlacedPlacardSurvey({ form, savedForm, placement }) {
  const placard = normalizePlacard(savedForm.placard, savedForm.furniture);
  return <FurnitureSurveyPreview form={form} placement={placement}
    bottomOffset={placard.banquina ? 100 : 0}
    furniture={{ ...placard, height: getUsefulPlacardHeight(placard), banquina: false, ajuste: false }} />;
}

function SurveyPhotoThumbnail({ photo }) {
  const [url, setUrl] = useState("");
  const id = photo?.id;
  useEffect(() => {
    if (!id) return undefined;
    let active = true;
    let objectUrl;
    loadSurveyPhoto(id).then(blob => {
      if (!active || !blob) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    }).catch(() => {});
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id]);
  return url ? <a href={url} target="_blank" rel="noreferrer"><img className="survey-photo-thumbnail" src={url} alt={photo.name} /></a>
    : <small>{typeof photo === "string" ? photo : photo.name}</small>;
}

function SurveyPointFields({ points, environments, onChange }) {
  function update(index, patch) {
    onChange(points.map((point, i) => i === index ? { ...point, ...patch } : point));
  }
  return <>
    {points.map((point, index) => (
      <fieldset key={point.id}>
        <legend>Ubicación {index + 1}</legend>
        <div className="form-grid compact-form-grid">
          <label>Ambiente<select value={point.environmentId} onChange={event => update(index, { environmentId: event.target.value })}>
            {environments.map(environment => <option key={environment.id} value={environment.id}>{environment.name}</option>)}
          </select></label>
          <label>Pared<select value={point.wallId} onChange={event => update(index, { wallId: event.target.value })}>
            <option value="principal">Principal</option><option value="lateral">Lateral</option>
          </select></label>
          <label>Medir desde<select value={point.fromRight ? "right" : "left"} onChange={event => update(index, { fromRight: event.target.value === "right" })}>
            <option value="left">Izquierda</option><option value="right">Derecha</option>
          </select></label>
          <label>Medir desde<select value={point.fromTop ? "top" : "bottom"} onChange={event => update(index, { fromTop: event.target.value === "top" })}>
            <option value="bottom">Piso</option><option value="top">Arriba</option>
          </select></label>
          {Object.entries({ x: "Distancia horizontal", y: "Distancia vertical", width: "Ancho", height: "Alto", depth: "Saliente", margin: "Margen por lado" }).map(([key, label]) => (
            <label key={key}>{label} (mm)<input type="number" min="0" value={point[key] ?? ""} onChange={event => update(index, { [key]: event.target.value === "" ? "" : Number(event.target.value) })} /></label>
          ))}
        </div>
        <button type="button" className="secondary" onClick={() => onChange(points.filter(item => item.id !== point.id))}>Quitar ubicación</button>
      </fieldset>
    ))}
    <button type="button" className="secondary" onClick={() => onChange([...points, {
      id: crypto.randomUUID?.() || `survey-${Date.now()}`, environmentId: environments[0]?.id, wallId: "principal",
      x: "", y: "", width: 150, height: 80, depth: 0, margin: 20
    }])}>Agregar ubicación</button>
  </>;
}

function Feature({ number, title, text }) {
  return (
    <article className="feature-card">
      <span className="kicker">{number}</span>
      <h3>{title}</h3>
      <p>{text}</p>
    </article>
  );
}

function SectionHead({ number, title, text }) {
  return (
    <div className="section-head">
      <span>{number}</span>
      <div>
        <h3>{title}</h3>
        <p>{text}</p>
      </div>
    </div>
  );
}

function Tutorial({ onClose }) {
  const [step, setStep] = useState(0);
  const current = TUTORIAL_STEPS[step];

  return (
    <div className="tutorial-backdrop">
      <div className="tutorial-modal">
        <span className="kicker">Primer ingreso</span>
        <h2>Guia rapida de trabajo</h2>
        <div className="tutorial-visual" aria-hidden="true">
          <span></span>
          <span></span>
          <span></span>
        </div>
        <div className="tutorial-progress">
          {TUTORIAL_STEPS.map((item, index) => (
            <button key={item[0]} type="button" className={index === step ? "active" : ""} onClick={() => setStep(index)}>
              {item[0]}
            </button>
          ))}
        </div>
        <article className="tutorial-step-card">
          <strong>{current[0]}</strong>
          <div>
            <h3>{current[1]}</h3>
            <p>{current[2]}</p>
          </div>
        </article>
        <div className="tutorial-actions">
          <button type="button" className="secondary" onClick={onClose}>Omitir</button>
          {step > 0 ? <button type="button" className="secondary" onClick={() => setStep(step - 1)}>Anterior</button> : null}
          {step < TUTORIAL_STEPS.length - 1
            ? <button type="button" onClick={() => setStep(step + 1)}>Siguiente</button>
            : <button type="button" onClick={onClose}>Terminar</button>}
        </div>
      </div>
    </div>
  );
}
