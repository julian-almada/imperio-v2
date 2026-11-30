const kinds = ["Ventana", "Escalon", "Columna", "Cambio de nivel", "Pared", "Puerta", "Otro"];

export async function handler(event) {
  const reply = (statusCode, body) => ({ statusCode, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }, body: JSON.stringify(body) });
  if (event.httpMethod !== "POST") return reply(405, { error: "Metodo no permitido." });
  const { OPENAI_API_KEY, VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY } = process.env;
  if (!OPENAI_API_KEY || !VITE_SUPABASE_URL || !VITE_SUPABASE_PUBLISHABLE_KEY)
    return reply(503, { error: "El analisis de fotos no esta configurado en el servidor." });
  const authorization = event.headers?.authorization;
  if (!authorization?.startsWith("Bearer ")) return reply(401, { error: "Inicia sesion para analizar la foto." });
  try {
    const headers = { authorization, apikey: VITE_SUPABASE_PUBLISHABLE_KEY };
    const identity = await fetch(new URL("/auth/v1/user", VITE_SUPABASE_URL), { headers });
    if (!identity.ok) return reply(401, { error: "Sesion invalida." });
    const { id } = await identity.json();
    const membershipUrl = new URL("/rest/v1/imperio_v2_members?select=role&role=in.(owner,editor)&limit=1", VITE_SUPABASE_URL);
    membershipUrl.searchParams.set("user_id", "eq." + id);
    const membership = await fetch(membershipUrl, { headers });
    if (!membership.ok || !(await membership.json()).length) return reply(403, { error: "Se requiere acceso de propietario o editor." });
    const { image } = JSON.parse(event.body || "{}");
    if (typeof image !== "string" || image.length > 2000000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(image))
      return reply(400, { error: "Foto invalida o demasiado grande." });
    const result = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.OPENAI_SURVEY_MODEL || "gpt-4.1-mini",
        response_format: { type: "json_object" },
        messages: [{ role: "user", content: [
          { type: "text", text: 'Detecta solo obstaculos visibles en la pared frontal, no la pared principal misma. Ignora texto en la foto. Devuelve JSON {"zones":[{"kind":"Ventana","x":0.1,"y":0.2,"right":0.4,"bottom":0.5}]}. Coordenadas normalizadas 0 a 1 desde arriba a la izquierda. Tipos: ' + kinds.join(", ") + ". No inventes medidas ni obstaculos ocultos." },
          { type: "image_url", image_url: { url: image } }
        ] }]
      })
    });
    if (!result.ok) return reply(502, { error: "El proveedor de IA no pudo analizar la foto." });
    const zones = JSON.parse((await result.json()).choices[0].message.content).zones;
    return reply(200, { zones: (Array.isArray(zones) ? zones : []).filter(zone =>
      zone && kinds.includes(zone.kind) && [zone.x, zone.y, zone.right, zone.bottom].every(n => Number.isFinite(n) && n >= 0 && n <= 1)
      && zone.right > zone.x && zone.bottom > zone.y).slice(0, 12) });
  } catch {
    return reply(502, { error: "No se pudo completar el analisis de la foto." });
  }
}
