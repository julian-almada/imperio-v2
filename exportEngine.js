import { materialKey } from "./priceEngine.js";
import { cutDimension } from "./cutDimensions.js";
import ottimoTemplate from "./ottimoTemplate.generated.js";

const OTTIMO_ROWS_PER_SHEET = 16;

export async function createProjectPackageBlob({ form, materials, optimization, budget, plans, renderedPlanSvgs = [], aiClientImage = null, surveyPhotos = {} }) {
  const files = {};
  const projectNumber = formatProjectNumber(form?.projectNumber || getStoredProjectNumber());
  const baseName = `proyecto-${projectNumber}`;
  const exportMaterials = withExportGrain(materials, optimization);
  const allBoardPieces = [...exportMaterials.pieces, ...exportMaterials.backs];

  files[`${baseName}/proyecto.json`] = JSON.stringify(projectJsonPayload({ projectNumber, form, materials, optimization, budget, plans, surveyPhotos }), null, 2);

  const planPages = renderedPlanSvgs.length ? renderedPlanSvgs : (plans || []).map((plan, index) => ({
    fileName: `${String(index + 1).padStart(2, "0")}-${safeFileName(plan.title)}.svg`,
    svg: planToSvg(plan, projectNumber)
  }));

  files[`${baseName}/pdf/01-datos-generales-del-proyecto.pdf`] = await svgsToPdf(buildGeneralProjectSvgs({ form, projectNumber, materials }));
  files[`${baseName}/pdf/02-planos-del-mueble.pdf`] = await svgsToPdf(planPages.map(page => page.svg), 2);
  files[`${baseName}/pdf/03-optimizacion-de-placas.pdf`] = await svgsToPdf(buildOptimizationSvgs({ optimization, projectNumber }));
  files[`${baseName}/pdf/04-lista-de-piezas.pdf`] = await svgsToPdf(buildPieceListSvgs({ materials: exportMaterials, projectNumber }));
  files[`${baseName}/pdf/05-presupuesto.pdf`] = await svgsToPdf(buildBudgetSvgs({ budget, projectNumber }));

  const plateOrderGroups = groupPiecesByMaterial(exportMaterials.pieces);
  const plateOrders = (plateOrderGroups.length ? plateOrderGroups : [{ material: "Blanco - Aglomerado 18mm", items: [] }]).flatMap(group => {
    const items = groupOrderPieces(group.items);
    return Array.from({ length: Math.max(1, Math.ceil(items.length / OTTIMO_ROWS_PER_SHEET)) }, (_, page) => ({
      material: group.material,
      items: items.slice(page * OTTIMO_ROWS_PER_SHEET, (page + 1) * OTTIMO_ROWS_PER_SHEET)
    }));
  });
  plateOrders.forEach(({ material, items }, index) => {
    const suffix = `${String(index + 1).padStart(2, "0")}-${safeFileName(colorPvcName(material))}`;
    const name = plateOrders.length === 1 ? "pedido-de-placas-ottimo.xlsx" : `pedido-de-placas/pedido-de-placas-ottimo-${suffix}.xlsx`;
    files[`${baseName}/excel/${name}`] = ottimoOrderXlsx(items, material);
  });
  files[`${baseName}/excel/herrajes-y-accesorios.xlsx`] = hardwareOrderXlsx(materials?.hardware || [], budget, projectNumber);

  files[`${baseName}/maquinas/corte/piezas-corte.csv`] = machineCutCsv(allBoardPieces);
  files[`${baseName}/maquinas/corte/piezas-corte.xlsx`] = cutListXlsx(allBoardPieces, projectNumber);
  files[`${baseName}/maquinas/corte/piezas-corte.dxf`] = machineCutDxf(allBoardPieces);
  files[`${baseName}/maquinas/corte/piezas-corte.xml`] = cutListXml(allBoardPieces, projectNumber);
  files[`${baseName}/maquinas/cnc/procesos-cnc.csv`] = cncCsv(plans || []);
  files[`${baseName}/maquinas/cnc/procesos-cnc.dxf`] = cncDxf(plans || []);
  files[`${baseName}/maquinas/cnc/procesos-cnc.xml`] = cncXml(plans || []);

  files[`${baseName}/imagenes/vista-render-referencia.svg`] = buildProjectReferenceSvg({ form, projectNumber });
  files[`${baseName}/imagenes/prompt-imagen-ia.txt`] = buildAiImagePrompt({ form, projectNumber });
  if (aiClientImage?.dataUrl) {
    const imageFile = dataUrlToZipFile(aiClientImage.dataUrl);
    files[`${baseName}/imagenes/render-ia-cliente.${imageFile.extension}`] = imageFile.bytes;
    files[`${baseName}/imagenes/render-ia-cliente-info.txt`] = [
      `Imagen generada para el proyecto ${projectNumber}.`,
      `Fecha: ${aiClientImage.createdAt || new Date().toISOString()}`,
      "",
      "Uso sugerido: referencia visual para cliente. No reemplaza planos tecnicos ni medidas."
    ].join("\n");
  }

  files[`${baseName}/LEER.txt`] = [
    "Imperio Muebles System",
    `Paquete del proyecto ${projectNumber} exportado desde la app.`,
    "",
    "Estructura:",
    "- proyecto.json: archivo para volver a importar el proyecto.",
    "- pdf/: datos generales, planos, optimizacion, lista de piezas y presupuesto.",
    "- excel/: pedido de placas estilo OTTIMO y herrajes/accesorios.",
    "- maquinas/corte/: archivos base para seccionadora u optimizador externo.",
    "- maquinas/cnc/: archivos base de procesos y perforaciones.",
    "- imagenes/: vista de referencia, prompt e imagen IA si la API esta configurada.",
    "",
    "Nota: la imagen fotografica con IA es una referencia visual para cliente; los planos tecnicos mandan."
  ].join("\n");

  return createZip(files);
}

function projectDataRows(form = {}, projectNumber) {
  const client = form.client || {};
  const furniture = form.furniture || {};
  const activeType = form.selectedFurnitureType || furniture.type || "";
  const placard = form.selectedFurnitureType === "placard" ? form.placard || {} : {};
  return [
    ["Campo", "Valor"],
    ["Proyecto", projectNumber],
    ["Nombre del proyecto", form.projectName || ""],
    ["Cliente", [client.firstName, client.lastName].filter(Boolean).join(" ")],
    ["Telefono", client.phone || ""],
    ["Direccion", client.address || ""],
    ["Tipo de mueble", activeType],
    ["Alto", furniture.height || placard.height || ""],
    ["Ancho", furniture.width || placard.width || ""],
    ["Profundidad", furniture.depth || placard.depth || ""],
    ["Color", furniture.color || ""],
    ["Interior", furniture.interior || ""],
    ["Puertas", furniture.doors || placard.doors || ""],
    ["Tiradores", furniture.handles || placard.batienteHardware || ""],
    ["Detalle", furniture.details || ""],
    ["Observaciones", form.observations || ""]
  ];
}

