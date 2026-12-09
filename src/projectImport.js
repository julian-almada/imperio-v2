export async function readProjectBackup(file) {
  if (!/\.zip$/i.test(file.name)) return JSON.parse(await file.text());

  const view = new DataView(await file.arrayBuffer());
  const decoder = new TextDecoder();
  let offset = 0;
  // Imperio writes uncompressed ZIP entries with sizes in their local headers.
  while (offset + 30 <= view.byteLength && view.getUint32(offset, true) === 0x04034b50) {
    const flags = view.getUint16(offset + 6, true);
    const method = view.getUint16(offset + 8, true);
    const size = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const start = nameStart + nameLength + extraLength;
    const end = start + size;
    if ((flags & 9) || end > view.byteLength) break;
    const name = decoder.decode(new Uint8Array(view.buffer, nameStart, nameLength));
    if (/(^|\/)proyecto\.json$/i.test(name)) {
      if (method !== 0) break;
      const project = JSON.parse(decoder.decode(new Uint8Array(view.buffer, start, size)));
      if (project?.schema === "imperio-v2-project-package") return project;
      break;
    }
    offset = end;
  }
  throw new Error("ZIP de proyecto no valido");
}
