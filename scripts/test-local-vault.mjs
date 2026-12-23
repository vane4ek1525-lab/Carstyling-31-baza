import assert from "node:assert/strict";
import { readFile, writeFile, unlink } from "node:fs/promises";
import { transform } from "esbuild";
import { webcrypto } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";

class MemoryStorage {
  values = new Map();
  get length() { return this.values.size; }
  key(index) { return [...this.values.keys()][index] ?? null; }
  getItem(key) { return this.values.has(key) ? this.values.get(key) : null; }
  setItem(key, value) { this.values.set(String(key), String(value)); }
  removeItem(key) { this.values.delete(key); }
}

class MemoryTransaction {
  oncomplete = null;
  onerror = null;
  onabort = null;
  completionScheduled = false;
  constructor(store) { this.store = store; }
  objectStore() {
    return {
      get: key => {
        const request = { result: undefined, onsuccess: null, onerror: null };
        queueMicrotask(() => {
          request.result = this.store.get(key);
          request.onsuccess?.();
        });
        return request;
      },
      put: (value, key) => {
        this.store.set(key, value);
        this.complete();
      },
      delete: key => {
        this.store.delete(key);
        this.complete();
      },
    };
  }
  complete() {
    if (this.completionScheduled) return;
    this.completionScheduled = true;
    queueMicrotask(() => this.oncomplete?.());
  }
}

class MemoryDatabase {
  stores = new Map();
  objectStoreNames = { contains: name => this.stores.has(name) };
  createObjectStore(name) {
    this.stores.set(name, new Map());
    return this.stores.get(name);
  }
  transaction() {
    const store = this.stores.get("kv");
    if (!store) throw new Error("Missing kv object store");
    return new MemoryTransaction(store);
  }
}

const database = new MemoryDatabase();
if (!globalThis.crypto?.subtle) Object.defineProperty(globalThis, "crypto", { configurable: true, value: webcrypto });
if (!globalThis.localStorage) Object.defineProperty(globalThis, "localStorage", { configurable: true, value: new MemoryStorage() });
if (!globalThis.indexedDB) Object.defineProperty(globalThis, "indexedDB", {
  configurable: true,
  value: {
    open() {
      const request = { result: null, onsuccess: null, onerror: null, onupgradeneeded: null };
      queueMicrotask(() => {
        request.result = database;
        if (!database.objectStoreNames.contains("kv")) request.onupgradeneeded?.();
        request.onsuccess?.();
      });
      return request;
    },
  },
});

const sourceUrl = new URL("../src/lib/secure-storage.ts", import.meta.url);
const tempPath = fileURLToPath(new URL("../.tmp-secure-storage-test.mjs", import.meta.url));
const source = await readFile(sourceUrl, "utf8");
const compiled = await transform(source, { loader: "ts", format: "esm", target: "es2022" });

try {
  await writeFile(tempPath, compiled.code, "utf8");
  const vault = await import(pathToFileURL(tempPath).href + "?local-vault-test");
  const pin = "Strong-local-code-2026";
  const config = { repo: "owner/private-data", token: "test-secret-token", path: "data.json" };
  const clients = [{ id: 501, name: "Test client" }];

  localStorage.setItem("carstyling31-gh-config", JSON.stringify(config));
  localStorage.setItem("carstyling31-clients", JSON.stringify(clients));
  localStorage.setItem("carstyling31-pending-sync", JSON.stringify({ marker: "offline-change" }));

  await vault.createSecureVault(pin);
  assert.equal(await vault.hasSecureVault(), true);
  assert.equal(localStorage.getItem("carstyling31-gh-config"), null);
  assert.equal(localStorage.getItem("carstyling31-clients"), null);

  const envelope = database.stores.get("kv").get("secure-vault");
  assert.ok(envelope?.ciphertext);
  assert.doesNotMatch(JSON.stringify(envelope), /test-secret-token|Test client/);
  assert.deepEqual(JSON.parse(vault.secureGetItem("carstyling31-gh-config")), config);
  assert.deepEqual(JSON.parse(vault.secureGetItem("carstyling31-clients")), clients);

  vault.secureSetItem("carstyling31-pending-sync", JSON.stringify({ marker: "new-offline-change" }));
  await vault.flushSecureVault();
  await vault.lockSecureVault();
  assert.equal(vault.secureGetItem("carstyling31-gh-config"), null);

  await assert.rejects(() => vault.unlockSecureVault("Wrong-code-2026"), /Неверный код доступа/);
  await vault.unlockSecureVault(pin);
  assert.deepEqual(JSON.parse(vault.secureGetItem("carstyling31-pending-sync")), { marker: "new-offline-change" });

  const cached = { clients, appointments: [], updatedAt: "2026-12-24T00:00:00.000Z" };
  const encryptedCache = await vault.encryptLocalValue(cached);
  assert.equal(encryptedCache.__secureVault, true);
  assert.doesNotMatch(JSON.stringify(encryptedCache), /Test client/);
  assert.deepEqual(await vault.decryptLocalValue(encryptedCache), cached);

  await vault.resetSecureVault();
  assert.equal(await vault.hasSecureVault(), false);
  assert.equal(database.stores.get("kv").has("remote"), false);
  console.log("Local vault tests passed: legacy migration, encrypted token/data, lock/unlock, wrong-code rejection, cache encryption, and reset.");
} finally {
  await unlink(tempPath).catch(() => undefined);
}
