export function mergeMelamineLibrary(previous, incoming) {
  const colors = new Map();
  for (const color of [...previous, ...incoming]) {
    if (!color?.labelKey) continue;
    const existing = colors.get(color.labelKey);
    if (!existing) {
      colors.set(color.labelKey, { ...color });
    } else {
      colors.set(color.labelKey, { ...existing,
        aliases: [...new Set([...(existing.aliases || []), color.key, ...(color.aliases || [])])].filter(key => key !== existing.key)
      });
    }
  }
  return [...colors.values()].sort((a, b) => a.label.localeCompare(b.label, "es"));
}

export function melamineSample(color, images) {
  if (!color) return undefined;
  const possible = [color.key, ...(color.aliases || [])].map(key => images[key]).filter(Boolean);
  if (!possible.length) return undefined;
  return { ...possible.find(sample => sample.imageUrl), ...possible[0] };
}

const BACKUP_FORMAT = "imperio-melamine-library";
const validKey = key => typeof key === "string" && Boolean(key.trim()) && !Object.hasOwn(Object.prototype, key);

export function createMelamineBackup(colors, images) {
  return {
    format: BACKUP_FORMAT,
    version: 1,
    colors: colors.map(color => ({ ...color, sample: melamineSample(color, images) || null }))
  };
}

export function restoreMelamineBackup(backup, colors, images) {
  if (backup?.format !== BACKUP_FORMAT || backup.version !== 1 || !Array.isArray(backup.colors)) {
    throw new Error("El archivo no es una copia de la biblioteca de melaminas de Imperio.");
  }
  const samples = new Map();
  const imported = backup.colors.map(entry => {
    if (!entry || typeof entry !== "object") throw new Error("Hay un color con datos inválidos en la copia.");
    const { sample, ...color } = entry;
    if (!validKey(color.key) || !validKey(color.labelKey) || typeof color.label !== "string" || !color.label.trim() ||
        (color.aliases != null && (!Array.isArray(color.aliases) || !color.aliases.every(validKey)))) {
      throw new Error("Hay un color con datos inválidos en la copia.");
    }
    if (sample) {
      const { imageUrl, grain, finish, sampleWidth, sampleHeight, fileName } = sample;
      if (imageUrl && (typeof imageUrl !== "string" || !/^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/i.test(imageUrl))) {
        throw new Error(`La muestra de ${color.label} no es una imagen incluida en el archivo.`);
      }
      samples.set(color.key, {
        ...(imageUrl ? { imageUrl } : {}),
        ...(["yes", "no"].includes(grain) ? { grain } : {}),
        ...(["matte", "satin", "gloss"].includes(finish) ? { finish } : {}),
        ...(Number(sampleWidth) > 0 ? { sampleWidth: Number(sampleWidth) } : {}),
        ...(Number(sampleHeight) > 0 ? { sampleHeight: Number(sampleHeight) } : {}),
        ...(typeof fileName === "string" ? { fileName } : {})
      });
    }
    const { key, labelKey, label, aliases, raw, type, thickness, fallback, defaultGrain, archived } = color;
    return { key, labelKey, label, aliases, raw: typeof raw === "string" ? raw : label,
      type: typeof type === "string" ? type : "", thickness: Number(thickness) || 0,
      fallback: typeof fallback === "string" && /^#[a-f\d]{3,8}$/i.test(fallback) ? fallback : "#a7a29a",
      defaultGrain: defaultGrain === "yes" ? "yes" : "no", archived: archived === true, imageUrl: "" };
  });
  const merged = mergeMelamineLibrary(colors, imported);
  const nextImages = { ...images };
  const backupImages = Object.fromEntries(samples);
  for (const color of merged) {
    const sample = melamineSample(color, backupImages);
    if (sample) nextImages[color.key] = { ...sample, ...melamineSample(color, images) };
  }
  return { colors: merged, images: nextImages };
}
