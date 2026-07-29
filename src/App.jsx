import React, { useEffect, useState } from "react";
import { calculateMaterialsFromForm } from "./engine/materialEngine.js";
import { calculateBoardOptimization } from "./engine/optimizationEngine.js";
import {
  calculateBudget,
  findProductForMaterial,
  loadStoredCatalog,
  loadStoredPriceMap,
  materialKey,
  parsePriceXlsx,
  saveStoredCatalog,
  saveStoredPriceMap,
  searchCatalog
} from "./engine/priceEngine.js";
import { generatePiecePlans } from "./engine/planEngine.js";

const BOARD_THICKNESS = 18.5;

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
    desague: { active: false, measurements: "" }
  },
  obstacles: {
    columna: { active: false, measurements: "" },
    viga: { active: false, measurements: "" },
    cano: { active: false, measurements: "" },
    moldura: { active: false, measurements: "" },
    zocalo: { active: false, measurements: "" }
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
  gas: "Gas",
  agua: "Agua",
  desague: "Desague"
};

const OBSTACLE_LABELS = {
  columna: "Columna",
  viga: "Viga",
  cano: "Caño",
  moldura: "Moldura",
  zocalo: "Zocalo"
};

const FURNITURE_TYPES = [
  {
    id: "placard",
    title: "Placard",
    description: "Para dormitorio, pasillo o vestidor. Celdas, puertas, cajones, percheros, baulera y organizadores.",
    parts: ["Celdas", "Puertas", "Cajones", "Percheros"]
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
    return (
      <section className="app-error-panel">
        <span className="kicker">Error del editor</span>
        <h2>No se pudo mostrar esta vista</h2>
        <p>El proyecto sigue guardado. Podés volver un paso atrás o reiniciar solo la vista para seguir trabajando.</p>
        <pre>{this.state.error.message}</pre>
        <div className="hero-actions">
          <button type="button" onClick={this.props.onUndo}>Volver un paso</button>
          <button type="button" className="secondary" onClick={() => this.setState({ error: null })}>Reintentar</button>
        </div>
      </section>
    );
  }
}

export default function App() {
  const [view, setView] = useState("home");
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [form, setForm] = useState(() => loadForm());
  const [undoStack, setUndoStack] = useState([]);
  const selectedFurnitureTitle = FURNITURE_TYPES.find(type => type.id === form.selectedFurnitureType)?.title || "mueble";

  function save(nextForm, options = {}) {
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
      setForm(previous);
      try {
        localStorage.setItem("imperio-v2-ficha-trabajo", JSON.stringify(previous));
      } catch (error) {
        console.error(error);
      }
      return stack.slice(0, -1);
    });
  }

  return (
    <>
      <header className="portal-header">
        <a className="portal-logo" href="#" aria-label="Imperio Muebles System" onClick={(event) => { event.preventDefault(); setView("home"); }}>
          <img src="/assets/sin-fondo.png" alt="Imperio Muebles" />
        </a>
        <nav className="portal-nav" aria-label="Principal">
          <button type="button" className={view === "home" ? "active nav-button" : "nav-button"} onClick={() => setView("home")}>Inicio</button>
          <button type="button" className={view === "brief" ? "active nav-button" : "nav-button"} onClick={() => setView("brief")}>Ficha de trabajo</button>
          <button type="button" className={view === "newFurniture" ? "active nav-button" : "nav-button"} onClick={() => setView("newFurniture")}>Nuevo mueble</button>
          {form.selectedFurnitureType === "placard" ? <button type="button" className={view === "placardEditor" ? "active nav-button" : "nav-button"} onClick={() => setView("placardEditor")}>Editor</button> : null}
          <button type="button" className={view === "production" ? "active nav-button" : "nav-button"} onClick={() => setView("production")}>Produccion</button>
          <button type="button" className={view === "plans" ? "active nav-button" : "nav-button"} onClick={() => setView("plans")}>Planos</button>
        </nav>
      </header>

      <main className={view === "home" ? "home-main" : "portal-main"}>
        <AppErrorBoundary resetKey={`${view}-${undoStack.length}`} onUndo={undoLastAction}>
          {view === "home" ? <Home onStart={() => setView("brief")} onTutorial={() => setTutorialOpen(true)} /> : null}
          {view === "brief" ? <WorkBrief form={form} save={save} onNext={() => setView("newFurniture")} /> : null}
          {view === "newFurniture" ? <NewFurniture form={form} save={save} openEditor={() => setView(form.selectedFurnitureType === "placard" ? "placardEditor" : "newFurniture")} /> : null}
          {view === "placardEditor" ? <PlacardEditor form={form} save={save} onUndo={undoLastAction} canUndo={undoStack.length > 0} /> : null}
          {view === "production" ? <Production form={form} onBack={() => setView(form.selectedFurnitureType === "placard" ? "placardEditor" : "newFurniture")} onPlans={() => setView("plans")} /> : null}
          {view === "plans" ? <PlansView form={form} onBack={() => setView("production")} /> : null}
        </AppErrorBoundary>
      </main>

      {tutorialOpen ? <Tutorial onClose={() => setTutorialOpen(false)} /> : null}
    </>
  );
}

