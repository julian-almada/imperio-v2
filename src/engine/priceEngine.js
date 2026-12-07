const PRICE_STORAGE_KEY = "imperio-v2-price-catalog";
const PRICE_MAP_KEY = "imperio-v2-price-map";
const PRICE_FAVORITES_KEY = "imperio-v2-price-favorites";

export function loadStoredCatalog() {
  try {
    return JSON.parse(localStorage.getItem(PRICE_STORAGE_KEY) || "[]");
  } catch {
    return [];
  }
}

export function saveStoredCatalog(catalog) {
  localStorage.setItem(PRICE_STORAGE_KEY, JSON.stringify(catalog || []));
}

export function loadStoredPriceMap() {
  try {
    return JSON.parse(localStorage.getItem(PRICE_MAP_KEY) || "{}");
  } catch {
    return {};
  }
}

export function saveStoredPriceMap(map) {
  localStorage.setItem(PRICE_MAP_KEY, JSON.stringify(map || {}));
}

export function loadStoredPriceFavorites() {
  try {
    return JSON.parse(localStorage.getItem(PRICE_FAVORITES_KEY) || "[]");
  } catch {
    return [];
  }
}

export function saveStoredPriceFavorites(favorites) {
  localStorage.setItem(PRICE_FAVORITES_KEY, JSON.stringify(favorites || []));
}

export async function parsePriceXlsx(file) {
  const buffer = await file.arrayBuffer();
  const entries = await readXlsxAsZip(buffer);
  const sharedStrings = parseSharedStrings(entries["xl/sharedStrings.xml"] || "");
  const sheets = Object.entries(entries).filter(([name]) => /^xl\/worksheets\/[^/]+\.xml$/.test(name));
  const products = new Map();
  for (const [, sheet] of sheets) {
    for (const product of parsePriceSheet(sheet, sharedStrings)) {
      if (!products.has(product.codigo)) products.set(product.codigo, product);
    }
  }
  if (!products.size) throw new Error("No se encontraron productos con codigo, descripcion y precio. Se conserva la lista anterior.");
  return [...products.values()];
}

export function calculateBudget({ materials, optimization, catalog = [], priceMap = {}, priceFavorites = [], laborPercent = 70, laborOverride = null, finalPercent = 13 }) {
  const rows = [
    ...plateBudgetItems(optimization?.pieces, "Placa melamina 18mm"),
    ...plateBudgetItems(optimization?.backs, "Fondo 3mm"),
    ...(materials?.edgeBanding || []),
    ...(materials?.hardware || [])
  ].map(item => {
    const product = findProductForMaterial(item, catalog, priceMap, priceFavorites);
    const purchase = product ? calculatePurchase(item, product) : emptyPurchase(item);
    return { item, product, ...purchase };
  });

  const totalMaterials = rows.reduce((sum, row) => sum + Number(row.subtotal || 0), 0);
  const calculatedLabor = totalMaterials * (Number(laborPercent || 0) / 100);
  const labor = laborOverride === null || laborOverride === "" ? calculatedLabor : Number(laborOverride || 0);
  const subtotal = totalMaterials + labor;
  const finalCharge = subtotal * (Number(finalPercent || 0) / 100);

  return {
    rows,
    totalMaterials,
    labor,
    subtotal,
    finalCharge,
    finalPrice: subtotal + finalCharge,
    hasPrices: catalog.length > 0
  };
}

export function searchCatalog(catalog, query) {
  const words = normalizeSearch(query).split(" ").filter(Boolean);
  if (!words.length) return catalog;
  return catalog.filter(product => {
    const text = normalizeSearch(`${product.codigo} ${product.descripcion}`);
    return words.every(word => text.includes(word));
  });
}

export function findProductForMaterial(item, catalog = [], priceMap = {}, priceFavorites = []) {
  const key = materialKey(item);
  const storedCode = priceMap[key];
  const stored = catalog.find(product => product.codigo === storedCode);
  if (stored) return stored;
  const favorite = findFavoriteProduct(item, catalog, priceFavorites);
  if (favorite) return favorite;
  return findSuggestedProduct(item, catalog);
}

