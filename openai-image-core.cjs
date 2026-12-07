const OPENAI_IMAGE_ENDPOINT = "https://api.openai.com/v1/images/generations";
const OPENAI_IMAGE_EDIT_ENDPOINT = "https://api.openai.com/v1/images/edits";

async function generateClientRender(body = {}, env = process.env) {
  const apiKey = env.OPENAI_API_KEY;
  if (!apiKey) {
    throw httpError(503, "Falta configurar OPENAI_API_KEY para generar imagenes.");
  }

  const prompt = String(body.prompt || "").trim();
  if (!prompt) throw httpError(400, "Falta el prompt de imagen.");

  const model = env.OPENAI_IMAGE_MODEL || "gpt-image-2.5-sunburst";
  const size = env.OPENAI_IMAGE_SIZE || "1536x1024";
  const quality = env.OPENAI_IMAGE_QUALITY || "medium";
  const reference = imageDataUrlToFile(body.referenceImage);
  const roomPhoto = imageDataUrlToFile(body.roomPhoto);

  if (body.roomPhoto) {
    if (!roomPhoto || !reference) throw httpError(400, "Falta la foto o la composicion del ambiente.");
    const edited = await generateFromReference({ apiKey, model, prompt, size, quality, reference, roomPhoto });
    return { imageDataUrl: edited, model, mode: "room-photo" };
  }

  if (reference) {
    try {
      const edited = await generateFromReference({ apiKey, model, prompt, size, quality, reference });
      return { imageDataUrl: edited, model, mode: "reference" };
    } catch (error) {
      console.warn("OpenAI image edit failed, retrying as generation:", error.message);
    }
  }

  const generated = await generateFromPrompt({ apiKey, model, prompt, size, quality });
  return { imageDataUrl: generated, model, mode: "prompt" };
}

async function generateFromReference({ apiKey, model, prompt, size, quality, reference, roomPhoto }) {
  const form = new FormData();
  form.append("model", model);
  form.append("prompt", [
    prompt,
    "",
    roomPhoto
      ? "La primera imagen es la foto real del ambiente y la segunda es la composicion alineada. Conserva la perspectiva y la arquitectura de la foto real. Integra el mueble donde aparece en la composicion, respetando su forma, distribucion y colores. No reemplaces el ambiente por un showroom."
      : "Usar la imagen adjunta solo como referencia de distribucion y proporciones. Transformarla en una foto realista del mueble terminado."
  ].join("\n"));
  form.append("size", size);
  form.append("quality", quality);
  if (roomPhoto) form.append("image[]", new Blob([roomPhoto.bytes], { type: roomPhoto.mime }), "ambiente.jpg");
  form.append(roomPhoto ? "image[]" : "image", new Blob([reference.bytes], { type: reference.mime }), roomPhoto ? "composicion.jpg" : "referencia.png");

  const response = await fetch(OPENAI_IMAGE_EDIT_ENDPOINT, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form
  });
  return readImageResponse(response);
}

async function generateFromPrompt({ apiKey, model, prompt, size, quality }) {
  const response = await fetch(OPENAI_IMAGE_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model,
      prompt,
      size,
      quality,
      output_format: "png"
    })
  });
  return readImageResponse(response);
}

async function readImageResponse(response) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw httpError(response.status || 500, payload.error?.message || payload.error || `OpenAI respondio ${response.status}.`);
  }
  const first = payload.data?.[0] || {};
  if (first.b64_json) return `data:image/png;base64,${first.b64_json}`;
  if (first.url) return first.url;
  throw httpError(500, "La API no devolvio una imagen utilizable.");
}

function imageDataUrlToFile(dataUrl) {
  const match = String(dataUrl || "").match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
  if (!match) return null;
  return {
    mime: match[1],
    bytes: Buffer.from(match[2], "base64")
  };
}

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

module.exports = { generateClientRender };
