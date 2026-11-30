import assert from "node:assert/strict";

// Use a fresh shared project and stock item in a disposable Supabase instance.
const { QA_SUPABASE_URL, QA_SUPABASE_KEY, QA_OWNER_TOKEN, QA_COMPANY_ID, QA_PROJECT_ID, QA_ITEM_ID } = process.env;
assert.ok([QA_SUPABASE_URL, QA_SUPABASE_KEY, QA_OWNER_TOKEN, QA_COMPANY_ID, QA_PROJECT_ID, QA_ITEM_ID].every(Boolean),
  "Configure the QA Supabase URL, public key, owner token, and disposable company/project/item IDs.");
const headers = { apikey: QA_SUPABASE_KEY, authorization: `Bearer ${QA_OWNER_TOKEN}`, "Content-Type": "application/json" };
const request = (path, options) => fetch(new URL(`/rest/v1/${path}`, QA_SUPABASE_URL), { headers, ...options });
const rows = async table => {
  const response = await request(`${table}?company_id=eq.${QA_COMPANY_ID}&project_id=eq.${QA_PROJECT_ID}`);
  assert.ok(response.ok, `${table}: ${response.status}`);
  return response.json();
};
for (const table of ["manufacturing", "stock_moves", "finance_entries"])
  assert.equal((await rows(`imperio_v2_${table}`)).length, 0, "Use a fresh project without movements.");
const confirm = () => request("rpc/imperio_v2_confirm_manufacturing", {
  method: "POST",
  body: JSON.stringify({ p_company: QA_COMPANY_ID, p_project: QA_PROJECT_ID, p_cost: 100, p_sale: 300,
    p_received: 120, p_materials: [{ item_id: QA_ITEM_ID, quantity: 2 }] })
});
const race = await Promise.all([confirm(), confirm()]);
assert.equal(race.filter(response => response.ok).length, 1);
assert.match(await race.find(response => !response.ok).text(), /ya tiene una fabricacion confirmada/);
const [manufacturing, moves, ledger] = await Promise.all(["manufacturing", "stock_moves", "finance_entries"].map(table => rows(`imperio_v2_${table}`)));
assert.equal(manufacturing.length, 1);
assert.equal(moves.length, 1);
assert.equal(Number(moves[0].quantity), -2);
assert.equal(ledger.length, 1);
assert.equal(Number(ledger[0].amount), 120);
assert.equal(ledger[0].kind, "income");
console.log("Supabase concurrency: one manufacturing confirmation, one stock movement, one payment.");