function projectJsonPayload({ projectNumber, form, materials, optimization, budget, plans, surveyPhotos }) {
  return {
    schema: "imperio-v2-project-package",
    exportedAt: new Date().toISOString(),
    projectNumber,
    form,
    surveyPhotos,
    summary: {
      pieces18mm: materials?.totals?.pieces || 0,
      backs3mm: materials?.totals?.backs || 0,
      hardware: materials?.totals?.hardware || 0,
      edgeBandingMm: materials?.totals?.edgeBandingMm || 0,
      boards18mm: optimization?.pieces?.totalBoards || 0,
      boardsBacks: optimization?.backs?.totalBoards || 0,
      finalPrice: budget?.finalPrice || 0,
      plans: plans?.length || 0
    },
    materials,
    optimization,
    budget,
    plans
  };
}

function buildGeneralProjectSvgs({ form, projectNumber, materials }) {
  return reportSectionPages("Datos generales del proyecto", [
    { title: "Proyecto y cliente", rows: projectDataRows(form, projectNumber).slice(1) },
    { title: "Ambientes y medidas tomadas", rows: environmentRows(form).slice(1) },
    { title: "Instalaciones", rows: measuredGroupRows(form?.installations, "Instalacion").slice(1) },
    { title: "Obstaculos", rows: measuredGroupRows(form?.obstacles, "Obstaculo").slice(1) },
    { title: "Resumen tecnico", rows: technicalSummaryRows(form, materials).slice(1) }
  ], projectNumber);
}

function buildOptimizationSvgs({ optimization, projectNumber }) {
  return [
    ...rowsToReportPages("Optimizacion piezas 18mm", optimizationRows(optimization?.pieces, "Piezas 18mm"), projectNumber),
    ...(optimization?.pieces?.groups || []).flatMap(group => group.boards.map(board => boardCutSvg(group.color, board, projectNumber))),
    ...rowsToReportPages("Optimizacion fondos 3mm", optimizationRows(optimization?.backs, "Fondos 3mm"), projectNumber)
  ];
}

