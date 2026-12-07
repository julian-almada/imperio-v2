export const PHOTO_DEFAULTS = { x: 0, y: 0, scale: 100, yaw: 0, pitch: 0, fov: 42 };

export function photoAlignmentKey(id) {
  return `imperio-v2-photo-alignment:${id}`;
}

export function readPhotoAlignment(id, fallback, storage = globalThis.localStorage) {
  let saved;
  try { saved = JSON.parse(storage.getItem(photoAlignmentKey(id))); } catch {}
  const data = { ...fallback, ...saved };
  return Object.fromEntries(Object.entries(PHOTO_DEFAULTS).map(([key, value]) => [
    key, Number.isFinite(data[key]) ? data[key] : value
  ]));
}

export function withPhotoAlignments(environments = [], storage = globalThis.localStorage) {
  return environments.map(environment => ({
    ...environment,
    photos: (environment.photos || []).map(photo => photo?.id
      ? { ...photo, alignment: readPhotoAlignment(photo.id, photo.alignment, storage) }
      : photo)
  }));
}

function openSurveyPhotoDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("imperio-v2-survey-photos", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("photos");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveSurveyPhotos(files) {
  const photos = files.map((file, index) => ({
    id: crypto.randomUUID?.() || `photo-${Date.now()}-${index}-${Math.random().toString(36).slice(2)}`,
    name: file.name
  }));
  const db = await openSurveyPhotoDb();
  try {
    await new Promise((resolve, reject) => {
      const transaction = db.transaction("photos", "readwrite");
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error);
      files.forEach((file, index) => transaction.objectStore("photos").put(file, photos[index].id));
    });
    return photos;
  } finally {
    db.close();
  }
}

export async function loadSurveyPhoto(id) {
  const db = await openSurveyPhotoDb();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction("photos", "readonly").objectStore("photos").get(id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function exportSurveyPhotos(environments = []) {
  const ids = [...new Set(environments.flatMap(environment =>
    (environment.photos || []).map(photo => photo?.id).filter(Boolean)
  ))];
  const attachments = {};
  for (const id of ids) {
    const blob = await loadSurveyPhoto(id);
    if (!blob || !/^image\/[a-z0-9.+-]+$/i.test(blob.type)) continue;
    attachments[id] = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }
  return attachments;
}

export async function importSurveyPhotos(environments = [], attachments = {}) {
  const ids = [...new Set(environments.flatMap(environment =>
    (environment.photos || []).map(photo => photo?.id).filter(Boolean)
  ))];
  const replacements = new Map();
  const files = [];
  for (const id of ids) {
    if (!Object.hasOwn(attachments, id)) continue;
    const match = /^data:(image\/(?:png|jpeg|webp|gif|bmp|avif|heic|heif|x-icon|vnd\.microsoft\.icon));base64,([a-z0-9+/=]+)$/i.exec(attachments[id]);
    if (!match) continue;
    const bytes = Uint8Array.from(atob(match[2]), character => character.charCodeAt(0));
    replacements.set(id, files.length);
    files.push(new File([bytes], "foto", { type: match[1] }));
  }
  if (!files.length) return environments;
  const saved = await saveSurveyPhotos(files);
  return environments.map(environment => ({
    ...environment,
    photos: (environment.photos || []).map(photo =>
      replacements.has(photo?.id) ? { ...photo, id: saved[replacements.get(photo.id)].id } : photo
    )
  }));
}