function loadForm() {
  try {
    const saved = JSON.parse(localStorage.getItem("imperio-v2-ficha-trabajo") || "null");
    if (!saved) return DEFAULT_FORM;
    return {
      ...DEFAULT_FORM,
      ...saved,
      client: { ...DEFAULT_FORM.client, ...(saved.client || {}) },
      furniture: { ...DEFAULT_FORM.furniture, ...(saved.furniture || {}) },
      placard: { ...DEFAULT_FORM.placard, ...(saved.placard || {}) },
      installations: { ...DEFAULT_FORM.installations, ...(saved.installations || {}) },
      obstacles: { ...DEFAULT_FORM.obstacles, ...(saved.obstacles || {}) },
      environments: saved.environments?.length ? saved.environments : [EMPTY_ENVIRONMENT]
    };
  } catch {
    return DEFAULT_FORM;
  }
}

function Home({ onStart, onTutorial }) {
  return (
    <>
      <section className="home-hero">
        <div className="home-copy">
          <span className="kicker">Imperio Muebles System</span>
          <h1>Del relevamiento a produccion, en un mismo lugar.</h1>
          <p>Organiza proyectos, crea muebles a medida, revisa planos y prepara materiales con un flujo claro para todo el equipo.</p>
          <div className="hero-actions">
            <button type="button" onClick={onStart}>Comenzar ficha</button>
            <button type="button" className="secondary">Ver proyectos</button>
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

function WorkBrief({ form, save, onNext }) {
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

      <section className="card form-section-block">
        <SectionHead number="01" title="Datos del cliente" text="Identificacion basica para encontrar y seguir el trabajo." />
        <div className="form-grid">
          <label>Nombre<input value={form.client.firstName} onChange={event => update("client", "firstName", event.target.value)} /></label>
          <label>Apellido<input value={form.client.lastName} onChange={event => update("client", "lastName", event.target.value)} /></label>
          <label>Telefono<input value={form.client.phone} onChange={event => update("client", "phone", event.target.value)} /></label>
          <label>Direccion<input value={form.client.address} onChange={event => update("client", "address", event.target.value)} /></label>
        </div>
      </section>

      <section className="card form-section-block">
        <SectionHead number="02" title="Ambientes" text="Puede ser un placard en dormitorio, un baño, una cocina, living o varios ambientes dentro del mismo proyecto." />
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
                <label className="form-wide">Fotos del lugar
                  <input type="file" multiple accept="image/*" onChange={event => updateEnvironment(environment.id, "photos", [...event.target.files].slice(0, 4).map(file => file.name))} />
                  <span className="helper">{environment.photos?.length ? `${environment.photos.length} foto(s) seleccionada(s)` : "Podes adjuntar fotos como referencia del lugar."}</span>
                </label>
              </div>
            </article>
          ))}
        </div>
        <button type="button" className="secondary" onClick={addEnvironment}>Agregar otro ambiente</button>
      </section>

      <MeasuredChecklist
        number="03"
        title="Instalaciones"
        text="Marca lo que exista en el lugar y anota medidas para que despues el plano y el mueble lo respeten."
        labels={INSTALLATION_LABELS}
        values={form.installations}
        onChange={(key, patch) => updateMeasuredGroup("installations", key, patch)}
      />

      <MeasuredChecklist
        number="04"
        title="Obstaculos"
        text="Columnas, vigas, caños, molduras o zocalos pueden cambiar medidas, cortes o ubicacion de piezas."
        labels={OBSTACLE_LABELS}
        values={form.obstacles}
        onChange={(key, patch) => updateMeasuredGroup("obstacles", key, patch)}
      />

      <section className="card form-section-block">
        <SectionHead number="05" title="Datos adicionales del mueble" text="Aca se anota lo que el cliente pide antes de entrar al editor visual." />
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
      </section>

      <section className="card form-section-block">
        <SectionHead number="06" title="Observaciones generales" text="Todo lo que pueda servir para presupuestar, diseñar o revisar antes de fabricar." />
        <textarea value={form.observations} onChange={event => save({ ...form, observations: event.target.value })} placeholder="Ejemplo: pared fuera de escuadra, cliente quiere puertas color roble, revisar toma corriente al fondo, confirmar tiradores." />
      </section>

      <div className="bottom-actions">
        <button type="button" onClick={onNext}>Continuar a nuevo mueble</button>
      </div>
    </>
  );
}

