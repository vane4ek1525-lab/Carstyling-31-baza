#!/usr/bin/env python3
"""Poll Telegram bot updates and send one 24-hour appointment reminder."""
from __future__ import annotations

import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

MOSCOW = ZoneInfo("Europe/Moscow")
DATA_FILE = Path("data.json")
STATE_FILE = Path(os.environ.get("TELEGRAM_STATE_PATH", ".telegram-state/state.json"))
BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
REPOSITORY = os.environ.get("GITHUB_REPOSITORY", "")


def telegram(method: str, payload: dict) -> dict:
    url = f"https://api.telegram.org/bot{BOT_TOKEN}/{method}"
    body = urllib.parse.urlencode({k: json.dumps(v) if isinstance(v, (dict, list)) else str(v) for k, v in payload.items()}).encode()
    request = urllib.request.Request(url, data=body, headers={"Content-Type": "application/x-www-form-urlencoded"})
    with urllib.request.urlopen(request, timeout=25) as response:
        result = json.loads(response.read().decode("utf-8"))
    if not result.get("ok"):
        raise RuntimeError(f"Telegram API {method} failed: {result}")
    return result


def load_state() -> dict:
    try:
        value = json.loads(STATE_FILE.read_text(encoding="utf-8"))
        if isinstance(value, dict):
            value.setdefault("offset", 0)
            value.setdefault("connections", {})
            value.setdefault("sent", [])
            return value
    except (OSError, json.JSONDecodeError):
        pass
    return {"offset": 0, "connections": {}, "sent": []}


def save_state(state: dict) -> None:
    STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
    STATE_FILE.write_text(json.dumps(state, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def send_text(chat_id: int | str, text: str) -> None:
    telegram("sendMessage", {"chat_id": chat_id, "text": text[:4096], "disable_web_page_preview": True})


def all_clients(data: dict) -> list[dict]:
    return [c for c in data.get("clients", []) if isinstance(c, dict)]


def process_updates(data: dict, state: dict) -> None:
    result = telegram("getUpdates", {
        "offset": int(state.get("offset", 0)),
        "timeout": 0,
        "allowed_updates": ["message"],
    })
    by_code = {
        str(client.get("telegramConnectCode")): client
        for client in all_clients(data)
        if client.get("telegramConnectCode")
    }
    for update in result.get("result", []):
        state["offset"] = max(int(state.get("offset", 0)), int(update.get("update_id", 0)) + 1)
        message = update.get("message") or {}
        chat_id = (message.get("chat") or {}).get("id")
        text = (message.get("text") or "").strip()
        if not chat_id or not text:
            continue
        if text.split()[0].split("@")[0] == "/stop":
            removed = [key for key, value in state["connections"].items() if str(value.get("chat_id")) == str(chat_id)]
            for key in removed:
                state["connections"].pop(key, None)
            send_text(chat_id, "Уведомления CARSTYLING 31 отключены для этого Telegram-аккаунта.")
            continue
        if text.startswith("/start"):
            parts = text.split(maxsplit=1)
            code = parts[1].strip() if len(parts) > 1 else ""
            client = by_code.get(code)
            if client:
                client_id = str(client.get("id"))
                state["connections"][client_id] = {"chat_id": chat_id, "code": code}
                send_text(chat_id, f"Telegram подключён к уведомлениям CARSTYLING 31 для клиента {client.get('name', '')}. Напоминание будет приходить за 24 часа до записи. Для отключения отправьте /stop.")
            else:
                send_text(chat_id, "Не удалось подтвердить ссылку. Попросите студию CARSTYLING 31 создать новую ссылку подключения.")
    save_state(state)


def find_work(client: dict, work_id: object) -> dict | None:
    for car in client.get("cars", []):
        for work in car.get("works", []):
            if str(work.get("id")) == str(work_id):
                return work
    return None


def render_message(template: str, client: dict, appointment: dict, work: dict) -> str:
    services = work.get("services") or []
    lines = []
    total = 0.0
    for service in services:
        name = str(service.get("name") or "Услуга")
        try:
            price = float(service.get("price") or 0)
        except (TypeError, ValueError):
            price = 0.0
        total += price
        lines.append(f"• {name} — {price:,.0f} ₽".replace(",", " "))
    if not lines:
        lines = [f"• {appointment.get('service') or 'Услуга'} — {float(appointment.get('price') or 0):,.0f} ₽".replace(",", " ")]
        total = float(appointment.get("price") or 0)
    date_value = datetime.strptime(str(appointment["date"]), "%Y-%m-%d").strftime("%d.%m.%Y")
    values = {
        "name": str(client.get("name") or "клиент"),
        "date": date_value,
        "time": str(appointment.get("time") or ""),
        "services": "\n".join(lines),
        "total": f"{total:,.0f} ₽".replace(",", " "),
    }
    return re.sub(r"\{(name|date|time|services|total)\}", lambda match: values[match.group(1)], template)


def send_due_reminders(data: dict, state: dict) -> int:
    settings = data.get("studioSettings") or {}
    if not settings.get("telegramEnabled"):
        print("Telegram reminders are disabled in app settings.")
        return 0
    template = str(settings.get("telegramMessageTemplate") or "Здравствуйте, {name}! Напоминаем о записи {date} в {time}.\nУслуги:\n{services}\nИтого: {total}")
    connections = state.get("connections", {})
    sent = set(state.get("sent", []))
    now = datetime.now(MOSCOW)
    delivered = 0
    for appointment in data.get("appointments", []):
        if not isinstance(appointment, dict) or appointment.get("status") not in ("Запланирована", "Подтверждена"):
            continue
        client_id = str(appointment.get("clientId"))
        connection = connections.get(client_id)
        if not connection:
            continue
        try:
            start = datetime.strptime(f"{appointment['date']} {appointment.get('time') or '10:00'}", "%Y-%m-%d %H:%M").replace(tzinfo=MOSCOW)
        except (KeyError, ValueError):
            continue
        due = start - timedelta(hours=24)
        if now < due or now >= start:
            continue
        dedupe_key = f"{appointment.get('id')}:{appointment.get('date')}:{appointment.get('time')}"
        if dedupe_key in sent:
            continue
        client = next((item for item in all_clients(data) if str(item.get("id")) == client_id), None)
        if not client:
            continue
        work = find_work(client, appointment.get("workId"))
        if not work or work.get("status") in ("Отменено",):
            continue
        message = render_message(template, client, appointment, work)
        try:
            send_text(connection["chat_id"], message)
        except (urllib.error.URLError, RuntimeError) as error:
            print(f"Could not send reminder for appointment {appointment.get('id')}: {error}", file=sys.stderr)
            continue
        sent.add(dedupe_key)
        delivered += 1
    state["sent"] = sorted(sent)
    return delivered


def main() -> None:
    if not BOT_TOKEN:
        print("TELEGRAM_BOT_TOKEN secret is not configured; no messages sent.")
        return
    if not DATA_FILE.exists():
        raise FileNotFoundError("data.json was not found in the repository root. Connect the app to this private repository first.")
    data = json.loads(DATA_FILE.read_text(encoding="utf-8"))
    state = load_state()
    process_updates(data, state)
    delivered = send_due_reminders(data, state)
    save_state(state)
    print(f"Telegram reminder run completed. Delivered: {delivered}; linked chats: {len(state['connections'])}.")


if __name__ == "__main__":
    main()