function boardCutSvg(color, board, projectNumber) {
  const scale = .235;
  const x = 36, y = 96;
  const pieces = board.placements.map((piece, index) => {
    const px = x + (piece.x + 15) * scale, py = y + (piece.y + 15) * scale;
    const w = piece.length * scale, h = piece.width * scale;
    const label = w >= 62 ? `${index + 1} · ${piece.length} × ${piece.width}` : String(index + 1);
    return `<rect x="${px}" y="${py}" width="${w}" height="${h}" fill="#edf1ee" stroke="#222" stroke-width=".65"/>
      ${w >= 12 && h >= 9 ? `<text x="${px + 2}" y="${py + 7}" font-size="6">${escapeXml(label)}</text>` : ""}`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="570" viewBox="0 0 720 570">
    <rect width="720" height="570" fill="#fff"/>
    <text x="36" y="40" font-size="18">Plano de corte - placa ${board.number}</text>
    <text x="36" y="66" font-size="11">${escapeXml(color)} · Proyecto ${projectNumber} · 2730 × 1830 mm</text>
    <rect x="${x}" y="${y}" width="${2730 * scale}" height="${1830 * scale}" fill="#fff" stroke="#111"/>
    ${pieces}
    <text x="36" y="550" font-size="9">Distribucion orientativa. Confirmar escuadrado y ancho de sierra antes de cortar.</text>
  </svg>`;
}

function buildPieceListSvgs({ materials, projectNumber }) {
  return [
    ...rowsToReportPages("Lista de piezas melamina 18mm", melamineOrderRows(materials?.pieces || []), projectNumber),
    ...rowsToReportPages("Lista de fondos 3mm", materialRows(groupOrderPieces(materials?.backs || [])), projectNumber),
    ...rowsToReportPages("Lista de filo / tapacanto", materialRows(materials?.edgeBanding || []), projectNumber),
    ...rowsToReportPages("Lista de herrajes e insumos", hardwareRows(materials?.hardware || []), projectNumber)
  ];
}

function buildBudgetSvgs({ budget, projectNumber }) {
  return rowsToReportPages("Presupuesto", budgetRows(budget), projectNumber);
}

function environmentRows(form = {}) {
  const environments = form.environments?.length ? form.environments : [];
  return [
    ["Ambiente", "Tipo", "Alto total", "Ancho total", "Prof. disponible", "Nivel piso", "Fotos"],
    ...environments.map((environment, index) => [
      environment.name || `Ambiente ${index + 1}`,
      environment.type || "",
      environment.totalHeight || "",
      environment.totalWidth || "",
      environment.availableDepth || "",
      environment.floorLevel || "",
      environment.photos?.length || 0
    ])
  ];
}

function measuredGroupRows(group = {}, label = "Item") {
  const entries = Object.entries(group || {});
  return [
    [label, "Activo", "Medidas / datos a tener en cuenta"],
    ...entries.map(([key, value]) => [
      humanizeKey(key),
      value?.active ? "SI" : "NO",
      value?.measurements || ""
    ])
  ];
}

function technicalSummaryRows(form = {}, materials = {}) {
  const placard = form.placard || {};
  return [
    ["Campo", "Valor"],
    ["Mueble activo", form.selectedFurnitureType || ""],
    ...(form.selectedFurnitureType === "placard" ? [
      ["Celdas", placard.cells?.length || ""],
      ["Banquina", placard.banquina ? "SI" : "NO"],
      ["Ajuste", placard.ajuste ? "SI" : "NO"]
    ] : []),
    ["Piezas melamina 18mm", materials?.totals?.pieces || 0],
    ["Fondos 3mm", materials?.totals?.backs || 0],
    ["Herrajes / insumos", materials?.totals?.hardware || 0],
    ["Filo total", `${Math.round(Number(materials?.totals?.edgeBandingMm || 0) / 10) / 100} m`]
  ];
}

function humanizeKey(value) {
  return String(value || "")
    .replace(/([A-Z])/g, " $1")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^./, char => char.toUpperCase());
}

function materialsToCsv(items) {
  return rowsToCsv([
    ["Item", "Largo", "Ancho", "Cantidad", "Color", "Unidad"],
    ...items.map(item => [
      item.item || "",
      item.length ?? "",
      item.width ?? "",
      item.quantity ?? "",
      item.color || "",
      item.unit || "u"
    ])
  ]);
}

function melamineOrderCsv(items) {
  return rowsToCsv([
    ["Pieza", "Cantidad", "Largo", "Ancho", "Color / material", "Filo", "Veta", "Observaciones"],
    ...groupOrderPieces(items)
      .filter(item => isNumber(item.length) && isNumber(item.width))
      .map(item => [
        item.item || "",
        item.quantity ?? 1,
        Math.round(Number(item.length || 0)),
        Math.round(Number(item.width || 0)),
        item.color || "Blanco - Aglomerado 18mm",
        edgeBandingDescription(item),
        grainAxis(item),
        item.note || ""
      ])
  ]);
}

function edgeBandingDescription(item) {
  const name = String(item.item || "").toLowerCase();
  if (/fondo|chapadur/.test(name)) return "";
  if (/piso|techo/.test(name)) return "4 lados";
  if (/puerta|frente|tapa/.test(name)) return "4 lados";
  if (/lateral caj/.test(name)) return "2 largos + 1 corto";
  if (/trasera caj/.test(name)) return "2 largos";
  if (/lateral terminal/.test(name)) return "2 largos";
  if (/banquina|ajuste/.test(name)) return "2 cortos";
  if (/estante/.test(name) && !/extraible|botinero/.test(name)) return "1 largo";
  if (/extraible|botinero/.test(name)) return "4 lados";
  if (/lateral interno|lateral divisor|lateral ordenador/.test(name)) return "1 largo";
  return "";
}

function groupPiecesByMaterial(items = []) {
  const groups = new Map();
  groupOrderPieces(items)
    .filter(item => isNumber(item.length) && isNumber(item.width))
    .forEach(item => {
      const color = item.color || "Blanco - Aglomerado 18mm";
      const thickness = Number(item.thickness) || 18;
      const material = thickness === 18 ? color : `${color} · ${thickness} mm`;
      const key = `${color.trim().toLowerCase()}|${thickness}`;
      if (!groups.has(key)) groups.set(key, { material, items: [] });
      groups.get(key).items.push(item);
    });
  return [...groups.values()];
}

export function groupOrderPieces(items = []) {
  const groups = new Map();
  items
    .filter(item => isNumber(item.length) && isNumber(item.width))
    .forEach(item => {
      const edge = edgeCodesForItem(item);
      const label = orderPieceLabel(item.item);
      const key = [
        label,
        Number(item.length),
        Number(item.width),
        item.color || "Blanco - Aglomerado 18mm",
        Number(item.thickness) || 18,
        grainAxis(item),
        edge.join("|"),
        item.frontEdgeColor || "",
        item.bottomEdgeColor || ""
      ].join("::").toLowerCase();
      const quantity = Math.max(1, Math.ceil(Number(item.quantity || 1)));
      const existing = groups.get(key);
      if (existing) {
        existing.quantity += quantity;
        return;
      }
      groups.set(key, {
        ...item,
        item: label,
        length: Number(item.length),
        width: Number(item.width),
        quantity
      });
    });
  return [...groups.values()];
}

function orderPieceLabel(item = "") {
  const text = String(item || "Pieza").trim();
  const lower = text.toLowerCase();
  if (lower === "piso" || lower === "techo") return "Piso / Techo";
  if (lower.startsWith("lateral terminal")) return "Lateral terminal";
  if (lower.startsWith("puerta batiente")) return "Puerta batiente";
  return text
    .replace(/\s+(izquierdo|izquierda|derecho|derecha|izq\.?|der\.?)$/i, "")
    .replace(/\s+-?\s*lado\s+[ab]$/i, "")
    .trim() || "Pieza";
}

function colorPvcName(material = "") {
  const clean = String(material || "Blanco")
    .replace(/\b(aglomerado|mdf|melamina|placa)\b/gi, "")
    .replace(/\b\d+(?:[,.]\d+)?\s*mm\b/gi, "")
    .replace(/[-–—_/]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return clean || "Blanco";
}

function hardwareToCsv(items) {
  return rowsToCsv([
    ["Codigo", "Herraje / insumo", "Medida", "Cantidad", "Unidad"],
    ...items.map(item => [
      "",
      item.item || "",
      item.length ?? "",
      item.quantity ?? "",
      item.unit || "u"
    ])
  ]);
}

function ottimoOrderXlsx(items, materialColor) {
  const values = new Map([["B1", "Julián Almada"], ["B2", materialColor], ["B3", colorPvcName(materialColor)]]);
  items.forEach((item, index) => {
    const description = (item.item || "Pieza") +
      (item.frontEdgeColor && item.frontEdgeColor !== item.color ? ` (canto frontal: ${colorPvcName(item.frontEdgeColor)})` : "") +
      (item.bottomEdgeColor && item.bottomEdgeColor !== item.color ? ` (canto inferior: ${colorPvcName(item.bottomEdgeColor)})` : "");
    const row = [index + 1, description, Number(item.length), Number(item.width),
      Math.max(1, Math.ceil(Number(item.quantity || 1))), "", grainAxis(item) ? 1 : "", 0, 0,
      ...edgeCodesForItem(item).map(code => code ? "BCO22" : "")];
    row.forEach((value, column) => {
      if (value !== "") values.set(`${String.fromCharCode(65 + column)}${index + 6}`, value);
    });
  });
  const parts = Object.fromEntries(Object.entries(ottimoTemplate).map(([name, data]) => [
    name, Uint8Array.from(atob(data), char => char.charCodeAt(0))
  ]));
  const sheet = "xl/worksheets/sheet1.xml";
  parts[sheet] = new TextDecoder().decode(parts[sheet]).replace(/<c r="([A-M]\d+)" s="(\d+)"\/>/g, (cell, address, style) => {
    if (!values.has(address)) return cell;
    const value = values.get(address);
    values.delete(address);
    return typeof value === "number" ? `<c r="${address}" s="${style}"><v>${value}</v></c>`
      : `<c r="${address}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
  });
  if (values.size) throw new Error("La plantilla OTTIMO no contiene todas las celdas requeridas.");
  return createZipBytes(parts);
}

function hardwareOrderXlsx(items = [], budget = {}, projectNumber) {
  const budgetRowsByKey = new Map((budget.rows || []).filter(row => row.item).map(row => [materialKey(row.item), row]));
  const rows = [
    ["Proyecto", projectNumber, "", "", "", "", "", "", "", "", ""],
    ["Codigo", "Herraje / accesorio", "Medida", "Cantidad necesaria", "Cantidad compra", "Unidad compra", "Unidades por paquete", "Unidades compradas", "Sobrantes", "Precio por unidad de compra", "Subtotal"],
    ...items.map(item => {
      const priced = budgetRowsByKey.get(materialKey(item));
      return [
        priced?.product?.codigo || "",
        item.item || "",
        item.length ?? "",
        priced?.quantityNeeded ?? item.quantity ?? "",
        priced?.product ? priced.quantityBuy : "",
        priced?.product ? priced.purchaseUnit || "unidad" : "",
        priced?.unitsPerPackage ?? "",
        priced?.purchasedUnits ?? (priced?.product ? priced.quantityBuy : ""),
        priced?.surplusUnits ?? "",
        priced?.product ? priced.unitPrice : "",
        priced?.product ? priced.subtotal : ""
      ];
    })
  ];

  return xlsxFromRows("Herrajes", rows, {
    merges: ["B1:K1"],
    widths: [16, 34, 14, 18, 16, 16, 22, 21, 14, 27, 16],
    headerRows: [1, 2]
  });
}

