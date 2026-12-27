(() => {
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const token = params.get("key") || "";
  const list = document.getElementById("list");
  const updated = document.getElementById("updated");
  const refresh = document.getElementById("refresh");
  let busy = false;

  function node(tag, className, value) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (value !== undefined) element.textContent = value;
    return element;
  }

  function displayDate(value) {
    const date = new Date(value + "T12:00:00");
    return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("ru-RU", { weekday: "short", day: "2-digit", month: "long", year: "numeric" });
  }

  function render(data) {
    list.replaceChildren();
    const records = Array.isArray(data.appointments) ? data.appointments : [];
    updated.textContent = data.updatedAt ? "Данные базы обновлены: " + new Date(data.updatedAt).toLocaleString("ru-RU") : "";
    if (!records.length) {
      list.append(node("div", "empty", "Предстоящих записей пока нет."));
      return;
    }
    records.forEach(record => {
      const card = node("article", "record");
      const when = node("div", "when");
      when.append(node("div", "date", displayDate(String(record.date || ""))));
      when.append(node("div", "time", String(record.time || "—")));
      const details = node("div", "details");
      details.append(node("div", "client", String(record.client || "Клиент")));
      details.append(node("div", "car", String(record.car || "Автомобиль не указан")));
      const services = node("div", "services");
      (Array.isArray(record.services) ? record.services : []).forEach(service => {
        const line = node("div", "service");
        if (service.category) {
          line.append(node("span", "service-category", String(service.category) + " — "));
        }
        line.append(document.createTextNode(String(service.name || "Работа")));
        services.append(line);
      });
      details.append(services);
      details.append(node("span", "status", String(record.status || "Запланировано")));
      card.append(when, details);
      list.append(card);
    });
  }

  async function load() {
    if (busy) return;
    if (!/^[a-f0-9]{64}$/.test(token)) {
      list.replaceChildren(node("div", "error", "Ссылка недействительна или отключена."));
      return;
    }
    busy = true;
    refresh.disabled = true;
    try {
      const url = new URL("../staff-feed/data.enc.json", window.location.href);
      url.searchParams.set("v", String(Date.now()));
      const response = await fetch(url.toString(), { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" });
      if (!response.ok) throw new Error("Ссылка недействительна или отключена.");
      const envelope = await response.json();
      if (envelope.algorithm !== "AES-256-GCM") throw new Error("Неверный формат расписания.");
      const keyBytes = new Uint8Array(token.match(/.{2}/g).map(pair => parseInt(pair, 16)));
      const key = await window.crypto.subtle.importKey("raw", keyBytes, { name: "AES-GCM" }, false, ["decrypt"]);
      const iv = Uint8Array.from(atob(envelope.iv), character => character.charCodeAt(0));
      const ciphertext = Uint8Array.from(atob(envelope.data), character => character.charCodeAt(0));
      let plaintext;
      try {
        plaintext = await window.crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
      } catch {
        throw new Error("Ссылка недействительна или отключена.");
      }
      const data = JSON.parse(new TextDecoder().decode(plaintext));
      render(data);
    } catch (error) {
      list.replaceChildren(node("div", "error", error instanceof Error ? error.message : "Не удалось загрузить расписание."));
      updated.textContent = "";
    } finally {
      busy = false;
      refresh.disabled = false;
    }
  }

  refresh.addEventListener("click", load);
  load();
  window.setInterval(load, 60000);
})();