function NewFurniture({ form, save, openEditor }) {
  function selectType(typeId) {
    const selected = FURNITURE_TYPES.find(type => type.id === typeId);
    save({
      ...form,
      selectedFurnitureType: typeId,
      furniture: {
        ...form.furniture,
        type: selected?.title || form.furniture.type
      }
    });
  }

  const selectedType = FURNITURE_TYPES.find(type => type.id === form.selectedFurnitureType);

  return (
    <>
      <div className="page-head">
        <div>
          <span className="kicker">Segundo paso</span>
          <h2>Nuevo mueble</h2>
          <p>Elegi que tipo de mueble vamos a crear. Despues abrimos el editor especifico para ese tipo.</p>
        </div>
      </div>

      <section className="furniture-picker">
        {FURNITURE_TYPES.map(type => (
          <button
            type="button"
            key={type.id}
            className={form.selectedFurnitureType === type.id ? "furniture-card selected" : "furniture-card"}
            onClick={() => selectType(type.id)}
          >
            <FurnitureSketch type={type.id} />
            <span className="furniture-title">{type.title}</span>
            <span className="furniture-description">{type.description}</span>
            <span className="furniture-tags">
              {type.parts.map(part => <em key={part}>{part}</em>)}
            </span>
          </button>
        ))}
      </section>

      <section className="card form-section-block">
        <SectionHead
          number="03"
          title={selectedType ? `Datos iniciales: ${selectedType.title}` : "Datos iniciales"}
          text="Estos datos son solo el punto de partida. En el editor se van a poder mover piezas, cambiar medidas y elegir colores por pieza."
        />
        <div className="form-grid">
          <label>Alto<input type="number" value={form.furniture.height} onChange={event => save({ ...form, furniture: { ...form.furniture, height: event.target.value } })} /></label>
          <label>Ancho<input type="number" value={form.furniture.width} onChange={event => save({ ...form, furniture: { ...form.furniture, width: event.target.value } })} /></label>
          <label>Profundidad<input type="number" value={form.furniture.depth} onChange={event => save({ ...form, furniture: { ...form.furniture, depth: event.target.value } })} /></label>
          <label>Color pedido<input value={form.furniture.color} onChange={event => save({ ...form, furniture: { ...form.furniture, color: event.target.value } })} /></label>
          <label className="form-wide">Pedido del cliente<textarea value={form.furniture.details} onChange={event => save({ ...form, furniture: { ...form.furniture, details: event.target.value } })} placeholder="Ejemplo: un placard con tres celdas, puertas corredizas, cajones a la izquierda, perchero al centro y estantes a la derecha." /></label>
        </div>
      </section>

      <div className="bottom-actions">
        <button type="button" disabled={!form.selectedFurnitureType} onClick={openEditor}>Abrir editor de {selectedType?.title || "mueble"}</button>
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

function Production({ form, onBack, onPlans }) {
  const [showOptimization, setShowOptimization] = useState(false);
  const [optimizationSettings, setOptimizationSettings] = useState({});
  const [catalog, setCatalog] = useState(() => loadStoredCatalog());
  const [priceMap, setPriceMap] = useState(() => loadStoredPriceMap());
  const [priceStatus, setPriceStatus] = useState("");
  const [laborPercent, setLaborPercent] = useState(70);
  const [manualLabor, setManualLabor] = useState("");
  const [finalPercent, setFinalPercent] = useState(13);
  const materials = calculateMaterialsFromForm(form);
  const optimization = calculateBoardOptimization(materials, optimizationSettings);
  const budget = calculateBudget({ materials, optimization, catalog, priceMap, laborPercent, laborOverride: manualLabor, finalPercent });
  const hasMaterials = materials.pieces.length || materials.backs.length || materials.hardware.length || materials.edgeBanding.length;

  async function loadPriceFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setPriceStatus("Leyendo lista de precios...");
    try {
      const parsed = await parsePriceXlsx(file);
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

  return (
    <>
      <div className="page-head">
        <div>
          <span className="kicker">Produccion</span>
          <h2>Materiales y herrajes</h2>
          <p>Lista tecnica calculada desde el mueble actual. La optimizacion de placas se conecta en el siguiente paso.</p>
        </div>
        <button type="button" className="secondary" onClick={onBack}>Volver al editor</button>
      </div>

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

          <MaterialTable title="Piezas melamina 18mm" items={materials.pieces} />
          <MaterialTable title="Fondos 3mm" items={materials.backs} />
          <MaterialTable title="Herrajes" items={materials.hardware} compact />
          <MaterialTable title="Filo / tapacanto" items={materials.edgeBanding} />

          <div className="bottom-actions production-actions">
            <button type="button" onClick={() => setShowOptimization(value => !value)}>
              {showOptimization ? "Ocultar optimizacion" : "Continuar a optimizacion de placas"}
            </button>
            <button type="button" className="secondary" onClick={onPlans}>Ver reglas de planos</button>
          </div>

          {showOptimization ? (
            <OptimizationSection
              optimization={optimization}
              settings={optimizationSettings}
              setSettings={setOptimizationSettings}
            />
          ) : null}

          <BudgetSection
            materials={materials}
            optimization={optimization}
            catalog={catalog}
            priceMap={priceMap}
            updatePriceMap={updatePriceMap}
            budget={budget}
            loadPriceFile={loadPriceFile}
            priceStatus={priceStatus}
            laborPercent={laborPercent}
            setLaborPercent={setLaborPercent}
            manualLabor={manualLabor}
            setManualLabor={setManualLabor}
            finalPercent={finalPercent}
            setFinalPercent={setFinalPercent}
          />
        </section>
      )}
    </>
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

function PlansView({ form, onBack }) {
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [planEdits, setPlanEdits] = useState(() => loadPlanStorage("imperio-v2-plan-edits", {}));
  const [planEditHistory, setPlanEditHistory] = useState([]);
  const [savedPlanIds, setSavedPlanIds] = useState(() => loadPlanStorage("imperio-v2-saved-plan-ids", []));
  const [draggingOperation, setDraggingOperation] = useState(null);
  const placard = form.placard || DEFAULT_FORM.placard;
  const materials = calculateMaterialsFromForm(form);
  const plans = generatePiecePlans(form, materials, planEdits);
  const selectedPlan = plans.find(plan => plan.id === selectedPlanId) || plans[0];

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
    const nextIds = Array.from(new Set([...savedPlanIds, selectedPlan.id]));
    setSavedPlanIds(nextIds);
    localStorage.setItem("imperio-v2-plan-edits", JSON.stringify(planEdits));
    localStorage.setItem("imperio-v2-saved-plan-ids", JSON.stringify(nextIds));
  }

  function saveAllPlans() {
    const nextIds = plans.map(plan => plan.id);
    setSavedPlanIds(nextIds);
    localStorage.setItem("imperio-v2-plan-edits", JSON.stringify(planEdits));
    localStorage.setItem("imperio-v2-saved-plan-ids", JSON.stringify(nextIds));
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
          <button type="button" className="secondary" onClick={onBack}>Volver a produccion</button>
          <button type="button" onClick={saveAllPlans}>Guardar todo</button>
        </div>
      </div>

      <section className="card plan-editor-card plan-editor-card-large">
        <div className="material-table-title">
          <div>
            <span className="kicker">Plano seleccionado</span>
            <h3>{selectedPlan.number === 0 ? "Plano frontal del mueble" : `Plano ${selectedPlan.number}: ${selectedPlan.title}`}</h3>
          </div>
          <div className="plans-head-actions">
            <button type="button" className="ghost undo-button" disabled={!planEditHistory.length} onClick={undoPlanEdit} aria-label="Volver atras">↶</button>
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
                <small>{Math.round(plan.length)} x {Math.round(plan.width)} mm · Cant. {plan.quantity}</small>
                <em>{savedPlanIds.includes(plan.id) ? "Guardado" : "Sin guardar"}</em>
              </button>
            ))}
          </div>

          <PiecePlanPreview
            plan={selectedPlan}
            placard={placard}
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
          />
        </div>
      </section>
    </>
  );
}