function cutListXlsx(items = [], projectNumber) {
  const rows = [
    ["Proyecto", projectNumber, "", "", "", ""],
    ["Etiqueta", "Largo", "Ancho", "Cantidad", "Material", "Veta"],
    ...groupOrderPieces(items)
      .filter(item => isNumber(item.length) && isNumber(item.width))
      .map(item => [
        item.item || "",
        Number(item.length),
        Number(item.width),
        item.quantity || 1,
        item.color || "",
        grainAxis(item)
      ])
  ];
  return xlsxFromRows("Corte", rows, {
    merges: ["B1:F1"],
    widths: [34, 12, 12, 12, 34, 12],
    headerRows: [1, 2]
  });
}

function edgeCodesForItem(item) {
  const description = edgeBandingDescription(item).toLowerCase();
  if (item.bottomEdgeColor) return ["BCO 22", "BCO 22", "", ""];
  if (!description) return ["", "", "", ""];
  if (description.includes("4 lados")) return ["BCO 22", "BCO 22", "BCO 22", "BCO 22"];
  if (description.includes("2 largos")) return ["", "BCO 22", "", "BCO 22"];
  if (description.includes("1 largo")) return ["", "BCO 22", "", ""];
  if (description.includes("2 cortos")) return ["BCO 22", "", "BCO 22", ""];
  return ["", "", "", ""];
}

function xlsxFromRows(sheetName, rows, options = {}) {
  const files = {
    "[Content_Types].xml": contentTypesXml(),
    "_rels/.rels": rootRelsXml(),
    "xl/workbook.xml": workbookXml(sheetName),
    "xl/_rels/workbook.xml.rels": workbookRelsXml(),
    "xl/styles.xml": workbookStylesXml(),
    "xl/worksheets/sheet1.xml": worksheetXml(rows, options)
  };
  return createZipBytes(files);
}

function worksheetXml(rows, options = {}) {
  const maxColumns = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const dimension = `A1:${columnName(maxColumns)}${Math.max(1, rows.length)}`;
  const colXml = options.widths?.length
    ? `<cols>${options.widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join("")}</cols>`
    : "";
  const rowsXml = rows.map((row, rowIndex) => {
    const rowNumber = rowIndex + 1;
    const style = options.headerRows?.includes(rowNumber) ? 1 : 0;
    const cells = Array.from({ length: maxColumns }, (_, colIndex) => cellXml(row[colIndex], rowNumber, colIndex + 1, style)).join("");
    return `<row r="${rowNumber}">${cells}</row>`;
  }).join("");
  const merges = options.merges?.length ? `<mergeCells count="${options.merges.length}">${options.merges.map(ref => `<mergeCell ref="${ref}"/>`).join("")}</mergeCells>` : "";

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <dimension ref="${dimension}"/>
  ${colXml}
  <sheetData>${rowsXml}</sheetData>
  ${merges}
</worksheet>`;
}

function cellXml(value, rowNumber, colNumber, style = 0) {
  const ref = `${columnName(colNumber)}${rowNumber}`;
  const styleAttr = style ? ` s="${style}"` : "";
  if (value === null || value === undefined || value === "") return `<c r="${ref}"${styleAttr}/>`;
  if (typeof value === "number" && Number.isFinite(value)) return `<c r="${ref}"${styleAttr}><v>${value}</v></c>`;
  return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t>${escapeXml(value)}</t></is></c>`;
}

function columnName(index) {
  let name = "";
  let value = index;
  while (value > 0) {
    const mod = (value - 1) % 26;
    name = String.fromCharCode(65 + mod) + name;
    value = Math.floor((value - mod) / 26);
  }
  return name || "A";
}

function contentTypesXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;
}

function rootRelsXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;
}

function workbookXml(sheetName) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="${escapeXml(safeSheetName(sheetName))}" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;
}

function workbookRelsXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;
}

function workbookStylesXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font></fonts>
  <fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD9E6E2"/><bgColor indexed="64"/></patternFill></fill></fills>
  <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="1" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs>
</styleSheet>`;
}

function safeSheetName(value) {
  return String(value || "Hoja1").replace(/[:\\/?*\[\]]/g, " ").slice(0, 31) || "Hoja1";
}

function budgetToCsv(budget = {}) {
  return rowsToCsv([
    ["Item", "Producto elegido", "Cantidad necesaria", "Cantidad compra", "Precio unitario", "Subtotal"],
    ...(budget.rows || []).map(row => [
      row.item?.item || "",
      row.product ? `${row.product.codigo} - ${row.product.descripcion}` : "Sin producto",
      row.quantityNeeded ?? "",
      row.quantityBuy ?? "",
      row.unitPrice ?? "",
      row.subtotal ?? ""
    ]),
    [],
    ["Total materiales", "", "", "", "", budget.totalMaterials || 0],
    ["Mano de obra", "", "", "", "", budget.labor || 0],
    ["Subtotal", "", "", "", "", budget.subtotal || 0],
    ["Recargo final", "", "", "", "", budget.finalCharge || 0],
    ["Precio final", "", "", "", "", budget.finalPrice || 0]
  ]);
}

function optimizationToCsv(data, title) {
  const rows = [["Grupo", "Placa", "Item", "Largo", "Ancho", "X", "Y", "Rotada"]];
  (data?.groups || []).forEach(group => {
    (group.boards || []).forEach((board, boardIndex) => {
      (board.placements || board.pieces || []).forEach(piece => {
        rows.push([
          `${title} - ${group.color || "-"}`,
          boardIndex + 1,
          piece.item || "",
          piece.length || "",
          piece.width || "",
          piece.x || 0,
          piece.y || 0,
          piece.rotated ? "SI" : "NO"
        ]);
      });
    });
  });
  return rowsToCsv(rows);
}

function machineCutCsv(items) {
  return rowsToCsv([
    ["Etiqueta", "Largo", "Ancho", "Cantidad", "Material", "Veta"],
    ...items
      .filter(item => isNumber(item.length) && isNumber(item.width))
      .map(item => [item.item || "", item.length, item.width, item.quantity || 1, item.color || "", grainAxis(item)])
  ]);
}

function machineCutDxf(items) {
  const lines = ["0", "SECTION", "2", "ENTITIES"];
  let offsetX = 0;
  items.filter(item => isNumber(item.length) && isNumber(item.width)).forEach(item => {
    const qty = Math.max(1, Number(item.quantity || 1));
    for (let index = 0; index < qty; index++) {
      const length = Number(item.length);
      const width = Number(item.width);
      addDxfRect(lines, offsetX, 0, length, width, item.item || "Pieza");
      offsetX += length + 40;
    }
  });
  lines.push("0", "ENDSEC", "0", "EOF");
  return lines.join("\n");
}

function cutListXml(items, projectNumber) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<imperio-corte proyecto="${escapeXml(projectNumber)}">`,
    ...items
      .filter(item => isNumber(item.length) && isNumber(item.width))
      .map(item => `  <pieza etiqueta="${escapeXml(item.item || "Pieza")}" largo="${Number(item.length)}" ancho="${Number(item.width)}" cantidad="${Math.max(1, Math.ceil(Number(item.quantity || 1)))}" material="${escapeXml(item.color || "")}" veta="${grainAxis(item).toLowerCase()}" />`),
    "</imperio-corte>"
  ].join("\n");
}