export function materialKey(item) {
  return [item.item, item.length, item.width, item.color].join("|");
}

export function defaultPriceKeyForGroup(group) {
  return `default|${group || "otros"}`;
}

export function materialPreferenceGroup(item) {
  const text = normalizeSearch(`${item?.item || ""} ${item?.color || ""}`);
  if (text.includes("FILO")) return "filo";
  if (text.includes("FONDO") || text.includes("CHAPADUR")) return "fondo";
  if (text.includes("PLACA") || text.includes("MELAMINA") || text.includes("AGLOMERADO") || text.includes("MDF")) return "placa";
  if (text.includes("GUIA")) return "guia";
  if (text.includes("BISAGRA")) return "bisagra";
  if (text.includes("MINIFIX")) return "minifix";
  if (text.includes("RAFIX")) return "rafix";
  if (text.includes("TARUGO")) return "tarugo";
  if (text.includes("TORNILLO") || text.includes("TRONILLO")) return "tornillo";
  if (text.includes("MANIJON")) return "manijon";
  if (text.includes("MANIJA")) return "manija";
  if (text.includes("CAÑO") || text.includes("CANO")) return "cano";
  if (text.includes("PATA")) return "pata";
  if (text.includes("PATIN")) return "patin";
  if (text.includes("COLA")) return "cola";
  if (text.includes("KIT")) return "kit";
  return "otros";
}

function plateBudgetItems(optimization, name) {
  return (optimization?.groups || []).flatMap(group => group.boards.map((board, index) => ({
    item: name,
    length: "-",
    width: "-",
    quantity: 1,
    color: group.color,
    unit: "u",
    key: `${name}|${group.color}|${index + 1}`
  })));
}

function emptyPurchase(item) {
  return {
    quantityNeeded: Number(item.quantity || 0),
    quantityBuy: 0,
    unitPrice: 0,
    subtotal: 0,
    detail: "Sin producto"
  };
}

function calculatePurchase(item, product) {
  const needed = Number(item.quantity || 0);
  const name = normalizeSearch(item.item);

  if (name.includes("FILO")) {
    const meters = needed / 1000;
    return {
      quantityNeeded: needed,
      quantityBuy: meters,
      unitPrice: product.precio,
      subtotal: product.precio * meters,
      detail: `${roundQuantity(meters)} m`
    };
  }

  const units = Math.max(1, Math.floor(Number(product.unidades) || detectUnits(product.descripcion)));
  if (name.startsWith("PAQUETE ")) {
    return {
      quantityNeeded: needed, quantityBuy: needed, unitsPerPackage: units, purchaseUnit: "paquete",
      purchasedUnits: needed * units, surplusUnits: null,
      unitPrice: product.precio, subtotal: product.precio * needed,
      detail: `${needed} paquete(s)`
    };
  }
  if (isPackageMaterial(item) && units > 1) {
    const packages = Math.ceil(needed / units);
    return {
      quantityNeeded: needed,
      quantityBuy: packages,
      unitsPerPackage: units,
      purchaseUnit: "paquete",
      purchasedUnits: packages * units,
      surplusUnits: packages * units - needed,
      unitPrice: product.precio,
      subtotal: product.precio * packages,
      detail: `${packages} paquete(s) de ${units} · sobran ${packages * units - needed} u`
    };
  }

  return {
    quantityNeeded: needed,
    quantityBuy: needed,
    unitPrice: product.precio,
    subtotal: product.precio * needed,
    detail: ""
  };
}

function isPackageMaterial(item) {
  const text = normalizeSearch(item.item);
  return ["MINIFIX", "RAFIX", "BISAGRA", "TARUGO", "GUIA", "MANIJA", "MANIJON", "PATA", "PATIN", "TORNILLO"].some(word => text.includes(word));
}

