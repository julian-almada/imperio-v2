import imageCore from "./openai-image-core.cjs";

const { generateClientRender } = imageCore;

export async function handler(event) {
  if (event.httpMethod !== "POST") {
    return json(405, { error: "Metodo no permitido." });
  }

  let body;
  try {
    body = JSON.parse(event.body || "{}");
  } catch {
    return json(400, { error: "Pedido invalido." });
  }

  try {
    const result = await generateClientRender(body, process.env);
    return json(200, result);
  } catch (error) {
    return json(error.statusCode || 500, {
      error: error.message || "No se pudo generar la imagen."
    });
  }
}

function json(statusCode, body) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    },
    body: JSON.stringify(body)
  };
}