function addDxfRect(lines, x, y, width, height, label) {
  const points = [[x, y], [x + width, y], [x + width, y + height], [x, y + height], [x, y]];
  for (let index = 0; index < points.length - 1; index++) {
    lines.push("0", "LINE", "8", "PIEZAS", "10", points[index][0], "20", points[index][1], "11", points[index + 1][0], "21", points[index + 1][1]);
  }
  lines.push("0", "TEXT", "8", "ETIQUETAS", "10", x + 10, "20", y + 20, "40", 20, "1", label);
}

function cncCsv(plans) {
  const rows = [["Pieza", "Operacion", "X", "Y", "Diametro", "Etiqueta"]];
  (plans || []).forEach(plan => {
    (plan.operations || []).forEach(operation => {
      rows.push([
        plan.title || "",
        operation.type || "operacion",
        cncOperationX(plan, operation),
        operation.y || 0,
        operation.diameter || "",
        operation.label || ""
      ]);
    });
  });
  return rowsToCsv(rows);
}

function cncOperationX(plan, operation) {
  const x = Number(operation.x || 0);
  if (plan.cabinetMount?.swing === "left") return Number(plan.width) - x;
  return plan.hingeCount && plan.doorSwing === "left" ? Number(plan.length) - x : x;
}

function cncDxf(plans) {
  const lines = ["0", "SECTION", "2", "ENTITIES"];
  let offsetX = 0;
  (plans || []).forEach(plan => {
    const length = Number((plan.cabinetMount ? plan.width : plan.length) || 0);
    const width = Number((plan.cabinetMount ? plan.length : plan.width) || 0);
    if (!length || !width) return;
    addDxfRect(lines, offsetX, 0, length, width, plan.title || "Pieza");
    (plan.operations || []).forEach(operation => {
      const radius = Math.max(1, Number(operation.diameter || 5) / 2);
      lines.push("0", "CIRCLE", "8", "PERFORACIONES", "10", offsetX + cncOperationX(plan, operation), "20", Number(operation.y || 0), "40", radius);
    });
    offsetX += length + 60;
  });
  lines.push("0", "ENDSEC", "0", "EOF");
  return lines.join("\n");
}

function cncXml(plans) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    "<imperio-cnc>",
    ...plans.map(plan => [
      `  <pieza nombre="${escapeXml(plan.title)}" largo="${plan.length}" ancho="${plan.width}" espesor="${plan.thickness || ""}">`,
      ...(plan.operations || []).map(operation => `    <operacion tipo="${escapeXml(operation.type || "operacion")}" x="${cncOperationX(plan, operation)}" y="${operation.y || 0}" diametro="${operation.diameter || ""}" etiqueta="${escapeXml(operation.label || "")}" />`),
      "  </pieza>"
    ].join("\n")),
    "</imperio-cnc>"
  ].join("\n");
}