function findSuggestedProduct(item, catalog) {
  const rules = priceSearchRules(item);
  for (const rule of rules) {
    const found = catalog.find(product => {
      const text = normalizeSearch(`${product.codigo} ${product.descripcion}`);
      return matchesPriceRule(text, rule);
    });
    if (found) return found;
  }
  return null;
}

function findFavoriteProduct(item, catalog, favorites) {
  const rules = priceSearchRules(item);
  const itemGroup = materialPreferenceGroup(item);
  const ordered = [...(favorites || [])]
    .filter(favorite => favorite?.codigo)
    .sort((a, b) => Number(a.rank || 999) - Number(b.rank || 999));

  for (const favorite of ordered) {
    const product = catalog.find(candidate => candidate.codigo === favorite.codigo);
    if (!product) continue;
    const favoriteGroup = favorite.group || materialPreferenceGroup({ item: product.descripcion });
    if (favoriteGroup !== itemGroup) continue;
    const text = normalizeSearch(`${product.codigo} ${product.descripcion}`);
    const matchesItem = rules.some(rule => matchesPriceRule(text, rule));
    if (matchesItem) return product;
  }

  return null;
}

function matchesPriceRule(text, rule) {
  return rule.every(word => {
    const term = normalizeSearch(word);
    if (/^\d+MM$/.test(term)) {
      const mm = Number(term.slice(0, -2));
      return new RegExp(`(?:^|[^0-9])(?:${mm}(?:\\s*MM)?|${mm / 10}\\s*CM)(?![0-9])`).test(text);
    }
    return text.includes(term);
  });
}

function priceSearchRules(item) {
  if (String(item.item).includes("ALCBP2P")) return [["ALCBP2P"]];
  const text = normalizeSearch(item.item);
  const color = normalizeSearch(item.color || "");

  if (color && color !== "-" && !text.includes("FONDO") && !text.includes("FILO") && text.includes("PLACA")) {
    const type = color.includes("MDF") ? "MDF" : "AGLOMERADO";
    const colorName = color
      .replace(/AGLOMERADO\s*\d*(?:[,.]\d+)?\s*(MM)?/g, "")
      .replace(/MDF\s*\d*(?:[,.]\d+)?\s*(MM)?/g, "")
      .replace(/\s*-\s*/g, " ")
      .trim();
    return [[colorName, type], [colorName]];
  }

  if (text.includes("FONDO")) return [["FONDO"], ["CHAPADUR"]];
  if (text.includes("FILO")) return [["FILO", "PEGADO"], ["FILOPEGADO"]];
  if (text.includes("MINIFIX")) return [["MINIFIX"]];
  if (text.includes("RAFIX")) return [["RAFIX"]];
  if (text.includes("GUIA")) return Number(item.length) > 0 ? [["GUIA", `${Number(item.length)}MM`]] : [["GUIA"]];
  if (text.includes("BISAGRA 180")) return [["BISAGRA", "180"]];
  if (text.includes("BISAGRAS CODO 0")) return [["BISAGRA", "CODO 0"]];
  if (text.includes("BISAGRAS CODO 9")) return [["BISAGRA", "CODO 9"], ["BISAGRA", "CODO 17"]];
  if (text.includes("MANIJON")) return [["MANIJON"], ["MANIJ", "ON"]];
  if (text.includes("MANIJA")) return [["MANIJA"]];
  if (text.includes("CAÑO OVAL") || text.includes("CANO OVAL")) return [["CAÑO", "OVAL"], ["CANO", "OVAL"]];
  if (text.startsWith("PAQUETE ") && text.includes("PATA")) return [["PATA", "REGULABLE", "PAQUETE"], ["PATA", "REGULABLE", "PACK"], ["PATA", "REGULABLE", "X4"], ["PATA", "REGULABLE", "X 4"], ["PATA", "REGULABLE", "POR 4"]];
  if (text.includes("PATA")) return [["PATA", "REGULABLE"]];
  if (text.includes("PATIN")) return [["PATIN", "REGULABLE"], ["PATIN"]];
  if (text.includes("TARUGO")) return [["TARUGO"]];
  if (text.includes("TORNILLOS 45")) return [["TORNILLO", "45"], ["TRONILLO", "45"]];
  if (text.includes("TORNILLOS 30")) return [["TORNILLO", "30"], ["TRONILLO", "30"]];
  if (text.includes("TORNILLOS 15")) return [["TORNILLO", "15"], ["TORNILLO", "16"], ["TRONILLO", "15"]];
  if (text.includes("COLA")) return [["COLA"]];
  if (text.includes("KIT PUERTAS CORREDIZAS 2")) return [["KIT", "PLACARD", "2"]];
  if (text.includes("KIT PUERTAS CORREDIZAS 3")) return [["KIT", "PLACARD", "3"]];
  if (text.includes("KIT PUERTA CORREDIZA ADICIONAL")) return [["PUERTA", "ADICIONAL"]];

  return [[item.item]];
}

