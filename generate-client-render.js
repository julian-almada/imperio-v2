import imageCore from "./openai-image-core.cjs";

const { generateClientRender } = imageCore;

export async function handler(event) {
  if (event.httpMethod !== "POST") {
    return json(405, { error: "Metodo no permitido." });
  }

  const authorization = event.headers?.authorization || event.headers?.Authorization;
  if (!authorization?.startsWith("Bearer ")) return json(401, { error: "Inicia sesion para generar la imagen." });
  const { VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: apikey } = process.env;
  if (!url || !apikey) return json(503, { error: "La autenticacion del generador no esta configurada." });
  try {
    const headers = { authorization, apikey };
    const identity = await fetch(new URL("/auth/v1/user", url), { headers });
    if (identity.status === 401 || identity.status === 403) return json(401, { error: "La sesion ya no es valida." });
    if (!identity.ok) throw new Error("Supabase Auth unavailable");
    const { id } = await identity.json();
    if (!id) return json(401, { error: "La sesion ya no es valida." });
    const membership = new URL("/rest/v1/imperio_v2_members", url);
    membership.search = new URLSearchParams({ select: "role", user_id: `eq.${id}`, role: "in.(owner,editor)", limit: "1" }).toString();
    const access = await fetch(membership, { headers });
    if (!access.ok) throw new Error("Supabase membership unavailable");
    const roles = await access.json();
    if (!roles.some(row => ["owner", "editor"].includes(row.role))) return json(403, { error: "Solo propietarios y editores pueden generar imagenes." });
  } catch {
    return json(503, { error: "No se pudo comprobar el permiso para generar imagenes." });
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
      error: error.statusCode === 401 ? "La clave del proveedor de imagenes no es valida." :
        error.statusCode === 429 ? "El proveedor de imagenes alcanzo un limite de uso o facturacion." :
        error.message || "No se pudo generar la imagen."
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