export function buildProjectReferenceSvg({ form = {}, projectNumber }) {
  if (form.selectedFurnitureType !== "placard") {
    const furniture = form.furniture || {};
    const layout = form.kitchenLayout || {};
    const modules = Array.isArray(layout.modules) ? layout.modules : [];
    const groups = modules.length ? [...new Set(modules.map(module => module.wallId || "principal"))].map(id => {
      const items = modules.filter(module => (module.wallId || "principal") === id);
      return {
        id, items,
        width: Math.max(1, ...items.map(item => Number(item.x || 0) + Number(item.width || 1))),
        height: Math.max(1, ...items.map(item => Number(item.y || 0) + Number(item.height || 1)))
      };
    }) : [{ id: "", items: [{ ...furniture, name: furniture.type }], width: Number(furniture.width) || 600, height: Number(furniture.height) || 720 }];
    const title = escapeXml(form.projectName || (form.selectedFurnitureType === "cocina" ? "Cocina" : furniture.type || form.selectedFurnitureType || "Proyecto"));
    const rows = groups.map(({ id, items, width, height }, index) => {
      const scale = Math.min(780 / width, 270 / height);
      const top = 90 + index * 340;
      const label = { principal: "Pared principal", lateral: "Pared lateral", island: "Isla" }[id] || "";
      return `<text x="60" y="${top - 10}" font-family="Arial" font-size="18">${label}</text>` + items.map(item => {
        const x = 60 + Number(item.x || 0) * scale;
        const y = top + Number(item.y || 0) * scale;
        const w = (Number(item.width) || width) * scale;
        const h = (Number(item.height) || height) * scale;
        return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#dbe9e5" stroke="#1d403b" stroke-width="2"/><text x="${x + 5}" y="${y + Math.min(20, h / 2)}" font-family="Arial" font-size="12">${escapeXml(item.name || item.type || "")}</text>`;
      }).join("");
    }).join("");
    return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="${100 + groups.length * 340}"><rect width="100%" height="100%" fill="#f5f5f2"/><text x="60" y="42" font-family="Arial" font-size="25">${title} · ${escapeXml(projectNumber)}</text>${rows}</svg>`;
  }
  const placard = form.placard || {};
  const cells = placard.cells?.length ? placard.cells : [{ width: 1 }, { width: 1 }];
  const width = 900;
  const height = 620;
  const margin = 90;
  const boxW = width - margin * 2;
  const boxH = 360;
  const y = 120;
  const total = cells.reduce((sum, cell) => sum + Number(cell.width || 1), 0) || cells.length;
  let x = margin;
  const cellSvg = cells.map((cell, index) => {
    const cellW = boxW * (Number(cell.width || 1) / total);
    const parts = [
      `<rect x="${x}" y="${y}" width="${cellW}" height="${boxH}" fill="#f5f5f2" stroke="#1d403b" stroke-width="4"/>`,
      `<rect x="${x + 8}" y="${y + 8}" width="${cellW - 16}" height="70" fill="#dbe9e5" stroke="#176f66" stroke-width="2"/>`,
      `<text x="${x + cellW / 2}" y="${y + boxH + 34}" font-family="Arial" font-size="18" text-anchor="middle">Celda ${index + 1}</text>`
    ];
    x += cellW;
    return parts.join("");
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="#adaba6"/>
  <text x="${width / 2}" y="58" font-family="Arial" font-size="34" font-weight="700" text-anchor="middle">Imperio Muebles - Proyecto ${escapeXml(projectNumber)}</text>
  <g filter="drop-shadow(0 18px 28px rgba(0,0,0,.22))">${cellSvg}</g>
  <text x="${width / 2}" y="${height - 58}" font-family="Arial" font-size="18" text-anchor="middle">Vista de referencia para generar imagen IA</text>
</svg>`;
}

export function buildAiImagePrompt({ form = {}, projectNumber }) {
  const furniture = form.furniture || {};
  const placard = form.selectedFurnitureType === "placard" ? form.placard || {} : {};
  const type = form.selectedFurnitureType || furniture.type || "mueble";
  return [
    `Generar una imagen fotorealista para Imperio Muebles del proyecto ${projectNumber}.`,
    `Tipo de mueble: ${type}.`,
    `Medidas aproximadas: alto ${furniture.height || placard.height || ""} mm, ancho ${furniture.width || placard.width || ""} mm, profundidad ${furniture.depth || placard.depth || ""} mm.`,
    `Color exterior: ${furniture.color || "blanco"}. Interior: ${furniture.interior || "blanco"}.`,
    `Puertas: ${furniture.doors || placard.doors || "segun proyecto"}. Tiradores: ${furniture.handles || placard.batienteHardware || "segun proyecto"}.`,
    "Estilo: foto realista de mueble terminado, buena iluminacion, fondo neutro de taller/showroom, sin texto agregado, sin personas."
  ].join("\n");
}

function dataUrlToZipFile(dataUrl) {
  const match = String(dataUrl || "").match(/^data:image\/([a-z0-9.+-]+);base64,(.+)$/i);
  if (!match) return { extension: "png", bytes: new Uint8Array() };
  const mime = match[1].toLowerCase();
  const extension = mime.includes("jpeg") || mime.includes("jpg") ? "jpg" : mime.includes("webp") ? "webp" : "png";
  return { extension, bytes: base64ToBytes(match[2]) };
}

function buildProjectReportSvgs({ form, projectNumber, materials, optimization, budget }) {
  const pages = [];
  pages.push(reportTableSvg("Datos del proyecto", projectDataRows(form, projectNumber), projectNumber));
  pages.push(...rowsToReportPages("Pedido de melamina", melamineOrderRows(materials?.pieces || []), projectNumber));
  pages.push(...rowsToReportPages("Fondos 3mm", materialRows(materials?.backs || []), projectNumber));
  pages.push(...rowsToReportPages("Herrajes e insumos", hardwareRows(materials?.hardware || []), projectNumber));
  pages.push(...rowsToReportPages("Filo / tapacanto", materialRows(materials?.edgeBanding || []), projectNumber));
  pages.push(...rowsToReportPages("Optimizacion piezas 18mm", optimizationRows(optimization?.pieces, "Piezas 18mm"), projectNumber));
  pages.push(...rowsToReportPages("Optimizacion fondos 3mm", optimizationRows(optimization?.backs, "Fondos 3mm"), projectNumber));
  pages.push(reportTableSvg("Presupuesto", budgetRows(budget), projectNumber));
  return pages;
}

function reportSectionPages(title, sections, projectNumber) {
  const width = 720;
  const height = 940;
  const margin = 42;
  const pageBottom = height - 54;
  const pages = [];
  let pageSections = [];
  let cursorY = 92;

  sections.forEach(section => {
    const rows = (section.rows || []).filter(row => row.some(value => String(value ?? "").trim()));
    const sectionHeight = 30 + Math.max(1, rows.length) * 17 + 12;
    if (pageSections.length && cursorY + sectionHeight > pageBottom) {
      pages.push(reportSectionsSvg(title, pageSections, projectNumber, width, height, margin));
      pageSections = [];
      cursorY = 92;
    }
    pageSections.push({ ...section, rows });
    cursorY += sectionHeight;
  });

  if (pageSections.length || !pages.length) {
    pages.push(reportSectionsSvg(title, pageSections, projectNumber, width, height, margin));
  }

  return pages;
}

function reportSectionsSvg(title, sections, projectNumber, width, height, margin) {
  let y = 96;
  const content = sections.map(section => {
    const rows = section.rows?.length ? section.rows : [["Sin datos cargados"]];
    const startY = y;
    y += 22;
    const rowMarkup = rows.map(row => {
      const line = Array.isArray(row) ? row.filter(value => String(value ?? "").trim()).join("  |  ") : row;
      const currentY = y;
      y += 17;
      return `<text x="${margin + 12}" y="${currentY}" font-size="10.5" font-weight="500">${escapeXml(truncateCell(line, 108))}</text>`;
    }).join("");
    y += 10;
    return `
      <g>
        <text x="${margin}" y="${startY}" font-size="13" font-weight="800">${escapeXml(section.title || "")}</text>
        <line x1="${margin}" y1="${startY + 7}" x2="${width - margin}" y2="${startY + 7}" stroke="#b8b8b8" stroke-width=".7"/>
        ${rowMarkup}
      </g>
    `;
  }).join("");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="#fff"/>
  <text x="${margin}" y="56" font-family="Arial" font-size="22" font-weight="800">${escapeXml(title)}</text>
  <text x="${width - margin}" y="56" font-family="Arial" font-size="10.5" text-anchor="end">Proyecto NA: ${projectNumber}</text>
  <g font-family="Arial" fill="#111">${content}</g>
</svg>`;
}

function rowsToReportPages(title, rows, projectNumber) {
  const header = rows[0] || [];
  const body = rows.slice(1);
  const pages = [];
  const chunkSize = 22;
  for (let index = 0; index < Math.max(1, Math.ceil(body.length / chunkSize)); index++) {
    pages.push(reportTableSvg(`${title}${body.length > chunkSize ? ` ${index + 1}` : ""}`, [header, ...body.slice(index * chunkSize, (index + 1) * chunkSize)], projectNumber));
  }
  return pages;
}

function reportTableSvg(title, rows, projectNumber) {
  const width = 720;
  const height = 940;
  const margin = 34;
  const titleY = 58;
  const rowHeight = Math.min(27, Math.max(18, Math.floor((height - 190) / Math.max(1, rows.length))));
  const colCount = Math.max(1, rows.reduce((max, row) => Math.max(max, row.length), 0));
  const tableWidth = width - margin * 2;
  const colWidth = tableWidth / colCount;
  const startY = 92;
  const tableRows = rows.map((row, rowIndex) => {
    const y = startY + rowIndex * rowHeight;
    return `
      <rect x="${margin}" y="${y}" width="${tableWidth}" height="${rowHeight}" fill="${rowIndex === 0 ? "#e7e5dc" : "#fff"}" stroke="#111" stroke-width=".7"/>
      ${Array.from({ length: colCount - 1 }, (_, index) => `<line x1="${margin + colWidth * (index + 1)}" y1="${y}" x2="${margin + colWidth * (index + 1)}" y2="${y + rowHeight}" stroke="#111" stroke-width=".45"/>`).join("")}
      ${Array.from({ length: colCount }, (_, index) => `<text x="${margin + colWidth * index + 5}" y="${y + rowHeight / 2 + 4}" font-size="${rowIndex === 0 ? 8.2 : 7.5}" font-weight="${rowIndex === 0 ? 700 : 500}">${escapeXml(truncateCell(row[index], Math.floor(colWidth / 4.5)))}</text>`).join("")}
    `;
  }).join("");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="#fff"/>
  <text x="${margin}" y="${titleY}" font-family="Arial" font-size="20" font-weight="700">${escapeXml(title)}</text>
  <text x="${width - margin}" y="${titleY}" font-family="Arial" font-size="10" text-anchor="end">Proyecto NA: ${projectNumber}</text>
  <g font-family="Arial">${tableRows}</g>
  <text x="${margin}" y="${height - 34}" font-family="Arial" font-size="8">Imperio Muebles System</text>
</svg>`;
}

function truncateCell(value, maxLength) {
  const text = String(value ?? "");
  if (text.length <= maxLength) return text;
  return `${text.slice(0, Math.max(3, maxLength - 3))}...`;
}

function materialRows(items) {
  return [
    ["Item", "Largo", "Ancho", "Cantidad", "Color", "Unidad"],
    ...items.map(item => [
      item.item || "",
      item.length ?? "",
      item.width ?? "",
      item.quantity ?? "",
      item.color || "",
      item.unit || "u"
    ])
  ];
}

function melamineOrderRows(items) {
  return [
    ["Pieza", "Cant.", "Largo", "Ancho", "Color/material", "Filo", "Veta"],
    ...groupOrderPieces(items)
      .filter(item => isNumber(item.length) && isNumber(item.width))
      .map(item => [
        item.item || "",
        item.quantity ?? 1,
        Math.round(Number(item.length || 0)),
        Math.round(Number(item.width || 0)),
        item.color || "Blanco - Aglomerado 18mm",
        edgeBandingDescription(item),
        grainAxis(item)
      ])
  ];
}

function hardwareRows(items) {
  return [
    ["Codigo", "Herraje/insumo", "Medida", "Cantidad", "Unidad"],
    ...items.map(item => ["", item.item || "", item.length ?? "", item.quantity ?? "", item.unit || "u"])
  ];
}

function budgetRows(budget = {}) {
  return [
    ["Item", "Producto elegido", "Cant. necesaria", "Cant. compra", "Precio", "Subtotal"],
    ...(budget.rows || []).map(row => [
      row.item?.item || "",
      row.product ? `${row.product.codigo} - ${row.product.descripcion}` : "Sin producto",
      row.quantityNeeded ?? "",
      row.quantityBuy ?? "",
      row.unitPrice ?? "",
      row.subtotal ?? ""
    ]),
    ["Total materiales", "", "", "", "", budget.totalMaterials || 0],
    ["Mano de obra", "", "", "", "", budget.labor || 0],
    ["Subtotal", "", "", "", "", budget.subtotal || 0],
    ["Recargo final", "", "", "", "", budget.finalCharge || 0],
    ["Precio final", "", "", "", "", budget.finalPrice || 0]
  ];
}

function optimizationRows(data, title) {
  const rows = [["Grupo", "Placa", "Item", "Largo", "Ancho", "X", "Y", "Rotada"]];
  (data?.groups || []).forEach(group => {
    (group.boards || []).forEach((board, boardIndex) => {
      (board.placements || board.pieces || []).forEach(piece => {
        rows.push([
          `${title} - ${group.color || "-"}`,
          boardIndex + 1,
          piece.item || "",
          piece.length || "",
          piece.width || "",
          piece.x || 0,
          piece.y || 0,
          piece.rotated ? "SI" : "NO"
        ]);
      });
    });
  });
  return rows;
}

function planToSvg(plan, projectNumber) {
  const w = 900;
  const h = 1260;
  const drawW = 650;
  const drawH = Math.max(80, Math.min(760, drawW * (Number(plan.width || 1) / Math.max(1, Number(plan.length || 1)))));
  const x = (w - drawW) / 2;
  const y = 190;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="100%" height="100%" fill="white"/>
  <rect x="35" y="35" width="${w - 70}" height="${h - 70}" fill="none" stroke="black" stroke-width="2"/>
  <rect x="${x}" y="${y}" width="${drawW}" height="${drawH}" fill="none" stroke="black" stroke-width="3"/>
  <text x="${w / 2}" y="${y - 35}" text-anchor="middle" font-family="Arial" font-size="22">${escapeXml(plan.title || "Plano")}</text>
  <text x="${w / 2}" y="${y + drawH + 45}" text-anchor="middle" font-family="Arial" font-size="18">${Math.round(plan.length || 0)} x ${Math.round(plan.width || 0)}</text>
  <rect x="35" y="${h - 175}" width="${w - 70}" height="140" fill="none" stroke="black" stroke-width="2"/>
  <line x1="250" y1="${h - 175}" x2="250" y2="${h - 35}" stroke="black"/>
  <line x1="640" y1="${h - 175}" x2="640" y2="${h - 35}" stroke="black"/>
  <line x1="35" y1="${h - 105}" x2="${w - 35}" y2="${h - 105}" stroke="black"/>
  <text x="55" y="${h - 135}" font-family="Arial" font-size="15">Fecha: ${new Date().toLocaleDateString("es-AR")}</text>
  <text x="270" y="${h - 135}" font-family="Arial" font-size="15">Almada Julian</text>
  <text x="270" y="${h - 65}" font-family="Arial" font-size="20">${escapeXml(plan.project || "Mueble").toUpperCase()}</text>
  <text x="650" y="${h - 135}" font-family="Arial" font-size="15">Proyecto NA: ${projectNumber}</text>
  <text x="650" y="${h - 65}" font-family="Arial" font-size="15">Plano NA: ${plan.number || 0}</text>
</svg>`;
}

function plansPreviewHtml(planPages) {
  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <title>Planos Imperio Muebles</title>
  <style>
    body{margin:0;background:#d8d5cd;font-family:Arial,sans-serif}
    main{display:grid;gap:24px;padding:24px}
    section{background:white;box-shadow:0 12px 30px rgba(0,0,0,.12);padding:10px;margin:auto}
    svg{display:block;max-width:100%;height:auto}
    @media print{body{background:white}main{padding:0;gap:0}section{box-shadow:none;page-break-after:always;margin:0;padding:0}}
  </style>
</head>
<body><main>${planPages.map(page => `<section>${page.svg.replace(/<\?xml[^>]*>/, "")}</section>`).join("")}</main></body>
</html>`;
}

async function svgsToPdf(svgs, scale = 1) {
  if (typeof document === "undefined") {
    return new TextEncoder().encode("%PDF-1.4\n% Exportacion PDF solo disponible en navegador\n");
  }
  const images = [];
  for (const svg of svgs) {
    images.push(await svgToJpeg(svg, scale));
  }
  return buildPdfFromJpegs(images);
}

function svgToJpeg(svg, scale) {
  return new Promise((resolve, reject) => {
    const match = svg.match(/<svg[^>]*width="([\d.]+)"[^>]*height="([\d.]+)"/i);
    const width = Math.round(Number(match?.[1] || 900) * scale);
    const height = Math.round(Number(match?.[2] || 1260) * scale);
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(image, 0, 0, width, height);
      URL.revokeObjectURL(url);
      resolve({ width, height, bytes: base64ToBytes(canvas.toDataURL("image/jpeg", 0.94).split(",")[1]) });
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("No se pudo convertir un plano a PDF."));
    };
    image.src = url;
  });
}

