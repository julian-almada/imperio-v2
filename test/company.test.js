import test from "node:test";
import assert from "node:assert/strict";
import { companyApi, companyForProjectSave } from "../src/state/company.js";
import { financeTotals, projectEntries } from "../src/state/companyLedger.js";

test("cloud saves stay in the linked company and never choose an ambiguous destination", () => {
  const owner = { company_id: "a", role: "owner" };
  const editor = { company_id: "b", role: "editor" };
  const reader = { company_id: "c", role: "viewer" };
  assert.equal(companyForProjectSave([owner, reader]), "a");
  assert.equal(companyForProjectSave([owner, editor], { company_id: "b" }), "b");
  assert.throws(() => companyForProjectSave([owner, reader], { company_id: "c" }), /permiso/);
  assert.throws(() => companyForProjectSave([owner, editor]), /varias empresas/);
  assert.throws(() => companyForProjectSave([reader]), /Propietario o Editor/);
});

test("project ledger separates unassigned movements and totals amounts in cents", () => {
  const entries = [
    { project_id: "a", kind: "income", amount: "0.10" },
    { project_id: "a", kind: "income", amount: "0.20" },
    { project_id: "a", kind: "expense", amount: "0.15" },
    { project_id: null, kind: "expense", amount: "30.99" },
    { project_id: "b", kind: "income", amount: "100.00" }
  ];
  assert.deepEqual(financeTotals(projectEntries(entries, "a")), { income: 0.3, expenses: 0.15, balance: 0.15 });
  assert.deepEqual(projectEntries(entries, ""), [entries[3]]);
  assert.equal(projectEntries(entries, "all").length, 5);
});

test("chat query is scoped to the company and both directions of the selected conversation", async () => {
  const calls = [];
  const query = {
    select() { return this; },
    eq(...args) { calls.push(args); return this; },
    or(filter) { calls.push(filter); return this; },
    order() { return this; },
    limit() { return { data: [], error: null }; }
  };
  await companyApi({ from: () => query }).conversation("team", "me", "peer");
  assert.deepEqual(calls, [
    ["company_id", "team"],
    "and(author_id.eq.me,recipient_id.eq.peer),and(author_id.eq.peer,recipient_id.eq.me)"
  ]);
});

test("shared saves use the revision originally opened and reject stale writes", async () => {
  let request;
  const api = companyApi({
    rpc(name, args) {
      request = { name, args };
      return { data: [], error: null };
    }
  });
  await assert.rejects(api.saveProject("team", { id: "project", revision: 4 }, "Updated", {}), /otro equipo/);
  assert.equal(request.name, "imperio_v2_save_project");
  assert.deepEqual(request.args, {
    p_company: "team", p_project: "project", p_revision: 4, p_name: "Updated", p_data: {}
  });
});