function parseSharedStrings(xml) {
  if (!xml) return [];
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  return [...doc.getElementsByTagName("si")].map(item => item.textContent || "");
}

function parsePriceSheet(xml, sharedStrings) {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const rows = [...doc.getElementsByTagName("row")].map(row => new Map([...row.getElementsByTagName("c")].map(cell => [
    (cell.getAttribute("r") || "").replace(/\d/g, ""),
    { value: getCellValue(cell, sharedStrings).trim(), numeric: [null, "n"].includes(cell.getAttribute("t")) }
  ])));
  return priceProductsFromRows(rows);
}

function priceHeaderColumns(row) {
  const headers = [...row].map(([col, cell]) => [col, normalizeSearch(cell.value)]);
  const code = headers.find(([, label]) => /^(CODIGO|COD|SKU|REFERENCIA|REF)\b/.test(label));
  const description = headers.find(([, label]) => /^(DESCRIPCION|PRODUCTO|DETALLE|NOMBRE|ARTICULO)\b/.test(label));
  const prices = headers.filter(([, label]) => /^(PRECIO|PVP|IMPORTE|LISTA DE PRECIOS)\b/.test(label));
  const price = prices.find(([, label]) => /PUBLICO|MINORISTA|FINAL|CON IVA/.test(label)) || prices[0];
  return code && description && price ? [code[0], description[0], price[0]] : null;
}

function priceProduct(row, columns) {
  const [codigo, descripcion] = columns.slice(0, 2).map(col => row.get(col)?.value || "");
  const priceCell = row.get(columns[2]);
  const precio = priceCell ? parsePrice(priceCell.value, priceCell.numeric) : 0;
  if (!codigo || !/\p{L}/u.test(descripcion) || precio <= 0) return null;
  return { codigo, descripcion, precio, unidades: detectUnits(descripcion) };
}

function previousColumn(column) {
  let index = 0;
  for (const char of column) index = index * 26 + char.charCodeAt(0) - 64;
  let previous = "";
  for (index--; index > 0; index = Math.floor((index - 1) / 26)) previous = String.fromCharCode(65 + (index - 1) % 26) + previous;
  return previous;
}

function resolvePriceColumns(rows, header) {
  if (rows.some(row => priceProduct(row, header))) return header;
  const [code, desc, price] = header;
  const alternatives = [[code, previousColumn(desc), price], [code, desc, previousColumn(price)],
    [code, previousColumn(desc), previousColumn(price)]]
    .filter(columns => columns.every(Boolean) && new Set(columns).size === 3)
    .map(columns => ({ columns, count: rows.filter(row => priceProduct(row, columns)).length }))
    .sort((a, b) => b.count - a.count);
  return alternatives[0]?.count >= 3 && alternatives[0].count > (alternatives[1]?.count || 0) ? alternatives[0].columns : header;
}

