import { secureStorage, encryptLocalValue, decryptLocalValue, isVaultUnlocked } from "./secure-storage";
// Хранилище данных в приватном репозитории GitHub (файл data.json) через GitHub API.
export type GhConfig = { repo: string; token: string; path: string };
export type RemoteData = {
  clients: any[];
  appointments: any[];
  studioSettings: unknown | null;
  neonColor: string;
  uiSettings?: unknown | null;
  uiSettingsUpdatedAt?: string | null;
  updatedAt: string;
};
export type Payload = Omit<RemoteData, "updatedAt">;

const API = "https://api.github.com";
const CFG_KEY = "carstyling31-gh-config";
const TIMEOUT_MS = 20000;

export function loadConfig(): GhConfig | null {
  try {
    const v = JSON.parse(secureStorage.getItem(CFG_KEY) || "null");
    return v && v.repo && v.token ? { repo: v.repo, token: v.token, path: v.path || "data.json" } : null;
  } catch {
    return null;
  }
}
export function storeConfig(cfg: GhConfig | null) {
  if (cfg) secureStorage.setItem(CFG_KEY, JSON.stringify(cfg));
  else secureStorage.removeItem(CFG_KEY);
}

// ---- IndexedDB: офлайн-копия облачных данных ----
function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("carstyling31", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("kv");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function cacheGet(): Promise<RemoteData | null> {
  if (!isVaultUnlocked()) return null;
  try {
    const db = await openDb();
    return await new Promise(resolve => {
      const r = db.transaction("kv").objectStore("kv").get("remote");
      r.onsuccess = () => {
        const value = r.result;
        if (typeof value === "string" && value.startsWith("enc:v1:")) {
          try { resolve(JSON.parse(decryptLocalValue(value, "indexeddb:remote")) as RemoteData); }
          catch { resolve(null); }
          return;
        }
        if (value && typeof value === "object") {
          const legacy = value as RemoteData;
          void cacheSet(legacy).then(() => resolve(legacy));
          return;
        }
        resolve(null);
      };
      r.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}
export async function cacheSet(data: RemoteData | null) {
  try {
    const db = await openDb();
    await new Promise<void>(resolve => {
      const tx = db.transaction("kv", "readwrite");
      if (data && isVaultUnlocked()) {
        tx.objectStore("kv").put(encryptLocalValue(JSON.stringify(data), "indexeddb:remote"), "remote");
      } else if (!data) {
        tx.objectStore("kv").delete("remote");
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    /* кэш необязателен */
  }
}

// ---- утилиты ----
export class GhError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
  }
}
function b64encode(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
  return btoa(bin);
}
function b64decode(b64: string): string {
  const bin = atob(b64.replace(/\s/g, ""));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}
async function call(cfg: GhConfig, path: string, init: RequestInit = {}, extra: Record<string, string> = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(API + path, {
      ...init,
      cache: "no-store",
      signal: ctrl.signal,
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        Accept: "application/vnd.github+json",
        ...((init.headers as Record<string, string> | undefined) || {}),
        ...extra,
      },
    });
  } catch {
    throw new GhError("Нет связи с GitHub", 0);
  } finally {
    clearTimeout(timer);
  }
}
async function fail(res: Response): Promise<never> {
  if (res.status === 401) throw new GhError("Токен недействителен или истёк", 401);
  if (res.status === 403 || res.status === 429) throw new GhError("Доступ запрещён или превышен лимит запросов GitHub", res.status);
  if (res.status === 404) throw new GhError("Репозиторий или файл не найден. Проверьте имя репозитория и права токена", 404);
  throw new GhError(`Ошибка GitHub (${res.status})`, res.status);
}

// ---- состояние файла в облаке ----
let lastSha: string | null = null;
let lastEtag: string | null = null;
export function resetMeta() {
  lastSha = null;
  lastEtag = null;
}
export function getEtag() {
  return lastEtag;
}

export type Fetched = { notModified: true } | { notModified: false; data: RemoteData | null };

export async function fetchRemote(cfg: GhConfig, useEtag: boolean): Promise<Fetched> {
  const url = `/repos/${cfg.repo}/contents/${encodeURI(cfg.path)}`;
  const res = await call(cfg, url, {}, useEtag && lastEtag ? { "If-None-Match": lastEtag } : {});
  if (res.status === 304) return { notModified: true };
  if (res.status === 404) {
    lastSha = null;
    lastEtag = null;
    return { notModified: false, data: null };
  }
  if (!res.ok) return fail(res);
  const j = await res.json();
  let text: string;
  if (typeof j.content === "string" && j.content.length > 0 && j.encoding === "base64") {
    text = b64decode(j.content);
  } else {
    const blob = await call(cfg, `/repos/${cfg.repo}/git/blobs/${j.sha}`);
    if (!blob.ok) return fail(blob);
    text = b64decode((await blob.json()).content);
  }
  lastSha = j.sha;
  lastEtag = res.headers.get("ETag");
  return { notModified: false, data: JSON.parse(text) as RemoteData };
}

function mergeById<T extends { id: number }>(remote: T[], local: T[]) {
  const map = new Map(remote.map(item => [item.id, item]));
  local.forEach(item => map.set(item.id, item));
  return [...map.values()];
}
function mergePayload(remote: RemoteData, local: Payload): Payload {
  return {
    clients: mergeById(remote.clients || [], local.clients),
    appointments: mergeById(remote.appointments || [], local.appointments),
    studioSettings: local.studioSettings ?? remote.studioSettings ?? null,
    neonColor: local.neonColor || remote.neonColor,
    uiSettings: local.uiSettingsUpdatedAt && (!remote.uiSettingsUpdatedAt || local.uiSettingsUpdatedAt > remote.uiSettingsUpdatedAt) ? local.uiSettings : remote.uiSettings ?? local.uiSettings ?? null,
    uiSettingsUpdatedAt: local.uiSettingsUpdatedAt && (!remote.uiSettingsUpdatedAt || local.uiSettingsUpdatedAt > remote.uiSettingsUpdatedAt) ? local.uiSettingsUpdatedAt : remote.uiSettingsUpdatedAt ?? local.uiSettingsUpdatedAt ?? null,
  };
}

export async function pushRemote(cfg: GhConfig, payload: Payload): Promise<RemoteData> {
  let current = payload;
  if (lastSha === null) {
    const r = await fetchRemote(cfg, false);
    if (!r.notModified && r.data) current = mergePayload(r.data, current);
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    const body: RemoteData = { ...current, updatedAt: new Date().toISOString() };
    const res = await call(cfg, `/repos/${cfg.repo}/contents/${encodeURI(cfg.path)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: "Синхронизация данных",
        content: b64encode(JSON.stringify(body)),
        ...(lastSha ? { sha: lastSha } : {}),
      }),
    });
    if (res.ok) {
      const j = await res.json();
      lastSha = j.content?.sha ?? null;
      lastEtag = null;
      return body;
    }
    if (res.status === 409 || res.status === 422) {
      // файл изменился на другом устройстве: забираем свежую версию и объединяем
      const r = await fetchRemote(cfg, false);
      if (!r.notModified && r.data) current = mergePayload(r.data, current);
      continue;
    }
    await fail(res);
  }
  throw new GhError("Не удалось сохранить: данные одновременно меняются на другом устройстве", 409);
}

export async function checkRepo(cfg: GhConfig) {
  const res = await call(cfg, `/repos/${cfg.repo}`);
  if (!res.ok) return fail(res);
  const j = await res.json();
  if (!j.private) throw new GhError("Репозиторий с данными должен быть приватным, в нём хранятся данные клиентов", 0);
  if (j.permissions && !j.permissions.push) throw new GhError("У токена нет права записи в этот репозиторий (нужно Contents: Read and write)", 403);
}


export type StaffShareConfig = {
  enabled: boolean;
  token: string;
  updatedAt?: string;
};

async function readStaffShareFile(cfg: GhConfig): Promise<{ value: StaffShareConfig | null; sha: string | null }> {
  const res = await call(cfg, `/repos/${cfg.repo}/contents/staff-share.json`);
  if (res.status === 404) return { value: null, sha: null };
  if (!res.ok) return fail(res);
  const file = await res.json();
  let content: string;
  if (typeof file.content === "string" && file.content && file.encoding === "base64") {
    content = b64decode(file.content);
  } else {
    const blob = await call(cfg, `/repos/${cfg.repo}/git/blobs/${file.sha}`);
    if (!blob.ok) return fail(blob);
    content = b64decode((await blob.json()).content);
  }
  const parsed = JSON.parse(content) as Partial<StaffShareConfig>;
  return {
    value: {
      enabled: parsed.enabled === true,
      token: typeof parsed.token === "string" && /^[a-f0-9]{64}$/.test(parsed.token) ? parsed.token : "",
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : undefined,
    },
    sha: file.sha,
  };
}

export async function fetchStaffShareConfig(cfg: GhConfig): Promise<StaffShareConfig> {
  const result = await readStaffShareFile(cfg);
  return result.value || { enabled: false, token: "" };
}

export async function saveStaffShareConfig(cfg: GhConfig, next: StaffShareConfig): Promise<StaffShareConfig> {
  if (next.enabled && !/^[a-f0-9]{64}$/.test(next.token)) {
    throw new GhError("Не удалось создать защищённый ключ ссылки.", 400);
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    const current = await readStaffShareFile(cfg);
    const value: StaffShareConfig = {
      enabled: next.enabled === true,
      token: next.enabled ? next.token : "",
      updatedAt: new Date().toISOString(),
    };
    const content = b64encode(JSON.stringify(value));
    const res = await call(cfg, `/repos/${cfg.repo}/contents/staff-share.json`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: "Обновить ссылку расписания для сотрудника",
        content,
        ...(current.sha ? { sha: current.sha } : {}),
      }),
    });
    if (res.ok) return value;
    if (res.status === 409 || res.status === 422) continue;
    await fail(res);
  }
  throw new GhError("Не удалось сохранить настройки ссылки сотрудника. Повторите попытку.", 409);
}


export type DemoShareConfig = { enabled: boolean; token: string; updatedAt?: string };
async function readDemoShareFile(cfg: GhConfig): Promise<{ value: DemoShareConfig | null; sha: string | null }> {
  const res = await call(cfg, `/repos/${cfg.repo}/contents/demo-share.json`);
  if (res.status === 404) return { value: null, sha: null };
  if (!res.ok) return fail(res);
  const file = await res.json();
  let content: string;
  if (typeof file.content === "string" && file.content && file.encoding === "base64") content = b64decode(file.content);
  else {
    const blob = await call(cfg, `/repos/${cfg.repo}/git/blobs/${file.sha}`);
    if (!blob.ok) return fail(blob);
    content = b64decode((await blob.json()).content);
  }
  const parsed = JSON.parse(content) as Partial<DemoShareConfig>;
  return { value: { enabled: parsed.enabled === true, token: typeof parsed.token === "string" && /^[a-f0-9]{64}$/.test(parsed.token) ? parsed.token : "", updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : undefined }, sha: file.sha };
}
export async function fetchDemoShareConfig(cfg: GhConfig): Promise<DemoShareConfig> {
  const result = await readDemoShareFile(cfg);
  return result.value || { enabled: false, token: "" };
}
export async function saveDemoShareConfig(cfg: GhConfig, next: DemoShareConfig): Promise<DemoShareConfig> {
  if (next.enabled && !/^[a-f0-9]{64}$/.test(next.token)) throw new GhError("Не удалось создать защищённый ключ демоссылки.", 400);
  for (let attempt = 0; attempt < 5; attempt++) {
    const current = await readDemoShareFile(cfg);
    const value: DemoShareConfig = { enabled: next.enabled === true, token: next.enabled ? next.token : "", updatedAt: new Date().toISOString() };
    const res = await call(cfg, `/repos/${cfg.repo}/contents/demo-share.json`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Обновить временную демоссылку CARSTYLING 31", content: b64encode(JSON.stringify(value)), ...(current.sha ? { sha: current.sha } : {}) }),
    });
    if (res.ok) return value;
    if (res.status === 409 || res.status === 422) continue;
    await fail(res);
  }
  throw new GhError("Не удалось сохранить настройки демоссылки. Повторите попытку.", 409);
}

export type TelegramDeliveryRecord = {
  status: "sent" | "failed" | "pending";
  sent_at?: string;
  attempted_at?: string;
  error?: string;
};
export type TelegramState = {
  connections?: Record<string, { chat_id: number | string; code?: string }>;
  sent?: string[];
  deliveries?: Record<string, TelegramDeliveryRecord>;
  manualQueue?: Array<{ request_id: string; appointment_id?: number; requested_at: string; event_type?: "ready" | "review"; client_id?: number; work_id?: number; not_before?: string }>;
};

async function readTelegramState(cfg: GhConfig): Promise<{ state: TelegramState; sha: string | null }> {
  const path = `/repos/${cfg.repo}/contents/telegram-state.json`;
  const res = await call(cfg, path);
  if (res.status === 404) return { state: {}, sha: null };
  if (!res.ok) return fail(res);
  const j = await res.json();
  let text: string;
  if (typeof j.content === "string" && j.content.length > 0 && j.encoding === "base64") {
    text = b64decode(j.content);
  } else {
    const blob = await call(cfg, `/repos/${cfg.repo}/git/blobs/${j.sha}`);
    if (!blob.ok) return fail(blob);
    text = b64decode((await blob.json()).content);
  }
  const parsed = JSON.parse(text);
  return { state: parsed && typeof parsed === "object" ? parsed as TelegramState : {}, sha: j.sha };
}

async function updateTelegramState(cfg: GhConfig, update: (state: TelegramState) => TelegramState): Promise<TelegramState> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const current = await readTelegramState(cfg);
    const next = update(current.state);
    const res = await call(cfg, `/repos/${cfg.repo}/contents/telegram-state.json`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: "Обновить состояние Telegram-напоминаний",
        content: b64encode(JSON.stringify(next)),
        ...(current.sha ? { sha: current.sha } : {}),
      }),
    });
    if (res.ok) return next;
    if (res.status === 409 || res.status === 422) continue;
    await fail(res);
  }
  throw new GhError("Не удалось обновить состояние Telegram. Повторите попытку.", 409);
}

export async function fetchTelegramState(cfg: GhConfig): Promise<TelegramState> {
  return (await readTelegramState(cfg)).state;
}

export async function queueTelegramReminder(cfg: GhConfig, appointmentId: number): Promise<TelegramState> {
  return updateTelegramState(cfg, state => {
    const queue = Array.isArray(state.manualQueue) ? [...state.manualQueue] : [];
    const alreadyQueued = queue.some(item => Number(item.appointment_id) === appointmentId);
    if (!alreadyQueued) {
      const requestId = typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      queue.push({ request_id: requestId, appointment_id: appointmentId, requested_at: new Date().toISOString() });
    }
    return { ...state, manualQueue: queue };
  });
}


export async function queueTelegramWorkEvent(cfg: GhConfig, clientId: number, workId: number, eventType: "ready" | "review", delayMs = 0): Promise<TelegramState> {
  return updateTelegramState(cfg, state => {
    const queue = Array.isArray(state.manualQueue) ? [...state.manualQueue] : [];
    const alreadyQueued = queue.some(item => item.event_type === eventType && Number(item.work_id) === workId);
    const alreadySent = (state.sent || []).includes(`${eventType}:${workId}`);
    if (!alreadyQueued && !alreadySent) {
      const requestId = typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      queue.push({
        request_id: requestId,
        event_type: eventType,
        client_id: clientId,
        work_id: workId,
        requested_at: new Date().toISOString(),
        ...(delayMs > 0 ? { not_before: new Date(Date.now() + delayMs).toISOString() } : {}),
      });
    }
    return { ...state, manualQueue: queue };
  });
}
