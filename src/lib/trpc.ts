// Замена серверного API: тот же интерфейс (auth.me / crm.getData / crm.saveData),
// но данные лежат в приватном репозитории GitHub, а на устройстве есть офлайн-копия.
import { useSyncExternalStore } from "react";
import * as gh from "./github";
import type { Payload, RemoteData } from "./github";
import { secureRemoveItem, flushSecureVault } from "./secure-storage";

type Snap = {
  cfg: gh.GhConfig | null;
  data: RemoteData | null;
  isSuccess: boolean;
  isLoading: boolean;
  error: string | null;
  online: boolean;
};

const OWNER = { openId: "carstyling31-owner", name: "Владелец" } as const;
const POLL_MS = 20000;

let snap: Snap = {
  cfg: gh.loadConfig(),
  data: null,
  isSuccess: false,
  isLoading: gh.loadConfig() !== null,
  error: null,
  online: typeof navigator === "undefined" ? true : navigator.onLine,
};
const listeners = new Set<() => void>();
function emit(patch: Partial<Snap>) {
  snap = { ...snap, ...patch };
  listeners.forEach(l => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
const getSnap = () => snap;

let inflight: Promise<Snap> | null = null;
let sessionEpoch = 0;
export function refetch(): Promise<Snap> {
  const cfg = snap.cfg;
  if (!cfg) return Promise.resolve(snap);
  if (inflight) return inflight;
  const epoch = sessionEpoch;
  inflight = (async () => {
    try {
      const r = await gh.fetchRemote(cfg, snap.data !== null);
      if (epoch !== sessionEpoch || snap.cfg !== cfg) return snap;
      if (r.notModified) {
        emit({ isLoading: false, isSuccess: true, error: null });
      } else {
        void gh.cacheSet(r.data);
        emit({ data: r.data, isSuccess: true, isLoading: false, error: null });
      }
    } catch (e) {
      // нет сети или ошибка GitHub: работаем с копией на устройстве
      if (epoch === sessionEpoch && snap.cfg === cfg) emit({ isLoading: false, error: e instanceof Error ? e.message : "Ошибка синхронизации" });
    } finally {
      if (epoch === sessionEpoch) inflight = null;
    }
    return snap;
  })();
  return inflight;
}

let started = false;
function startSync() {
  if (started || typeof window === "undefined") return;
  started = true;
  window.addEventListener("online", () => {
    emit({ online: true });
    void refetch();
  });
  window.addEventListener("offline", () => emit({ online: false }));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void refetch();
  });
  window.addEventListener("focus", () => void refetch());
  window.setInterval(() => {
    if (document.visibilityState === "visible" && navigator.onLine) void refetch();
  }, POLL_MS);
  try {
    void navigator.storage?.persist?.();
  } catch {
    /* не критично */
  }
}

if (snap.cfg) {
  startSync();
  void gh.cacheGet().then(cached => {
    // офлайн-копия нужна только если свежие данные ещё не пришли
    if (cached && snap.data === null && !snap.isSuccess) emit({ data: cached, isSuccess: true, isLoading: false });
    else if (!cached && !navigator.onLine) emit({ isLoading: false });
  });
  void refetch();
}

async function save(payload: Payload) {
  const cfg = snap.cfg;
  if (!cfg) throw new Error("Нет подключения к GitHub");
  if (!navigator.onLine) throw new Error("Нет сети: изменения сохранены на устройстве и отправятся автоматически");
  const saved = await gh.pushRemote(cfg, payload);
  void gh.cacheSet(saved);
  return { updatedAt: saved.updatedAt };
}

export async function connectGithub(repoInput: string, tokenInput: string) {
  const repo = repoInput.trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").replace(/\/$/, "");
  const token = tokenInput.trim();
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error("Укажите репозиторий в формате владелец/название");
  const cfg: gh.GhConfig = { repo, token, path: "data.json" };
  gh.resetMeta();
  await gh.checkRepo(cfg);
  const r = await gh.fetchRemote(cfg, false);
  const data = r.notModified ? null : r.data;
  gh.storeConfig(cfg);
  await gh.cacheSet(data);
  sessionEpoch += 1;
  inflight = null;
  emit({ cfg, data, isSuccess: true, isLoading: false, error: null });
  startSync();
}

export function restoreSession() {
  sessionEpoch += 1;
  inflight = null;
  const cfg = gh.loadConfig();
  gh.resetMeta();
  emit({ cfg, data: null, isSuccess: false, isLoading: Boolean(cfg), error: null });
  if (!cfg) return;
  startSync();
  const epoch = sessionEpoch;
  void gh.cacheGet().then(cached => {
    if (epoch === sessionEpoch && snap.cfg === cfg && cached && snap.data === null && !snap.isSuccess) {
      emit({ data: cached, isSuccess: true, isLoading: false });
    }
  });
  void refetch();
}

export function lockSession() {
  sessionEpoch += 1;
  inflight = null;
  gh.resetMeta();
  emit({ cfg: null, data: null, isSuccess: false, isLoading: false, error: null });
}

export async function disconnectGithub() {
  sessionEpoch += 1;
  inflight = null;
  gh.storeConfig(null);
  await gh.cacheSet(null);
  gh.resetMeta();
  [
    "carstyling31-pending-sync",
    "carstyling31-clients",
    "carstyling31-appointments",
    "carstyling31-studio",
    "carstyling31-neon-color",
    "carstyling31-ui-settings",
    "carstyling31-ui-settings-updated-at",
  ].forEach(key => secureRemoveItem(key));
  await flushSecureVault();
  emit({ cfg: null, data: null, isSuccess: false, isLoading: false, error: null });
}

export const getRepoName = () => snap.cfg?.repo ?? "";
export function useOnline() {
  return useSyncExternalStore(subscribe, getSnap, getSnap).online;
}

const mutation = { mutateAsync: save };

export const trpc = {
  auth: {
    me: {
      useQuery: (_input?: unknown, _opts?: unknown) => {
        const s = useSyncExternalStore(subscribe, getSnap, getSnap);
        return { data: s.cfg ? OWNER : null, isLoading: false };
      },
    },
  },
  crm: {
    getData: {
      useQuery: (_input?: unknown, opts?: { enabled?: boolean }) => {
        const s = useSyncExternalStore(subscribe, getSnap, getSnap);
        const on = opts?.enabled !== false && s.cfg !== null;
        return {
          data: on ? s.data : undefined,
          isSuccess: on && s.isSuccess,
          isLoading: on && s.isLoading,
          error: s.error,
          refetch,
        };
      },
    },
    saveData: { useMutation: () => mutation },
  },
};
