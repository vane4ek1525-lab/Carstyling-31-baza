import { gcm } from "@noble/ciphers/aes.js";
import { bytesToHex, hexToBytes, randomBytes } from "@noble/ciphers/utils.js";
import { scryptAsync } from "@noble/hashes/scrypt.js";

const PREFIX = "carstyling31-";
const META_KEY = "carstyling31-vault-meta";
const CONFIG_KEY = "carstyling31-gh-config";
const CHECK_TEXT = "CARSTYLING31_LOCAL_VAULT_V1";
const SCRYPT_OPTIONS = { N: 2 ** 16, r: 8, p: 1, dkLen: 32, maxmem: 128 * 8 * (2 ** 16 + 2) };

type VaultMetadata = {
  version: 1;
  salt: string;
  checkNonce: string;
  checkCipher: string;
};

let activeKey: Uint8Array | null = null;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function readMetadata(): VaultMetadata | null {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as VaultMetadata;
    return value?.version === 1 && value.salt && value.checkNonce && value.checkCipher ? value : null;
  } catch {
    return null;
  }
}

async function deriveKey(pin: string, salt: Uint8Array) {
  return scryptAsync(pin, salt, SCRYPT_OPTIONS);
}

function toBase64(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function fromBase64(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function encryptWithKey(value: string, key: Uint8Array, context: string) {
  const nonce = randomBytes(12);
  const cipher = gcm(key, nonce, encoder.encode(context));
  const encrypted = cipher.encrypt(encoder.encode(value));
  return `enc:v1:${bytesToHex(nonce)}:${toBase64(encrypted)}`;
}

function decryptWithKey(value: string, key: Uint8Array, context: string) {
  const parts = value.split(":");
  if (parts.length !== 4 || parts[0] !== "enc" || parts[1] !== "v1") {
    throw new Error("Неверный формат зашифрованных локальных данных");
  }
  const nonce = hexToBytes(parts[2]);
  const encrypted = fromBase64(parts[3]);
  return decoder.decode(gcm(key, nonce, encoder.encode(context)).decrypt(encrypted));
}

function migratePlaintextKeys() {
  if (!activeKey) throw new Error("Локальное хранилище заблокировано");
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && key.startsWith(PREFIX) && key !== META_KEY) keys.push(key);
  }
  for (const key of keys) {
    const raw = localStorage.getItem(key);
    if (raw === null || raw.startsWith("enc:v1:")) continue;
    localStorage.setItem(key, encryptWithKey(raw, activeKey, key));
  }
}

export function hasSecureVault() {
  return localStorage.getItem(META_KEY) !== null;
}

export function hasStoredGithubConfig() {
  return localStorage.getItem(CONFIG_KEY) !== null;
}

export function isVaultUnlocked() {
  return activeKey !== null;
}

export function lockVault() {
  activeKey = null;
}

export async function setupVault(pin: string) {
  if (!/^\d{6}$/.test(pin)) throw new Error("PIN должен состоять ровно из 6 цифр");
  if (localStorage.getItem(META_KEY)) throw new Error("Локальный PIN уже настроен");
  const salt = randomBytes(16);
  const key = await deriveKey(pin, salt);
  const checkNonce = randomBytes(12);
  const checkCipher = gcm(key, checkNonce).encrypt(encoder.encode(CHECK_TEXT));
  const metadata: VaultMetadata = {
    version: 1,
    salt: bytesToHex(salt),
    checkNonce: bytesToHex(checkNonce),
    checkCipher: bytesToHex(checkCipher),
  };
  localStorage.setItem(META_KEY, JSON.stringify(metadata));
  activeKey = key;
  migratePlaintextKeys();
}

export async function unlockVault(pin: string) {
  if (!/^\d{6}$/.test(pin)) throw new Error("Введите PIN из 6 цифр");
  const metadata = readMetadata();
  if (!metadata) throw new Error("Настройки локального PIN не найдены");
  const key = await deriveKey(pin, hexToBytes(metadata.salt));
  try {
    const check = gcm(key, hexToBytes(metadata.checkNonce)).decrypt(hexToBytes(metadata.checkCipher));
    if (decoder.decode(check) !== CHECK_TEXT) throw new Error("PIN не подходит");
  } catch {
    throw new Error("Неверный PIN");
  }
  activeKey = key;
  migratePlaintextKeys();
}

export function encryptLocalValue(value: string, context: string) {
  if (!activeKey) throw new Error("Локальное хранилище заблокировано");
  return encryptWithKey(value, activeKey, context);
}

export function decryptLocalValue(value: string, context: string) {
  if (!activeKey) throw new Error("Локальное хранилище заблокировано");
  return decryptWithKey(value, activeKey, context);
}

export const secureStorage = {
  getItem(key: string): string | null {
    if (!key.startsWith(PREFIX) || key === META_KEY) {
      throw new Error("Недопустимый ключ защищённого хранилища");
    }
    if (!activeKey) return null;
    const raw = localStorage.getItem(key);
    if (raw === null) return null;
    if (raw.startsWith("enc:v1:")) return decryptWithKey(raw, activeKey, key);
    const encrypted = encryptWithKey(raw, activeKey, key);
    localStorage.setItem(key, encrypted);
    return raw;
  },
  setItem(key: string, value: string) {
    if (!key.startsWith(PREFIX) || key === META_KEY) {
      throw new Error("Недопустимый ключ защищённого хранилища");
    }
    if (!activeKey) throw new Error("Сначала разблокируйте приложение PIN-кодом");
    localStorage.setItem(key, encryptWithKey(value, activeKey, key));
  },
  removeItem(key: string) {
    localStorage.removeItem(key);
  },
};
