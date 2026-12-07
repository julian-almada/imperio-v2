import { calculateFurniturePieces } from "../engine/pieceEngine.js";
import { calculateHardware } from "../engine/hardwareEngine.js";
import { calculateInventoryNeeds } from "../engine/inventoryEngine.js";

export function renderApp(project) {
  const pieces = calculateFurniturePieces(project);
  const hardware = calculateHardware(project);
  const inventory = calculateInventoryNeeds(project, pieces, hardware);

  return `
    <header class="app-header">
      <div>
        <span class="eyebrow">Imperio Muebles System V2</span>
        <h1>Planificacion completa de muebles</h1>
        <p>Ambientes, conjuntos, colores por visibilidad, materiales, inventario y produccion en un solo flujo.</p>
      </div>
      <div class="header-actions">
        <button data-action="save">Guardar local</button>
        <button data-action="reset" class="secondary">Reset demo</button>
      </div>
    </header>

    <main class="layout">
      <section class="panel">
        <div class="section-title">
          <span>01</span>
          <h2>Proyecto</h2>
        </div>
        <label>Nombre del proyecto
          <input data-field="project.name" value="${escapeHtml(project.name)}">
        </label>
        <label>Cliente
          <input data-field="project.client" value="${escapeHtml(project.client)}" placeholder="Nombre del cliente">
        </label>
        <div class="grid-3">
          <label>Interior
            <input data-field="colorPlan.interior" value="${escapeHtml(project.colorPlan.interior)}">
          </label>
          <label>Exterior visto
            <input data-field="colorPlan.exterior" value="${escapeHtml(project.colorPlan.exterior)}">
          </label>
          <label>Frentes
            <input data-field="colorPlan.front" value="${escapeHtml(project.colorPlan.front)}">
          </label>
        </div>
      </section>

      ${project.rooms.map(room => renderRoom(room)).join("")}

      <section class="panel wide">
        <div class="section-title">
          <span>03</span>
          <h2>Piezas calculadas por color real</h2>
        </div>
        ${renderPiecesTable(pieces)}
      </section>

      <section class="panel">
        <div class="section-title">
          <span>04</span>
          <h2>Herrajes</h2>
        </div>
        ${renderHardware(hardware)}
      </section>

      <section class="panel">
        <div class="section-title">
          <span>05</span>
          <h2>Inventario y compras</h2>
        </div>
        ${renderInventory(inventory)}
      </section>
    </main>
  `;
}

function renderRoom(room) {
  return `
    <section class="panel wide">
      <div class="section-title">
        <span>02</span>
        <h2>${escapeHtml(room.name)}</h2>
      </div>
      <div class="groups">
        ${room.groups.map(renderGroup).join("")}
      </div>
      <button data-action="add-wall-cabinets" class="secondary">Agregar tramo de alacenas</button>
    </section>
  `;
}

function renderGroup(group) {
  return `
    <article class="group-card">
      <div class="group-head">
        <div>
          <strong>${escapeHtml(group.name)}</strong>
          <span>${group.modules.length} modulo(s) ${group.separated ? "separados" : "pegados"}</span>
        </div>
        <div class="switches">
          <label><input type="checkbox" data-group="${group.id}" data-prop="leftAgainstWall" ${group.leftAgainstWall ? "checked" : ""}> Izq pared</label>
          <label><input type="checkbox" data-group="${group.id}" data-prop="rightAgainstWall" ${group.rightAgainstWall ? "checked" : ""}> Der pared</label>
        </div>
      </div>
      <div class="visual-row">
        ${group.modules.map((module, index) => renderModule(module, group, index)).join("")}
      </div>
    </article>
  `;
}

function renderModule(module, group, index) {
  const leftVisible = index === 0 && !group.leftAgainstWall;
  const rightVisible = index === group.modules.length - 1 && !group.rightAgainstWall;
  return `
    <div class="module-card">
      <div class="module-box">
        <span class="side ${leftVisible ? "visible" : ""}"></span>
        <span class="front"></span>
        <span class="side ${rightVisible ? "visible" : ""}"></span>
      </div>
      <strong>${escapeHtml(module.type)}</strong>
      <span>${module.width} x ${module.height} x ${module.depth}</span>
      <div class="module-inputs">
        <input type="number" data-module="${module.id}" data-prop="width" value="${module.width}" title="Ancho">
        <input type="number" data-module="${module.id}" data-prop="height" value="${module.height}" title="Alto">
        <input type="number" data-module="${module.id}" data-prop="depth" value="${module.depth}" title="Prof">
      </div>
    </div>
  `;
}

function renderPiecesTable(pieces) {
  return `
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Pieza</th>
            <th>Medida</th>
            <th>Color</th>
            <th>Motivo</th>
            <th>Cant.</th>
          </tr>
        </thead>
        <tbody>
          ${pieces.map(piece => `
            <tr>
              <td>${escapeHtml(piece.item)}</td>
              <td>${piece.length} x ${piece.width}</td>
              <td>${escapeHtml(piece.color)}</td>
              <td>${escapeHtml(piece.colorReason)}</td>
              <td>${piece.quantity}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderHardware(hardware) {
  return `
    <div class="list">
      ${hardware.map(item => `
        <div class="list-row">
          <span>${escapeHtml(item.item)}</span>
          <strong>${item.quantity}</strong>
        </div>
      `).join("")}
    </div>
  `;
}

function renderInventory(inventory) {
  return `
    <div class="list">
      ${inventory.map(item => `
        <div class="list-row ${item.status !== "ok" ? "warning" : ""}">
          <div>
            <span>${escapeHtml(item.item)}</span>
            <small>Necesario: ${item.required} ${item.unit} / Stock: ${item.available}</small>
          </div>
          <strong>${item.status}</strong>
        </div>
      `).join("")}
    </div>
  `;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
