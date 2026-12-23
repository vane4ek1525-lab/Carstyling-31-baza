const VAULT_IDB_KEY = "secure-vault";
const LEGACY_KEYS = [
  "carstyling31-gh-config",
  "carstyling31-pending-sync",
  "carstyling31-clients",
  "carstyling31-appointments",
  "carstyling31-studio",
  "carstyling31-neon-color",
  "carstyling31-ui-settings",
  "carstyling31-ui-settings-updated-at",
];

type VaultEnvelope = { version: 1; salt: string; iv: string; ciphertext: string };
type EncryptedValue = { __secureVault: true; iv: string; ciphertext: string };

const encoder = new TextEncoder();
const decoder = new TextDecoder();
let activeKey: CryptoKey | null = null;
let values: Record<string, string> = {};
let writeQueue: Promise<void> = Promise.resolve();
let writeTimer: ReturnType<typeof setTimeout> | null = null;
let currentSalt = "";

function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function base64ToBytes(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function ensureCrypto() {
  if (!globalThis.crypto?.subtle || !globalThis.crypto.getRandomValues) {
    throw new Error("На этом устройстве недоступно безопасное шифрование. Откройте приложение в поддерживаемом браузере.");
  }
}

async function deriveKey(pin: string, salt: BufferSource) {
  ensureCrypto();
  const material = await crypto.subtle.importKey("raw", encoder.encode(pin), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 310000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function encryptText(text: string, key: CryptoKey) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(text));
  return { iv: bytesToBase64(iv), ciphertext: bytesToBase64(new Uint8Array(ciphertext)) };
}

async function decryptText(iv: string, ciphertext: string, key: CryptoKey) {
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64ToBytes(iv) },
    key,
    base64ToBytes(ciphertext),
  );
  return decoder.decode(plain);
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("carstyling31", 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains("kv")) request.result.createObjectStore("kv");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Не удалось открыть локальное хранилище."));
  });
}

async function readVaultEnvelope(): Promise<VaultEnvelope | null> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction("kv").objectStore("kv").get(VAULT_IDB_KEY);
    request.onsuccess = () => resolve((request.result as VaultEnvelope) || null);
    request.onerror = () => reject(request.error || new Error("Не удалось прочитать локальную защиту."));
  });
}

function persistSnapshot(snapshot: string, key: CryptoKey) {
  writeQueue = writeQueue.catch(() => undefined).then(async () => {
    const encrypted = await encryptText(snapshot, key);
    const envelope: VaultEnvelope = {
      version: 1,
      salt: currentSalt,
      iv: encrypted.iv,
      ciphertext: encrypted.ciphertext,
    };
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("kv", "readwrite");
      tx.objectStore("kv").put(envelope, VAULT_IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("Не удалось сохранить зашифрованную защиту."));
      tx.onabort = () => reject(tx.error || new Error("Сохранение защиты было прервано."));
    });
  });
  return writeQueue;
}

export async function hasSecureVault() {
  return Boolean(await readVaultEnvelope());
}

export async function createSecureVault(pin: string) {
  if (pin.length < 8) throw new Error("Код доступа должен содержать не менее 8 символов.");
  if (await hasSecureVault()) throw new Error("Защита уже настроена. Введите существующий код.");
  ensureCrypto();

  const imported: Record<string, string> = {};
  for (const key of LEGACY_KEYS) {
    const value = localStorage.getItem(key);
    if (value !== null) imported[key] = value;
  }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  currentSalt = bytesToBase64(salt);
  activeKey = await deriveKey(pin, salt);
  values = imported;
  await persistSnapshot(JSON.stringify(values), activeKey);

  // Remove legacy plaintext only after the encrypted vault has been written successfully.
  for (const key of LEGACY_KEYS) localStorage.removeItem(key);
}

export async function unlockSecureVault(pin: string) {
  ensureCrypto();
  const envelope = await readVaultEnvelope();
  if (!envelope) throw new Error("Локальная защита ещё не настроена.");
  if (envelope.version !== 1 || !envelope.salt || !envelope.iv || !envelope.ciphertext) {
    throw new Error("Зашифрованное хранилище повреждено или имеет неизвестный формат.");
  }

  const salt = base64ToBytes(envelope.salt);
  const key = await deriveKey(pin, salt);
  try {
    const plain = await decryptText(envelope.iv, envelope.ciphertext, key);
    const parsed = JSON.parse(plain);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid");
    values = parsed as Record<string, string>;
    activeKey = key;
    currentSalt = envelope.salt;
  } catch {
    throw new Error("Неверный код доступа.");
  }
}

export function secureGetItem(key: string): string | null {
  return activeKey ? values[key] ?? null : null;
}

export function secureSetItem(key: string, value: string) {
  if (!activeKey) throw new Error("Хранилище заблокировано. Сначала введите код доступа.");
  values[key] = value;
  schedulePersist();
}

export function secureRemoveItem(key: string) {
  if (!activeKey) return;
  delete values[key];
  schedulePersist();
}

function schedulePersist() {
  if (!activeKey) return;
  if (writeTimer) clearTimeout(writeTimer);
  const key = activeKey;
  const snapshot = JSON.stringify(values);
  writeTimer = setTimeout(() => {
    writeTimer = null;
    void persistSnapshot(snapshot, key).catch(() => undefined);
  }, 20);
}

export async function flushSecureVault() {
  if (writeTimer) {
    clearTimeout(writeTimer);
    writeTimer = null;
  }
  if (activeKey) await persistSnapshot(JSON.stringify(values), activeKey);
  await writeQueue;
}

export async function lockSecureVault() {
  await flushSecureVault();
  activeKey = null;
  values = {};
  currentSalt = "";
}

export function discardSecureVaultUnlock() {
  activeKey = null;
  values = {};
  currentSalt = "";
}

export async function resetSecureVault() {
  const db = await openVaultDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("kv", "readwrite");
    tx.objectStore("kv").delete(VAULT_IDB_KEY);
    tx.objectStore("kv").delete("remote");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Не удалось сбросить локальное хранилище."));
    tx.onabort = () => reject(tx.error || new Error("Сброс локального хранилища был прерван."));
  });
  activeKey = null;
  values = {};
  currentSalt = "";
}

export async function encryptLocalValue(value: unknown): Promise<EncryptedValue> {
  if (!activeKey) throw new Error("Хранилище заблокировано.");
  const encrypted = await encryptText(JSON.stringify(value), activeKey);
  return { __secureVault: true, ...encrypted };
}

export async function decryptLocalValue<T>(value: EncryptedValue): Promise<T> {
  if (!activeKey || !value?.__secureVault) throw new Error("Не удалось открыть локальную копию.");
  return JSON.parse(await decryptText(value.iv, value.ciphertext, activeKey)) as T;
}

export function isEncryptedLocalValue(value: unknown): value is EncryptedValue {
  return Boolean(value && typeof value === "object" && (value as EncryptedValue).__secureVault === true);
}