function buildPdfFromJpegs(images) {
  const objects = [];
  objects.push({ text: "<< /Type /Catalog /Pages 2 0 R >>" });
  const kids = images.map((_, index) => `${3 + index * 3} 0 R`).join(" ");
  objects.push({ text: `<< /Type /Pages /Kids [${kids}] /Count ${images.length} >>` });

  images.forEach((image, index) => {
    const pageObj = 3 + index * 3;
    const contentObj = pageObj + 1;
    const imageObj = pageObj + 2;
    const landscape = image.width > image.height;
    const pageW = landscape ? 841.89 : 595.28;
    const pageH = landscape ? 595.28 : 841.89;
    const scale = Math.min((pageW - 28) / image.width, (pageH - 28) / image.height);
    const drawW = image.width * scale;
    const drawH = image.height * scale;
    const x = (pageW - drawW) / 2;
    const y = (pageH - drawH) / 2;
    const stream = `q\n${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm\n/Im${index} Do\nQ`;
    objects.push({ text: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im${index} ${imageObj} 0 R >> >> /Contents ${contentObj} 0 R >>` });
    objects.push({ text: `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream` });
    objects.push({
      prefix: `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.bytes.length} >>\nstream\n`,
      bytes: image.bytes,
      suffix: "\nendstream"
    });
  });

  return writePdf(objects);
}

function writePdf(objects) {
  const encoder = new TextEncoder();
  const chunks = [encoder.encode("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n")];
  const offsets = [0];
  let position = chunks[0].length;

  objects.forEach((object, index) => {
    offsets[index + 1] = position;
    const head = encoder.encode(`${index + 1} 0 obj\n`);
    const body = object.bytes
      ? concatBytes([encoder.encode(object.prefix), object.bytes, encoder.encode(object.suffix)])
      : encoder.encode(object.text);
    const tail = encoder.encode("\nendobj\n");
    chunks.push(head, body, tail);
    position += head.length + body.length + tail.length;
  });

  const xrefOffset = position;
  const xrefLines = ["xref", `0 ${objects.length + 1}`, "0000000000 65535 f "];
  for (let index = 1; index <= objects.length; index++) {
    xrefLines.push(`${String(offsets[index]).padStart(10, "0")} 00000 n `);
  }
  const trailer = [
    ...xrefLines,
    "trailer",
    `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    "startxref",
    String(xrefOffset),
    "%%EOF"
  ].join("\n");
  chunks.push(encoder.encode(trailer));
  return concatBytes(chunks);
}

function concatBytes(parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(total);
  let offset = 0;
  parts.forEach(part => {
    output.set(part, offset);
    offset += part.length;
  });
  return output;
}

function base64ToBytes(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function rowsToCsv(rows) {
  return rows.map(row => row.map(value => `"${String(value ?? "").replace(/"/g, '""')}"`).join(";")).join("\r\n");
}

function createZip(files) {
  return new Blob([createZipBytes(files)], { type: "application/zip" });
}

function createZipBytes(files) {
  const encoder = new TextEncoder();
  const chunks = [];
  const central = [];
  let offset = 0;

  Object.entries(files).forEach(([name, content]) => {
    const nameBytes = encoder.encode(name.replace(/\\/g, "/"));
    const data = typeof content === "string" ? encoder.encode(content) : content;
    const crc = crc32(data);
    const local = makeHeader([0x50, 0x4b, 0x03, 0x04], nameBytes, data, crc, offset);
    chunks.push(local, data);
    central.push(makeCentralHeader(nameBytes, data, crc, offset));
    offset += local.length + data.length;
  });

  const centralOffset = offset;
  central.forEach(header => {
    chunks.push(header);
    offset += header.length;
  });
  chunks.push(makeEndRecord(central.length, offset - centralOffset, centralOffset));
  return concatBytes(chunks);
}

function makeHeader(signature, nameBytes, data, crc) {
  const header = new Uint8Array(30 + nameBytes.length);
  const view = new DataView(header.buffer);
  writeSignature(header, signature);
  view.setUint16(4, 20, true);
  view.setUint16(6, 0, true);
  view.setUint16(8, 0, true);
  view.setUint32(14, crc, true);
  view.setUint32(18, data.length, true);
  view.setUint32(22, data.length, true);
  view.setUint16(26, nameBytes.length, true);
  header.set(nameBytes, 30);
  return header;
}

function makeCentralHeader(nameBytes, data, crc, localOffset) {
  const header = new Uint8Array(46 + nameBytes.length);
  const view = new DataView(header.buffer);
  writeSignature(header, [0x50, 0x4b, 0x01, 0x02]);
  view.setUint16(4, 20, true);
  view.setUint16(6, 20, true);
  view.setUint32(16, crc, true);
  view.setUint32(20, data.length, true);
  view.setUint32(24, data.length, true);
  view.setUint16(28, nameBytes.length, true);
  view.setUint32(42, localOffset, true);
  header.set(nameBytes, 46);
  return header;
}

function makeEndRecord(total, size, offset) {
  const header = new Uint8Array(22);
  const view = new DataView(header.buffer);
  writeSignature(header, [0x50, 0x4b, 0x05, 0x06]);
  view.setUint16(8, total, true);
  view.setUint16(10, total, true);
  view.setUint32(12, size, true);
  view.setUint32(16, offset, true);
  return header;
}

function writeSignature(target, signature) {
  signature.forEach((value, index) => {
    target[index] = value;
  });
}

function crc32(data) {
  let crc = -1;
  for (let i = 0; i < data.length; i++) {
    crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ data[i]) & 0xff];
  }
  return (crc ^ -1) >>> 0;
}

const CRC_TABLE = (() => {
  const table = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function getStoredProjectNumber() {
  const key = "imperio-v2-project-counter";
  const current = Number(localStorage.getItem(key) || 0) + 1;
  localStorage.setItem(key, String(current));
  return current;
}

function formatProjectNumber(value) {
  return String(value || 0).replace(/\D/g, "").padStart(4, "0").slice(-4);
}

function safeFileName(value) {
  return String(value || "plano").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "plano";
}

function isNumber(value) {
  return Number.isFinite(Number(value));
}

export function withExportGrain(materials, optimization) {
  const rows = key => {
    const orientations = new Map((optimization?.[key]?.groups || []).map(group => [group.color, group.orientation]));
    return (materials?.[key] || []).map(item => {
      item = { ...item, length: cutDimension(item.length), width: cutDimension(item.width) };
      const orientation = orientations.get(item.color || "Blanco - Aglomerado 18mm");
      if (!orientation) return item;
      const longFirst = Number(item.length) >= Number(item.width);
      const across = (orientation === "grain-horizontal" && !longFirst) || (orientation === "grain-vertical" && longFirst);
      return { ...item, grainAxis: orientation === "free" ? "" : across ? "Ancho" : "Largo" };
    });
  };
  return { ...materials, pieces: rows("pieces"), backs: rows("backs") };
}

function grainAxis(item) {
  return item.grainAxis ?? (needsGrain(item.color) ? "Largo" : "");
}

function needsGrain(color) {
  return !/blanco|fondo|chapadur/i.test(String(color || ""));
}

function escapeXml(value) {
  return String(value || "").replace(/[<>&"']/g, char => ({
    "<": "&lt;",
    ">": "&gt;",
    "&": "&amp;",
    '"': "&quot;",
    "'": "&apos;"
  })[char]);
}
