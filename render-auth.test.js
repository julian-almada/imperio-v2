import assert from "node:assert/strict";
import test from "node:test";
import { handler } from "../netlify/functions/generate-client-render.js";

test("published image rendering checks the caller's own role before contacting the provider", async t => {
  const keys = ["VITE_SUPABASE_URL", "VITE_SUPABASE_PUBLISHABLE_KEY", "OPENAI_API_KEY"];
  const previous = keys.map(key => process.env[key]);
  t.after(() => keys.forEach((key, i) => {
    if (previous[i] === undefined) delete process.env[key];
    else process.env[key] = previous[i];
  }));
  Object.assign(process.env, {
    VITE_SUPABASE_URL: "https://example.invalid",
    VITE_SUPABASE_PUBLISHABLE_KEY: "qa-public",
    OPENAI_API_KEY: "qa-provider"
  });
  let identity = 200, roles = [{ role: "viewer" }], providerCalls = 0;
  t.mock.method(globalThis, "fetch", async (input, options) => {
    const url = new URL(input);
    if (url.pathname === "/auth/v1/user") {
      assert.equal(options.headers.authorization, "Bearer qa-session");
      return new Response(JSON.stringify({ id: "qa-user" }), { status: identity });
    }
    if (url.pathname === "/rest/v1/imperio_v2_members") {
      assert.equal(url.searchParams.get("user_id"), "eq.qa-user");
      return new Response(JSON.stringify(roles));
    }
    assert.equal(url.hostname, "api.openai.com");
    providerCalls++;
    return new Response(JSON.stringify({ data: [{ b64_json: "abc" }] }));
  });
  const event = { httpMethod: "POST", body: '{"prompt":"QA"}', headers: { authorization: "Bearer qa-session" } };
  assert.equal((await handler({ ...event, headers: {} })).statusCode, 401);
  identity = 401;
  assert.equal((await handler(event)).statusCode, 401);
  identity = 200;
  assert.equal((await handler(event)).statusCode, 403);
  assert.equal(providerCalls, 0);
  roles = [{ role: "editor" }];
  assert.equal((await handler(event)).statusCode, 200);
  assert.equal(providerCalls, 1);
});
