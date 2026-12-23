import assert from "node:assert/strict";
import { readFile, writeFile, unlink } from "node:fs/promises";
import { transform } from "esbuild";

class MemoryStorage {
  values = new Map();
  get length() { return this.values.size; }
  key(index) { return [...this.values.keys()][index] ?? null; }
  getItem(key) { return this.values.has(key) ? this.values.get(key) : null; }
  setItem(key, value) { this.values.set(String(key), String(value)); }
  removeItem(key) { this.values.delete(key); }
}

Object.defineProperty(globalThis, "localStorage", { configurable: true, value: new MemoryStorage() });
const sourceUrl = new URL("../src/lib/secure-storage.ts", import.meta.url);
const testModuleUrl = new URL("../.tmp-secure-storage-test.mjs", import.meta.url);
const source = await readFile(sourceUrl, "utf8");
const compiled = await transform(source, { loader: "ts", format: "esm", target: "es2022" });

try {
  await writeFile(testModuleUrl, compiled.code, "utf8");
  const first = await import(testModuleUrl.href + "?first");
  localStorage.setItem("carstyling31-gh-config", JSON.stringify({ repo: "owner/private-data", token: "test-secret-token" }));
  localStorage.setItem("carstyling31-clients", JSON.stringify([{ id: 501, name: "Test client" }]));
  await first.setupVault("123456");

  assert.equal(first.hasSecureVault(), true);
  assert.equal(first.isVaultUnlocked(), true);
  assert.match(localStorage.getItem("carstyling31-gh-config"), /^enc:v1:/);
  assert.doesNotMatch(localStorage.getItem("carstyling31-gh-config"), /test-secret-token/);
  assert.deepEqual(JSON.parse(first.secureStorage.getItem("carstyling31-clients")), [{ id: 501, name: "Test client" }]);

  first.secureStorage.setItem("carstyling31-pending-sync", JSON.stringify({ marker: "offline-change" }));
  const second = await import(testModuleUrl.href + "?second");
  await second.unlockVault("123456");
  assert.deepEqual(JSON.parse(second.secureStorage.getItem("carstyling31-gh-config")), { repo: "owner/private-data", token: "test-secret-token" });
  assert.deepEqual(JSON.parse(second.secureStorage.getItem("carstyling31-pending-sync")), { marker: "offline-change" });
  second.lockVault();
  assert.equal(second.isVaultUnlocked(), false);
  assert.equal(second.secureStorage.getItem("carstyling31-gh-config"), null);
  await second.unlockVault("123456");
  assert.equal(second.isVaultUnlocked(), true);

  const third = await import(testModuleUrl.href + "?wrong-pin");
  await assert.rejects(() => third.unlockVault("000000"), /Неверный PIN/);

  const idbValue = second.encryptLocalValue(JSON.stringify({ cached: true }), "indexeddb:remote");
  assert.deepEqual(JSON.parse(second.decryptLocalValue(idbValue, "indexeddb:remote")), { cached: true });
  assert.throws(() => second.decryptLocalValue(idbValue, "indexeddb:other"));

  console.log("Local vault tests passed: migration, encryption at rest, unlock, wrong-PIN rejection, and context authentication.");
} finally {
  await unlink(testModuleUrl).catch(() => undefined);
}