function loadPlanStorage(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key) || "null") || fallback;
  } catch {
    return fallback;
  }
}

function PiecePlanPreview({ plan, placard, draggingOperation, setDraggingOperation, moveOperation, addManualOperation, deleteOperation, dimensionOffsets = {}, moveDimensionOffset, drawingOffset = { x: 0, y: 0 }, moveDrawingOffset, edgeOffset = { x: 0, y: 0 }, moveEdgeOffset }) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [panning, setPanning] = useState(null);
  const [draggingDimension, setDraggingDimension] = useState(null);
  const [draggingDrawing, setDraggingDrawing] = useState(null);
  const [selectedOperationId, setSelectedOperationId] = useState("");
  const [newOperation, setNewOperation] = useState({ x: "", y: "", diameter: 5 });
  const isLandscape = plan.sheet.width > plan.sheet.height;
  const viewBox = isLandscape ? { x: 0, y: 0, width: 980, height: 660 } : { x: 0, y: 0, width: 720, height: 940 };
  const titleBlockHeight = 96;
  const axes = getPlanAxes(plan);
  const operationLayout = getOperationLayout(plan);
  const drawing = fitRect(
    axes.xMax,
    axes.yMax,
    viewBox.width - operationLayout.sideReserve - 140,
    viewBox.height - titleBlockHeight - operationLayout.topReserve - 145
  );
  const baseOrigin = {
    x: Math.round((viewBox.width - drawing.width) / 2),
    y: Math.round((viewBox.height - titleBlockHeight - drawing.height) / 2) + operationLayout.topOffset
  };
  const origin = {
    x: baseOrigin.x + Number(drawingOffset.x || 0),
    y: baseOrigin.y + Number(drawingOffset.y || 0)
  };
  const sideFront = plan.kind === "side" ? getSideFrontDirection(plan.title) : "";
  const verticalDimensionX = plan.kind === "side" && sideFront === "left"
    ? origin.x + drawing.width + 34
    : origin.x - 34;
  const verticalHelperFromX = verticalDimensionX > origin.x ? origin.x + drawing.width : origin.x;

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
    const rawX = ((svgPoint.x - pan.x) / zoom - origin.x) / drawing.scale;
    const rawY = ((svgPoint.y - pan.y) / zoom - origin.y) / drawing.scale;
    const planX = isMirroredSidePlan(plan) ? axes.xMax - rawX : rawX;
    const planY = plan.kind === "side" || plan.kind === "floor-top" ? axes.yMax - rawY : rawY;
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
    const visualX = isMirroredSidePlan(plan) ? axes.xMax - point.x : point.x;
    const visualY = plan.kind === "side" || plan.kind === "floor-top" ? axes.yMax - point.y : point.y;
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
        x: (point.x - draggingDrawing.startX) / zoom,
        y: (point.y - draggingDrawing.startY) / zoom
      });
      setDraggingDrawing(current => current ? { ...current, startX: point.x, startY: point.y } : current);
      return;
    }
    if (draggingDimension && draggingDimension.planId === plan.id) {
      const point = toSvgPoint(event);
      const delta = {
        x: (point.x - draggingDimension.startX) / zoom,
        y: (point.y - draggingDimension.startY) / zoom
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
      <svg
        viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
        className={panning ? "plan-panning" : ""}
        onPointerDown={startPan}
        onPointerMove={onPointerMove}
        onPointerUp={stopDrag}
        onPointerLeave={stopDrag}
      >
        <g transform={`translate(${pan.x} ${pan.y}) scale(${zoom})`}>
          <rect className="plan-sheet-bg" x="12" y="12" width={viewBox.width - 24} height={viewBox.height - 24} />
          <rect className="plan-sheet-margin" x="28" y="28" width={viewBox.width - 56} height={viewBox.height - 56} />
          <PlanTitleBlock viewBox={viewBox} plan={plan} />

          {plan.kind === "front-plan" ? (
            <FrontPlanDrawing plan={plan} placard={placard} origin={origin} drawing={drawing} />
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

function getOperationLayout(plan) {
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

function PlanOperation({ operation, point, origin, drawing, axes, isSidePlan, selected, diameterLabelOffset = {}, onDiameterLabelDrag, onSelect, onDragStart }) {
  if (operation.type === "guide-line") {
    return (
      <g className={selected ? "plan-operation draggable-operation selected" : "plan-operation draggable-operation"} onClick={onSelect} onPointerDown={onDragStart}>
        <line x1={origin.x} y1={point.y} x2={origin.x + drawing.width} y2={point.y} />
        <text x={point.x + 10} y={point.y - 8}>{operation.label}</text>
      </g>
    );
  }

  const diameter = Math.max(1, Number(operation.diameter || 5));
  const visibleRadius = clamp((diameter * drawing.scale) / 2, 1.4, 14);
  const hitRadius = Math.max(12, visibleRadius + 7);

  return (
    <g className={selected ? "plan-operation draggable-operation selected" : "plan-operation draggable-operation"} onClick={onSelect} onPointerDown={onDragStart}>
      <circle className="operation-hit-area" cx={point.x} cy={point.y} r={hitRadius} />
      <circle cx={point.x} cy={point.y} r={visibleRadius} />
      {operation.hideDiameterLabel ? null : (
        <text
          className="draggable-dimension"
          x={point.x + visibleRadius + 7 + Number(diameterLabelOffset.x || 0)}
          y={point.y - visibleRadius - 4 + Number(diameterLabelOffset.y || 0)}
          onPointerDown={onDiameterLabelDrag}
        >
          Ø{operation.diameter}
        </text>
      )}
    </g>
  );
}

function PlanOperationDimensions({ plan, operations, origin, drawing, axes, viewBox, operationToSvg, offsets = {}, onDragStart }) {
  const holes = operations
    .filter(operation => operation.type === "hole")
    .map(operation => ({ operation, point: operationToSvg(operation) }));

  if (!holes.length) return null;

  const floorY = origin.y + drawing.height;
  const rightX = origin.x + drawing.width;
  const isMirrored = isMirroredSidePlan(plan);
  const depthOriginX = isMirrored ? rightX : origin.x;
  const isFloorTop = plan.kind === "floor-top";
  const uniqueDepths = [];
  const uniqueHeights = [];

  holes.forEach(item => {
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
  const topRows = Math.max(1, uniqueDepths.length - 1);
  const topSpacing = Math.min(15, Math.max(8, (origin.y - 94) / topRows));

  return (
    <g className="operation-dimensions">
      {uniqueDepths.map((item, index) => {
        const dimensionId = `depth-${item.x}`;
        const offset = offsets[dimensionId] || {};
        const baseDimY = isFloorTop
          ? (index % 2 === 0 ? Math.max(44, origin.y - 40 - Math.floor(index / 2) * 18) : Math.min(origin.y + drawing.height + 52, origin.y + drawing.height + 24 + Math.floor(index / 2) * 18))
          : Math.max(44, origin.y - 44 - index * topSpacing);
        const dimY = baseDimY + Number(offset.y || 0);
        const labelX = depthOriginX + (item.point.x - depthOriginX) / 2 + Number(offset.x || 0);
        return (
          <g key={`x-${item.x}`}>
            <line className="operation-helper" x1={item.point.x} y1={item.point.y} x2={item.point.x} y2={dimY} />
            <line className="operation-dimension" x1={depthOriginX} y1={dimY} x2={item.point.x} y2={dimY} />
            <text className="draggable-dimension" x={labelX} y={dimY < origin.y ? dimY - 4 : dimY + 12} onPointerDown={event => onDragStart?.(event, dimensionId)}>{item.x}</text>
          </g>
        );
      })}

      {uniqueHeights.map((item, index) => {
        const useRight = index % 2 === 0;
        const sideIndex = Math.floor(index / 2);
        const dimensionId = `height-${item.y}`;
        const offset = offsets[dimensionId] || {};
        const baseDimX = isFloorTop
          ? (useRight ? Math.min(viewBox.width - 62, rightX + 30 + sideIndex * 22) : Math.max(62, origin.x - 30 - sideIndex * 22))
          : (useRight ? Math.min(viewBox.width - 56, rightX + 24 + sideIndex * 18) : Math.max(56, origin.x - 24 - sideIndex * 18));
        const dimX = baseDimX + Number(offset.x || 0);
        const labelY = item.point.y + (floorY - item.point.y) / 2 + Number(offset.y || 0);
        return (
          <g key={`y-${item.y}`}>
            <line className="operation-helper" x1={item.point.x} y1={item.point.y} x2={dimX} y2={item.point.y} />
            <line className="operation-dimension" x1={dimX} y1={item.point.y} x2={dimX} y2={floorY} />
            <text className="draggable-dimension" x={useRight ? dimX + 5 : dimX - 5} y={labelY} textAnchor={useRight ? "start" : "end"} onPointerDown={event => onDragStart?.(event, dimensionId)}>{item.y}</text>
          </g>
        );
      })}
    </g>
  );
}

function isMirroredSidePlan(plan) {
  const title = String(plan?.title || "").toLowerCase();
  return plan?.kind === "side" && title.includes("izquierdo");
}

function FrontPlanDrawing({ plan, placard, origin, drawing }) {
  const cells = plan.cells?.length ? plan.cells : placard?.cells || [];
  const totalCellWidth = cells.reduce((sum, cell) => sum + Number(cell.width || 0), 0) || plan.length;
  const lateralPositions = getFrontLateralPositions(cells, origin, drawing, totalCellWidth);
  let xCursor = origin.x;

  return (
    <g>
      <rect className="front-plan-outline" x={origin.x} y={origin.y} width={drawing.width} height={drawing.height} />

      {cells.map((cell, index) => {
        const cellWidthPx = (Number(cell.width || 1) / totalCellWidth) * drawing.width;
        const cellX = xCursor;
        xCursor += cellWidthPx;
        const dimensionSide = getCellDimensionSide(index, cells.length);
        return (
          <g key={cell.id || index}>
            {index > 0 ? <rect className="front-plan-board-fill" x={cellX - 2} y={origin.y} width="4" height={drawing.height} /> : null}
            <text className="front-plan-cell-label" x={cellX + cellWidthPx / 2} y={origin.y + drawing.height + 44}>Celda {index + 1}</text>
            <DimensionLine x1={cellX} y1={origin.y + drawing.height + 26} x2={cellX + cellWidthPx} y2={origin.y + drawing.height + 26} label={`${Math.round(Number(cell.width || 0))}`} />
            <CellFrontContent cell={cell} cellX={cellX} cellWidth={cellWidthPx} origin={origin} drawing={drawing} plan={plan} cellIndex={index} cellCount={cells.length} dimensionSide={dimensionSide} />
          </g>
        );
      })}

      <rect className="front-plan-board-fill" x={origin.x - 3} y={origin.y} width="6" height={drawing.height} />
      <rect className="front-plan-board-fill" x={origin.x + drawing.width - 3} y={origin.y} width="6" height={drawing.height} />
      <rect className="front-plan-board-fill" x={origin.x} y={origin.y - 3} width={drawing.width} height="6" />
      <rect className="front-plan-board-fill" x={origin.x} y={origin.y + drawing.height - 3} width={drawing.width} height="6" />
      {lateralPositions.map((x, index) => (
        <g key={`lateral-label-${index}`} className="front-plan-lateral-label">
          <line x1={x} y1={origin.y} x2={x} y2={origin.y + 16} />
          <text x={x + 4} y={origin.y + 14}>Lateral {index + 1}</text>
        </g>
      ))}

      <DimensionLine x1={origin.x} y1={origin.y - 28} x2={origin.x + drawing.width} y2={origin.y - 28} label={`${Math.round(plan.length)}`} />
      <DimensionLine x1={origin.x - 64} y1={origin.y} x2={origin.x - 64} y2={origin.y + drawing.height} label={`${Math.round(plan.width)}`} vertical helperFromX={origin.x} />
    </g>
  );
}

function getFrontLateralPositions(cells, origin, drawing, totalCellWidth) {
  const positions = [origin.x];
  let cursor = origin.x;
  cells.forEach(cell => {
    cursor += (Number(cell.width || 1) / Math.max(1, totalCellWidth)) * drawing.width;
    positions.push(cursor);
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
    if (drawerY + drawerHeight < Number(plan.width || 0) - 20) {
      elements.push({ ...drawer, id: `${drawer.id}-floor`, type: "Piso cajonera", y: drawerY + drawerHeight, color: "drawer-top" });
    }
  });
  (cell.organizers || []).forEach(organizer => {
    elements.push({ ...organizer, id: `${organizer.id}-top`, type: organizer.dividerOnly ? "Lateral divisor" : "Ordenador", y: Number(organizer.yTop || 0), y2: Number(organizer.yBottom || 0), color: organizer.dividerOnly ? "divider" : "organizer" });
  });
  (cell.percheros || []).forEach(perchero => elements.push({ ...perchero, id: perchero.id, type: "Perchero", y: Number(perchero.y || 0), color: "perchero" }));

  const yScale = drawing.height / Math.max(1, plan.width);
  const sortedLevels = [0, ...elements.flatMap(element => [element.y, element.y2].filter(value => Number.isFinite(value))), plan.width]
    .filter(value => value >= 0 && value <= plan.width)
    .sort((a, b) => a - b);
  const uniqueLevels = [...new Set(sortedLevels.map(value => Math.round(value)))];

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
          return <rect key={element.id} className="front-plan-organizer-fill" x={dividerX - 2} y={y} width="4" height={Math.max(8, y2 - y)} />;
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
      <line x1={x1} y1={y1} x2={x2} y2={y2} />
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
  return (
    <DimensionLine
      {...props}
      labelOffset={offset}
      labelClassName="draggable-dimension"
      onLabelPointerDown={event => onDragStart?.(event, id)}
    />
  );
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
        <text x={side === "left" ? x - 46 : x + 8} y={y + 4}>Frente</text>
      </g>
    );
  }
  if (plan.kind === "floor-top") {
    const x = origin.x - 18;
    const y = origin.y + drawing.height / 2;
    return (
      <g className="front-marker">
        <path d={`M ${x} ${y} L ${x + 14} ${y - 10} L ${x + 14} ${y + 10} Z`} />
        <text x={x - 46} y={y + 4}>Frente</text>
      </g>
    );
  }
  if (plan.kind === "drawer-side") {
    const x = origin.x + drawing.width + 18;
    const y = origin.y + drawing.height / 2;
    return (
      <g className="front-marker">
        <path d={`M ${x} ${y} L ${x - 14} ${y - 10} L ${x - 14} ${y + 10} Z`} />
        <text x={x + 8} y={y + 4}>Frente</text>
      </g>
    );
  }

  const x = origin.x + drawing.width / 2;
  const y = origin.y + drawing.height + 36;
  return (
    <g className="front-marker">
      <path d={`M ${x - 10} ${y} L ${x + 10} ${y} L ${x} ${y - 14} Z`} />
      <text x={x + 16} y={y - 2}>Frente</text>
    </g>
  );
}

function SideEdgePreview({ plan, origin, drawing, axes, offset = {}, onDragStart }) {
  const y = origin.y + drawing.height + 34 + Number(offset.y || 0);
  const xOffset = Number(offset.x || 0);
  const h = 12;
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
        const labelY = y + h + 20 + hole.row * 13;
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

function PlanTitleBlock({ viewBox, plan }) {
  const x = 48;
  const y = viewBox.height - 110;
  const width = viewBox.width - 96;
  const height = 62;
  const c1 = x + 107;
  const c2 = x + Math.round(width * .48);
  const c3 = x + Math.round(width * .74);
  return (
    <g className="plan-title-block">
      <rect x={x} y={y} width={width} height={height} />
      <line x1={x} y1={y + 21} x2={x + width} y2={y + 21} />
      <line x1={c1} y1={y} x2={c1} y2={y + height} />
      <line x1={c2} y1={y} x2={c2} y2={y + height} />
      <line x1={c3} y1={y} x2={c3} y2={y + height} />
      <text x={x + 10} y={y + 15}>Fecha</text>
      <text x={c1 + 10} y={y + 15}>Nombre: Almada Julian</text>
      <text x={c2 + 10} y={y + 15}>Proyecto: {plan?.project || "Mueble"}</text>
      <text x={c3 + 10} y={y + 15}>Imperio Muebles</text>
      <text x={x + 10} y={y + 39}>Plano: {plan?.title || "-"}</text>
      <text x={c2 + 10} y={y + 39}>Color: {plan?.color || "-"}</text>
      <text x={c3 + 10} y={y + 39}>Cant.: {plan?.quantity || 1}</text>
      <text x={c3 + 10} y={y + 55}>Esp.: {plan?.thickness || BOARD_THICKNESS} · Unidad: mm</text>
    </g>
  );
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

function BudgetSection({
  materials,
  optimization,
  catalog,
  priceMap,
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

      <div className="price-upload-panel">
        <div>
          <strong>Lista de precios</strong>
          <p>{catalog.length ? `Lista disponible: ${catalog.length} productos.` : "Carga el Excel de precios para calcular importes."} {priceStatus}</p>
        </div>
        <label className="file-button">
          Cargar lista de precios
          <input type="file" accept=".xlsx" onChange={loadPriceFile} />
        </label>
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
            updatePriceMap={updatePriceMap}
          />
        ))}
      </details>
    </section>
  );
}

function PriceRow({ row, catalog, priceMap, updatePriceMap }) {
  const [query, setQuery] = useState("");
  const key = materialKey(row.item);
  const selected = findProductForMaterial(row.item, catalog, priceMap);
  const results = searchCatalog(catalog, query).slice(0, 8);

  return (
    <div className="price-row">
      <span>
        <strong>{row.item.item}</strong>
        <small>{formatMeasure(row.item.length)} x {formatMeasure(row.item.width)} - {row.item.color}</small>
      </span>
      <span className="price-picker">
        <input
          value={query}
          placeholder={selected ? `${selected.codigo} - ${selected.descripcion}` : "Buscar producto..."}
          onChange={event => setQuery(event.target.value)}
        />
        {query ? (
          <div className="price-results">
            {results.length ? results.map(product => (
              <button type="button" key={product.codigo} onClick={() => { updatePriceMap(key, product.codigo); setQuery(""); }}>
                <strong>{product.codigo}</strong>
                <span>{product.descripcion}</span>
                <small>{formatCurrency(product.precio)}</small>
              </button>
            )) : <em>No hay resultados.</em>}
          </div>
        ) : null}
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

function OptimizationSection({ optimization, settings, setSettings }) {
  return (
    <section className="optimization-grid">
      <OrientationPanel optimization={optimization} settings={settings} setSettings={setSettings} />
      <OptimizationGroup title="Optimizacion placas 18mm" data={optimization.pieces} />
      <OptimizationGroup title="Optimizacion fondos 3mm" data={optimization.backs} />
      <section className="card next-step-card">
        <span className="kicker">Siguiente paso</span>
        <h3>Lista de precios y presupuesto</h3>
        <p>Despues de validar esta optimizacion, conectamos la carga de lista de precios y la seleccion de productos como en la version anterior.</p>
      </section>
    </section>
  );
}

function OrientationPanel({ optimization, settings, setSettings }) {
  const colors = [...new Set([
    ...optimization.pieces.groups.map(group => group.color),
    ...optimization.backs.groups.map(group => group.color)
  ])];

  return (
    <section className="card orientation-panel">
      <div>
        <span className="kicker">Vetas y rotacion</span>
        <h3>Orientacion de corte por material</h3>
        <p>Blanco y fondos pueden rotarse por defecto. En colores con veta conviene elegir orientacion para no cortar piezas cruzadas.</p>
      </div>
      <div className="orientation-grid">
        {colors.map(color => (
          <label key={color}>
            {color}
            <select value={settings[color] || defaultOrientationForColor(color)} onChange={event => setSettings({ ...settings, [color]: event.target.value })}>
              <option value="free">Puede rotar</option>
              <option value="preserve">No rotar</option>
              <option value="grain-horizontal">Veta a lo largo</option>
              <option value="grain-vertical">Veta a lo ancho</option>
            </select>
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
function MaterialTable({ title, items, compact = false }) {
  return (
    <section className="card material-table-card">
      <div className="material-table-title">
        <h3>{title}</h3>
        <span>{items.length} items</span>
      </div>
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
    </section>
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

function PlacardEditor({ form, save, onUndo, canUndo }) {
  const [dragging, setDragging] = useState(null);
  const [selectedSpace, setSelectedSpace] = useState(null);
  const [renderRotation, setRenderRotation] = useState({ x: -14, y: -30 });
  const [renderDrag, setRenderDrag] = useState(null);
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
        <button type="button" className="editor-undo-button" disabled={!canUndo} onClick={onUndo} title="Paso atrás">↶</button>
      </div>

      <section className="placard-editor-shell">
        <div className="placard-top-toolbar card">
          <label>Alto<input type="number" value={placard.height} onChange={event => updatePlacardHeightSafe({ height: Number(event.target.value) || 1 })} /></label>
          <label>Ancho<input type="number" value={placard.width} onChange={event => updatePlacard({ width: Number(event.target.value) || 1 })} /></label>
          <label>Prof.<input type="number" value={placard.depth} onChange={event => updatePlacard({ depth: Number(event.target.value) || 1 })} /></label>
          <label>Celdas<input type="number" min="1" value={placard.cells.length} onChange={event => setCellCount(event.target.value)} /></label>
          <label>Banquina<select value={placard.banquina ? "con" : "sin"} onChange={event => updatePlacardHeightSafe({ banquina: event.target.value === "con" })}><option value="con">Con</option><option value="sin">Sin</option></select></label>
          <label>Ajuste<select value={placard.ajuste ? "con" : "sin"} onChange={event => updatePlacardHeightSafe({ ajuste: event.target.value === "con" })}><option value="con">Con</option><option value="sin">Sin</option></select></label>
          <label>Puertas<select value={placard.doors === "sin" ? "no" : "si"} onChange={event => setHasDoors(event.target.value)}><option value="si">Con</option><option value="no">Sin</option></select></label>
          {placard.doors !== "sin" ? <label>Tipo<select value={placard.doors} onChange={event => setDoorMode(event.target.value)}><option value="corredizas">Corredizas</option><option value="batientes">Batientes</option></select></label> : null}
          {placard.doors !== "sin" ? <label>Puertas<input type="number" min="1" value={placard.doorCount} onChange={event => updatePlacard({ doorCount: Number(event.target.value) || 1 })} /></label> : null}
          {placard.doors === "batientes" ? <label>Herraje<select value={placard.batienteHardware || "manijon"} onChange={event => updatePlacard({ batienteHardware: event.target.value })}><option value="manijon">Manijon</option><option value="manija">Manija</option><option value="push">Push</option></select></label> : null}
        </div>

        <aside className="add-toolbar card" aria-label="Agregar piezas">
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
            className="placard-canvas"
            style={{ aspectRatio: `${Math.max(1, placard.width)} / ${Math.max(1, altoUtil)}` }}
            onPointerMove={moveDraggedPiece}
            onPointerUp={stopDrag}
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

        <PlacardRender3D
          placard={mueble}
          rotation={renderRotation}
          zoom={renderZoom}
          setZoom={setRenderZoom}
          onPointerDown={startRenderDrag}
          onPointerMove={moveRenderDrag}
          onPointerUp={stopDrag}
          onPointerLeave={stopDrag}
        />

        <aside className="selection-toolbar card">
          <strong>{selected ? selected.label : selectedSpace ? "Espacio seleccionado" : "Sin seleccion"}</strong>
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
        </aside>
      </section>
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
  window.alert(`No se puede agregar ${item}: no hay espacio suficiente en esa celda sin superponer piezas.`);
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
  const leftWidth = xWidth * ratio;
  const rightWidth = xWidth - leftWidth;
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
      xStart: xStart + leftWidth,
      xWidth: rightWidth,
      leftPercent: ((xStart + leftWidth) / cellWidth) * 100,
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
  const points = [
    { key: "techo", y: top, label: "techo" },
    { key: "piso", y: bottom, label: "piso" }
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
    .forEach(piece => points.push({ key: piece.id, y: Number(piece.y || 0), label: "botinero" }));
  cell.pulloutShelves
    .filter(piece => pieceOverlapsHorizontalSpace(piece, horizontalSpace, cell))
    .forEach(piece => points.push({ key: piece.id, y: Number(piece.y || 0), label: "extraible" }));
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
      points.push({ key: `${piece.id}-row-${i}`, y: Number(piece.yTop || 0) + (height / rows) * i, label: "estante ordenador" });
    }
  });
  return points
    .filter(point => Number.isFinite(point.y) && point.y >= top && point.y <= bottom)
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
  const isFloating = Number(drawer.y || 0) + Number(drawer.height || 0) < Number(placard.height || 0) - BOARD_THICKNESS - 2;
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

function PlacardRender3D({ placard, rotation, zoom, setZoom, onPointerDown, onPointerMove, onPointerUp, onPointerLeave }) {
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
      if (Number(drawer.y || 0) + Number(drawer.height || 0) < height - BOARD_THICKNESS - 2) {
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
      className="placard-render-card card"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerLeave}
    >
      <div className="render-title">
        <strong>Render 3D</strong>
        <div className="render-actions">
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

function MeasuredChecklist({ number, title, text, labels, values, onChange }) {
  return (
    <section className="card form-section-block">
      <SectionHead number={number} title={title} text={text} />
      <div className="measure-grid">
        {Object.entries(labels).map(([key, label]) => (
          <article className={values[key]?.active ? "measure-card active" : "measure-card"} key={key}>
            <label className="check-option">
              <input type="checkbox" checked={Boolean(values[key]?.active)} onChange={event => onChange(key, { active: event.target.checked })} />
              {label}
            </label>
            <textarea value={values[key]?.measurements || ""} onChange={event => onChange(key, { measurements: event.target.value })} placeholder="Medidas, altura, distancia desde pared, observaciones..." />
          </article>
        ))}
      </div>
    </section>
  );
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
