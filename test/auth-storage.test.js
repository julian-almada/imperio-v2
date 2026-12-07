import test from "node:test";
import assert from "node:assert/strict";
import { authStorage, KEEP_SESSION_KEY } from "../src/state/authStorage.js";

function memoryStorage() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key)
  };
}

test("persistent auth is opt-in and recovery links use tab storage", () => {
  const local = memoryStorage(), tab = memoryStorage();
  const storage = authStorage(local, tab);
  storage.setItem("token", "temporary");
  assert.equal(local.getItem("token"), null);
  assert.equal(tab.getItem("token"), "temporary");
  local.setItem(KEEP_SESSION_KEY, "yes");
  storage.setItem("token", "persistent");
  assert.equal(tab.getItem("token"), null);
  assert.equal(local.getItem("token"), "persistent");
  authStorage(local, tab, true).setItem("token", "recovery");
  assert.equal(local.getItem("token"), null);
  assert.equal(storage.getItem("token"), "recovery");
  storage.removeItem("token");
  assert.equal(storage.getItem("token"), null);
});