export function priceProductsFromRows(rows) {
  const products = [];
  const headings = rows.map(priceHeaderColumns);
  let columns = ["A", "B", "H"];
  let lastHeader = "";
  rows.forEach((row, index) => {
    const header = headings[index];
    if (header) {
      const signature = header.join("|");
      if (signature !== lastHeader) {
        lastHeader = signature;
        const next = headings.findIndex((heading, i) => i > index && heading && heading.join("|") !== signature);
        const samples = rows.slice(index + 1, next < 0 ? undefined : next).filter((_, i) => !headings[index + i + 1]);
        columns = resolvePriceColumns(samples, header);
      }
    } else {
      const product = priceProduct(row, columns);
      if (product) products.push(product);
    }
  });
  return products;
}

function getCellValue(cell, sharedStrings) {
  if (!cell) return "";
  const type = cell.getAttribute("t");
  const value = cell.getElementsByTagName("v")[0]?.textContent || "";
  if (type === "s") return sharedStrings[Number(value)] || "";
  if (type === "inlineStr") return [...cell.getElementsByTagName("t")].map(node => node.textContent).join("");
  return value;
}

export function parsePrice(value, numericCell = false) {
  let clean = String(value).replace(/ARS|\$|\*|\s/gi, "");
  if (!numericCell) {
    if (clean.includes(",")) clean = clean.replace(/\./g, "").replace(",", ".");
    else if (/^\d{1,3}(\.\d{3})+$/.test(clean)) clean = clean.replace(/\./g, "");
  }
  const number = Number(clean);
  return Number.isFinite(number) ? number : 0;
}

function detectUnits(description) {
  const text = String(description || "");
  const match = text.match(/(?:^|[\s(])(?:POR|PACK(?:\s+DE)?|PAQUETE(?:\s+DE)?)\s+(\d+)\b(?![.,]\d|\s*(?:MM|CM)\b)/i)
    || text.match(/(?:^|[\s(])X\s*(\d+)\s*(?:UN(?:IDADES?|DS?)?\b|\)|$)/i);
  return match ? Math.max(1, Number(match[1])) : 1;
}

async function readXlsxAsZip(buffer) {
  const bytes = new Uint8Array(buffer);
  const eocd = findZipSignature(bytes, 0x06054b50, bytes.length - 22, Math.max(0, bytes.length - 66000));
  if (eocd < 0) throw new Error("El archivo no parece ser un XLSX valido.");

  const total = readUint16(bytes, eocd + 10);
  let pos = readUint32(bytes, eocd + 16);
  const entries = {};

  for (let index = 0; index < total; index++) {
    if (readUint32(bytes, pos) !== 0x02014b50) break;
    const method = readUint16(bytes, pos + 10);
    const compressed = readUint32(bytes, pos + 20);
    const nameLength = readUint16(bytes, pos + 28);
    const extraLength = readUint16(bytes, pos + 30);
    const commentLength = readUint16(bytes, pos + 32);
    const localOffset = readUint32(bytes, pos + 42);
    const name = new TextDecoder().decode(bytes.slice(pos + 46, pos + 46 + nameLength));
    const localNameLength = readUint16(bytes, localOffset + 26);
    const localExtraLength = readUint16(bytes, localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const data = bytes.slice(dataStart, dataStart + compressed);

    if (method === 0) entries[name] = new TextDecoder("utf-8").decode(data);
    if (method === 8) entries[name] = await inflateDeflateRaw(data);
    pos += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

async function inflateDeflateRaw(data) {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("Este navegador no permite leer XLSX directamente.");
  }
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const buffer = await new Response(stream).arrayBuffer();
  return new TextDecoder("utf-8").decode(new Uint8Array(buffer));
}

function findZipSignature(bytes, signature, from, to) {
  for (let index = from; index >= to; index--) {
    if (readUint32(bytes, index) === signature) return index;
  }
  return -1;
}

function readUint16(bytes, pos) {
  return bytes[pos] | (bytes[pos + 1] << 8);
}

function readUint32(bytes, pos) {
  return (bytes[pos] | (bytes[pos + 1] << 8) | (bytes[pos + 2] << 16) | (bytes[pos + 3] << 24)) >>> 0;
}

function normalizeSearch(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();
}

function roundQuantity(value) {
  return Number(value.toFixed(3)).toString();
}
