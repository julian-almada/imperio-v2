import { createRequire } from "node:module";
import { defineConfig, loadEnv } from "vite";

const require = createRequire(import.meta.url);
const { generateClientRender } = require("./netlify/functions/openai-image-core.cjs");

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");

  return {
    server: {
      host: "127.0.0.1"
    },
    plugins: [localAiRenderFunction(env)]
  };
});

function localAiRenderFunction(env) {
  return {
    name: "imperio-local-ai-render-function",
    configureServer(server) {
      server.middlewares.use("/.netlify/functions/generate-client-render", async (request, response) => {
        response.setHeader("Content-Type", "application/json");
        response.setHeader("Cache-Control", "no-store");

        if (request.method !== "POST") {
          response.statusCode = 405;
          response.end(JSON.stringify({ error: "Metodo no permitido." }));
          return;
        }

        try {
          const body = JSON.parse(await readRequestBody(request) || "{}");
          const result = await generateClientRender(body, { ...process.env, ...env });
          response.statusCode = 200;
          response.end(JSON.stringify(result));
        } catch (error) {
          response.statusCode = error.statusCode || 500;
          response.end(JSON.stringify({
            error: error.message || "No se pudo generar la imagen."
          }));
        }
      });
    }
  };
}

function readRequestBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", chunk => {
      body += chunk;
    });
    request.on("end", () => resolve(body));
    request.on("error", reject);
  });
}
