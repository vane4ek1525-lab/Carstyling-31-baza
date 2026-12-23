import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { createSecureVault, discardSecureVaultUnlock, flushSecureVault, hasSecureVault, lockSecureVault, resetSecureVault, unlockSecureVault } from "@/lib/secure-storage";
import { migrateLegacyCache } from "@/lib/github";
import { lockSession, restoreSession } from "@/lib/trpc";

const LOGO = import.meta.env.BASE_URL + "brand/logo.png";

type GateMode = "loading" | "setup" | "locked" | "unlocked" | "locking";

export default function SecurityGate({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<GateMode>("loading");
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let active = true;
    void hasSecureVault().then(exists => {
      if (active) setMode(exists ? "locked" : "setup");
    }).catch(() => {
      if (active) {
        setMode("setup");
        setError("Не удалось проверить локальное хранилище. Проверьте, что браузеру разрешено использовать IndexedDB.");
      }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const handleLock = () => {
      if (mode !== "unlocked") return;
      setMode("locking");
      lockSession();
      void lockSecureVault().then(() => {
        setPin("");
        setConfirmPin("");
        setError("");
        setMode("locked");
      }).catch(() => {
        setError("Не удалось завершить шифрование локальных изменений. Приложение оставлено открытым.");
        setMode("unlocked");
      });
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === "carstyling31-lock-signal" && event.newValue) handleLock();
    };
    const flushWhenHidden = () => {
      if (document.visibilityState === "hidden") void flushSecureVault();
    };
    window.addEventListener("carstyling31-lock", handleLock);
    window.addEventListener("storage", handleStorage);
    window.addEventListener("pagehide", flushSecureVault);
    document.addEventListener("visibilitychange", flushWhenHidden);
    return () => {
      window.removeEventListener("carstyling31-lock", handleLock);
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("pagehide", flushSecureVault);
      document.removeEventListener("visibilitychange", flushWhenHidden);
    };
  }, [mode]);

  async function resetVault() {
    if (!window.confirm("Сбросить локальную защиту? Зашифрованная копия и несинхронизированные изменения на этом устройстве будут удалены. Данные в приватном GitHub-репозитории останутся. После сброса потребуется создать новый код и заново подключить GitHub с новым токеном.")) return;
    setPending(true);
    setError("");
    try {
      lockSession();
      await resetSecureVault();
      setPin("");
      setConfirmPin("");
      setMode("setup");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сбросить локальную защиту.");
    } finally {
      setPending(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    if (mode === "setup" && pin !== confirmPin) {
      setError("Коды не совпадают.");
      return;
    }
    if (pin.length < 8) {
      setError("Код доступа должен содержать не менее 8 символов.");
      return;
    }
    setPending(true);
    try {
      if (mode === "setup") await createSecureVault(pin);
      else await unlockSecureVault(pin);
      await migrateLegacyCache();
      restoreSession();
      setPin("");
      setConfirmPin("");
      setMode("unlocked");
    } catch (e) {
      if (await hasSecureVault().catch(() => false)) {
        discardSecureVaultUnlock();
        if (mode === "setup") setMode("locked");
      }
      setError(e instanceof Error ? e.message : "Не удалось открыть защищённое хранилище.");
    } finally {
      setPending(false);
    }
  }

  if (mode === "unlocked") return <>{children}</>;

  return (
    <div className="access-screen">
      <form className="access-card access-form" onSubmit={submit}>
        <img src={LOGO} alt="CARSTYLING 31" />
        <div className="eyebrow">ЛОКАЛЬНАЯ ЗАЩИТА ДАННЫХ</div>
        <h1>CARSTYLING <span>31</span></h1>
        {mode === "loading" || mode === "locking" ? (
          <>
            <div className="access-spinner" />
            <strong>{mode === "locking" ? "Блокируем базу…" : "Проверяем защиту…"}</strong>
          </>
        ) : mode === "setup" ? (
          <>
            <p>Создайте код доступа для этого устройства. Он шифрует GitHub-токен, клиентскую базу, записи и офлайн-копию.</p>
            <label>Новый код доступа (не менее 8 символов)
              <input type="password" autoComplete="new-password" value={pin} onChange={e => setPin(e.target.value)} minLength={8} required />
            </label>
            <label>Повторите код доступа
              <input type="password" autoComplete="new-password" value={confirmPin} onChange={e => setConfirmPin(e.target.value)} minLength={8} required />
            </label>
            {error && <div className="access-error">{error}</div>}
            <button className="primary-btn" type="submit" disabled={pending}>{pending ? "Создаём защиту…" : "Создать защиту"}</button>
            <small>Код создаётся отдельно на каждом устройстве и не отправляется в облако. При желании используйте одинаковый код на ПК и телефоне. Перед первой настройкой закройте другие окна приложения на этом устройстве. Если забудете код, локальную копию расшифровать нельзя: данные в приватном репозитории останутся, но для повторного подключения понадобится новый GitHub-токен. Используйте длинный код с буквами и цифрами.</small>
          </>
        ) : (
          <>
            <p>Введите код доступа, чтобы расшифровать локальную базу и GitHub-токен.</p>
            <label>Код доступа
              <input type="password" autoComplete="current-password" value={pin} onChange={e => setPin(e.target.value)} minLength={8} required />
            </label>
            {error && <div className="access-error">{error}</div>}
            <button className="primary-btn" type="submit" disabled={pending}>{pending ? "Проверяем…" : "Разблокировать"}</button>
            <button className="outline-btn" type="button" onClick={resetVault} disabled={pending}>Забыли код? Сбросить локальную защиту</button>
            <small>Код хранится только у вас. Приложение блокируется после закрытия или перезагрузки.</small>
          </>
        )}
      </form>
    </div>
  );
}
