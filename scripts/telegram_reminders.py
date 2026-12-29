#!/usr/bin/env python3
"""Poll Telegram bot updates and send reminders at 18:00 the day before an appointment."""
from __future__ import annotations

import base64
import json
import os
import re
import random
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

MOSCOW = ZoneInfo("Europe/Moscow")
BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
DATA_REPOSITORY = os.environ.get("CARSTYLING_DATA_REPOSITORY", "").strip()
DATA_TOKEN = os.environ.get("CARSTYLING_DATA_TOKEN", "").strip()
API = "https://api.github.com"

CONTACT_PHONE = "+79040873995"
CONTACT_PHONE_DIGITS = "79040873995"
WHATSAPP_URL = "https://wa.me/79040873995?s=p"
TELEGRAM_URL = "https://t.me/Vanek31russ"
STUDIO_ADDRESS = "ряд № 21, место 12, территория ГСК Северный"
STUDIO_MAP_URL = "https://yandex.ru/maps/org/car_styling_31/42013972607?si=wxdfp2pgcjpbzex02x8aexdmhg"
STUDIO_REVIEW_URL = "https://yandex.ru/maps/org/car_styling_31/42013972607/reviews/?add-review=true"
READY_TEMPLATES = [
    "✨ {name}, финишная прямая пройдена — ваш автомобиль готов к выдаче!",
    "🚘 Отличные новости, {name}: ваш автомобиль уже ждёт возвращения домой!",
    "🏁 {name}, работы завершены! Можно планировать встречу с вашим обновлённым автомобилем.",
    "💎 Результат готов, {name}! Ваш автомобиль прошёл все запланированные работы.",
    "⚡ Есть хорошие новости: {name}, ваш автомобиль полностью готов!",
    "🛠 Последний штрих поставлен — {name}, автомобиль готов к выдаче!",
    "🌟 {name}, ваш автомобиль снова в строю. Все запланированные работы завершены!",
    "🚗 Готово! {name}, можно выбирать удобное время, чтобы забрать автомобиль.",
    "🎯 Работа завершена на отлично — {name}, будем рады передать вам автомобиль!",
    "🔧 Все задачи по автомобилю закрыты, {name}. Он готов к встрече с вами!",
    "😎 {name}, можно выдыхать: автомобиль готов, осталось согласовать время получения!",
    "✨ Детали на своих местах, работа завершена. {name}, ваш автомобиль готов!",
    "📣 {name}, важное обновление: автомобиль готов. Давайте подберём удобное время выдачи!",
    "🚀 Финиш! {name}, ваш автомобиль готов — осталось только забрать результат.",
    "💫 {name}, мы закончили работу над автомобилем. Он готов отправиться к вам!",
    "🔝 Всё запланированное выполнено, {name}. Автомобиль готов к выдаче!",
    "🧽 Финальный этап позади — {name}, ваш автомобиль уже можно забирать!",
    "🏆 {name}, готово! Спасибо, что доверили нам автомобиль — будем ждать вас за ним.",
    "🚦 Можно назначать встречу, {name}: ваш автомобиль готов после выполненных работ.",
    "📍 {name}, ваш автомобиль готов в CARSTYLING 31. Согласуем удобное время получения!"
]
READY_FOLLOWUPS = [
    "Чтобы не подстраиваться под нас, просто напишите, когда вам удобно подъехать.",
    "Выберите комфортное время для получения — мы подготовим автомобиль к вашему приезду.",
    "Дайте знать, когда планируете быть: согласуем выдачу без лишней спешки.",
    "Осталось решить только один вопрос — когда вам будет удобно забрать автомобиль?",
    "Напишите удобный промежуток времени, и мы договоримся о передаче автомобиля.",
    "Будем на связи: сообщите, когда сможете подъехать за автомобилем.",
    "Подберём время выдачи под ваш график — просто дайте нам знать.",
    "Когда будете готовы подъехать, сообщите нам — всё согласуем.",
    "Назначим удобную встречу для передачи автомобиля. Ждём вашего сообщения!",
    "Остался приятный финал — забрать автомобиль. Напишите, когда вам удобно."
]
READY_CONTACT_LINES = [
    "Если не получилось дозвониться, напишите любому менеджеру — ответим в удобном для вас мессенджере.",
    "Не дозвонились? Напишите любому менеджеру в WhatsApp или Telegram — обязательно свяжемся.",
    "Если телефон не отвечает, оставьте сообщение любому менеджеру. Мы увидим его и вернёмся с ответом.",
    "Не удалось связаться звонком — ничего страшного: напишите любому менеджеру в мессенджер.",
    "Если не получилось поговорить по телефону, напишите любому менеджеру — подскажем и всё согласуем.",
    "На звонок не ответили? Напишите любому менеджеру в WhatsApp или Telegram, мы на связи.",
    "Для связи можно позвонить или написать любому менеджеру — так мы точно не потеряем ваше сообщение.",
    "Если не дозвонились, отправьте сообщение любому менеджеру. Ответим, как только освободимся."
]


DEFAULT_REMINDER_TEMPLATE = "Здравствуйте, {name}! Напоминаем о вашей записи в CARSTYLING 31.\\nДата: {date}\\nВремя: {time}\\nУслуги:\\n{services}\\nИтого: {total}"
REMINDER_TEMPLATES = [
    "👋 {name}, завтра встречаемся в CARSTYLING 31! Ваш автомобиль уже в расписании.\\n\\n📅 {date} · ⏰ {time}\\n🔧 Что будем делать:\\n{services}\\n\\n💳 Итого: {total}\\nЕсли удобно, подготовьте оплату наличными. До встречи!",
    "🚗 Пора навести красоту! {name}, напоминаем о вашей записи в CARSTYLING 31.\\n\\n🗓 {date} в {time}\\n✨ План работ:\\n{services}\\n\\n💰 Стоимость: {total}\\nПо возможности — оплата наличными. Ждём вас!",
    "✨ Завтра ваш автомобиль станет ещё лучше!\\n{name}, будем ждать вас в CARSTYLING 31.\\n\\n📅 {date}\\n⏰ {time}\\n🛠 {services}\\n\\nИтого: {total}\\nЕсли есть возможность, возьмите наличные. До скорой встречи!",
    "🔥 CARSTYLING 31 уже готовится к вашей записи, {name}!\\n\\nВстречаемся {date} в {time}.\\nВаш план работ:\\n{services}\\n\\n💵 Итого: {total}\\nПо возможности подготовьте наличные — до встречи!",
    "🚘 У вашего автомобиля завтра важный день!\\n{name}, напоминаем: ждём вас в CARSTYLING 31.\\n\\n📅 {date} · {time}\\n🔧 {services}\\n\\n💰 Итого: {total}\\nБудет удобно оплатить наличными — будем признательны. До встречи!",
    "😎 Всё по плану, {name}! Ваша запись в CARSTYLING 31 уже близко.\\n\\n🗓 {date} в {time}\\n✨ Запланировано:\\n{services}\\n\\nИтого: {total}\\nПо возможности возьмите наличные. До завтра!",
    "🧽 Блеск, аккуратность и внимание к деталям — всё готово к встрече!\\n{name}, ждём вас {date} в {time}.\\n\\n🔧 {services}\\n💰 Итого: {total}\\nЕсли удобно, оплату можно подготовить наличными. CARSTYLING 31 на связи!",
    "📣 {name}, небольшое напоминание от CARSTYLING 31!\\nЗавтра ваша запись: {date}, {time}.\\n\\nРаботы по автомобилю:\\n{services}\\n\\nОбщая сумма: {total}\\nПо возможности — наличными. До встречи!",
    "⚡ Ваш автомобиль уже в нашем плане на завтра!\\n{name}, ждём вас {date} в {time}.\\n\\n🛠 {services}\\n\\n💳 Итого к оплате: {total}\\nЕсли несложно, подготовьте наличные. До встречи в CARSTYLING 31!",
    "🌟 Завтра уделим вашему автомобилю заслуженное внимание.\\n{name}, ваша запись в CARSTYLING 31: {date} в {time}.\\n\\n🔧 Список работ:\\n{services}\\n💰 Итого: {total}\\nПо возможности подготовьте оплату наличными. До скорого!",
    "👋 На связи CARSTYLING 31! {name}, напоминаем о завтрашней встрече.\\n\\n📅 {date}\\n⏰ {time}\\n🚗 Услуги:\\n{services}\\n\\nСумма: {total}\\nЕсли удобно, возьмите наличные. Будем ждать!",
    "🎯 Запись подтверждена расписанием CARSTYLING 31!\\n{name}, увидимся {date} в {time}.\\n\\nВаши работы:\\n{services}\\n\\n💰 Итого: {total}\\nПо возможности оплатите наличными. До встречи!",
    "🚀 Завтра работаем над вашим автомобилем!\\n{name}, ждём вас в CARSTYLING 31 {date} к {time}.\\n\\n🔧 {services}\\n\\nИтого по записи: {total}\\nЕсли есть возможность, подготовьте наличные. До завтра!",
    "🔔 Чтобы планы не потерялись: {name}, ваша запись в CARSTYLING 31 уже завтра.\\n\\n📆 {date} · {time}\\n🧰 {services}\\n\\n💵 Итого: {total}\\nПо возможности возьмите наличные. До встречи!",
    "🚗 Ваш автомобиль скоро заедет к нам за обновлением!\\n{name}, ждём вас {date} в {time}.\\n\\nПлан работ:\\n{services}\\n\\nСтоимость: {total}\\nПо возможности подготовьте наличные. CARSTYLING 31!",
    "✨ Маленькое напоминание о большом преображении!\\n{name}, завтра ждём вас в CARSTYLING 31.\\n\\n⏰ {time} · 📅 {date}\\n🔧 {services}\\n\\n💰 Итого: {total}\\nЕсли удобно, оплата наличными. До встречи!",
    "🛠 Мы уже знаем, чем займёмся завтра!\\n{name}, ваша запись назначена на {date} в {time}.\\n\\n{services}\\n\\nИтого: {total}\\nПо возможности подготовьте наличные. До встречи в CARSTYLING 31!",
    "😃 До встречи осталось совсем немного, {name}!\\nCARSTYLING 31 ждёт вас {date} в {time}.\\n\\n🚘 Запланировано:\\n{services}\\n\\n💳 Общая сумма: {total}\\nБудет удобно, если подготовите наличные.",
    "📍 Напоминаем маршрут к отличному результату!\\n{name}, ждём вас в CARSTYLING 31 {date} в {time}.\\n\\n🔧 {services}\\n💰 Итого: {total}\\nПо возможности — наличными. До встречи!",
    "🔥 Завтра ваш автомобиль в центре внимания!\\n{name}, не забудьте о записи: {date}, {time}.\\n\\nЧто делаем:\\n{services}\\n\\nИтого: {total}\\nЕсли удобно, подготовьте наличные. Команда CARSTYLING 31 будет ждать!",
    "👀 {name}, мы вас не теряем — завтра ждём в CARSTYLING 31!\\n\\n📅 {date} в {time}\\n🔧 Ваш заказ:\\n{services}\\n\\n💰 Сумма: {total}\\nПо возможности возьмите наличные. До скорой встречи!",
    "🌈 Время для заботы об автомобиле!\\n{name}, напоминаем о записи на {date} в {time}.\\n\\n✨ Услуги:\\n{services}\\n\\nК оплате: {total}\\nЕсли есть возможность, наличными. До встречи в CARSTYLING 31!",
    "📅 Уже завтра — ваша запись в CARSTYLING 31, {name}!\\nВремя встречи: {time}.\\n\\n🚘 Работы:\\n{services}\\n\\n💵 Итого: {total}\\nПо возможности подготовьте наличные. Ждём вас!",
    "🤝 {name}, всё готово к нашей встрече!\\nЖдём вас {date} в {time} в CARSTYLING 31.\\n\\nПлан работ:\\n{services}\\n\\nОбщая стоимость: {total}\\nЕсли удобно, оплата наличными. До завтра!",
    "⚙️ Ваш автомобиль записан — мы всё помним!\\n{name}, ждём вас {date} в {time}.\\n\\n🔧 {services}\\n💰 Итого: {total}\\nПо возможности возьмите наличные. До встречи в CARSTYLING 31!",
    "💎 Хороший уход начинается с точной записи!\\n{name}, напоминаем: {date} в {time} ждём вас в CARSTYLING 31.\\n\\nУслуги:\\n{services}\\n\\nИтого: {total}\\nЕсли удобно, подготовьте наличные.",
    "🚦 Завтра ваш визит по расписанию!\\n{name}, CARSTYLING 31 ждёт вас в {time}, {date}.\\n\\n🧰 {services}\\n\\n💰 К оплате: {total}\\nПо возможности — наличными. До встречи!",
    "🎉 До встречи в CARSTYLING 31!\\n{name}, ваша запись уже завтра — {date} в {time}.\\n\\n🚗 Будем выполнять:\\n{services}\\n\\nИтого: {total}\\nЕсли можете, подготовьте оплату наличными.",
    "🧼 Чистый стиль начинается с деталей.\\n{name}, ждём вас {date} в {time} в CARSTYLING 31.\\n\\nВаш список услуг:\\n{services}\\n\\n💳 Итого: {total}\\nПо возможности подготовьте наличные. До встречи!",
    "📲 Это напоминание от CARSTYLING 31: {name}, завтра ждём вас в {time}!\\n\\nДата: {date}\\nЗапланировано:\\n{services}\\n\\nИтого: {total}\\nЕсли удобно, возьмите наличные. До встречи!"
]



APPOINTMENT_HEADLINES = [
    "ВАШ АВТОМОБИЛЬ УЖЕ ЖДЁТ ВСТРЕЧИ С НАМИ!",
    "ВРЕМЯ ПОДАРИТЬ АВТОМОБИЛЮ НОВЫЙ ВИД!",
    "МЫ ГОТОВИМСЯ К ВАШЕМУ ПРИЕЗДУ!",
    "ВАШ ДЕНЬ АВТОМОБИЛЬНОГО ПРЕОБРАЖЕНИЯ БЛИЗКО!",
    "СКОРО ВСТРЕЧАЕМСЯ В CARSTYLING 31!",
    "ВАШ АВТОМОБИЛЬ НА ПУТИ К СОВЕРШЕНСТВУ!",
    "ДО ВСТРЕЧИ ОСТАЛОСЬ СОВСЕМ НЕМНОГО!",
    "ГОТОВИМ МЕСТО ДЛЯ ВАШЕГО АВТОМОБИЛЯ!",
    "ПОРА ПОРАДОВАТЬ СВОЙ АВТОМОБИЛЬ!",
    "CARSTYLING 31 УЖЕ ГОТОВИТСЯ К ВАШЕМУ ПРИЕЗДУ!",
    "СКОРО НАЧНЁМ ПРЕОБРАЖЕНИЕ ВАШЕГО АВТОМОБИЛЯ!",
    "ВАШ ВИЗИТ — НАШ СЛЕДУЮЩИЙ БОЛЬШОЙ ПРОЕКТ!",
    "АВТОМОБИЛЬ ГОТОВИТСЯ К ПЕРЕМЕНАМ!",
    "ВСТРЕЧА С КАЧЕСТВЕННЫМ ДЕТЕЙЛИНГОМ УЖЕ БЛИЗКО!",
    "МЫ УЖЕ НАСТРОИЛИСЬ НА РЕЗУЛЬТАТ!",
    "ВАШ АВТОМОБИЛЬ СКОРО БУДЕТ В ЦЕНТРЕ ВНИМАНИЯ!",
    "ПЛАНЫ НА ПРЕОБРАЖЕНИЕ УЖЕ В РАСПИСАНИИ!",
    "ДОБАВИМ ВАШЕМУ АВТОМОБИЛЮ ЕЩЁ БОЛЬШЕ СТИЛЯ!",
    "ВАС ЖДЁТ ВСТРЕЧА С CARSTYLING 31!",
    "СКОРО ПРИМЕМ ВАШ АВТОМОБИЛЬ В РАБОТУ!",
    "ВРЕМЯ ЗАБОТЫ О ДЕТАЛЯХ УЖЕ НАЗНАЧЕНО!",
    "ВАШ АВТОМОБИЛЬ — СЛЕДУЮЩИЙ В НАШЕМ ПЛАНЕ!",
    "ГОТОВИМСЯ К ДНЮ КРАСИВЫХ ПЕРЕМЕН!",
    "ВАША ЗАПИСЬ УЖЕ НА ФИНИШНОЙ ПРЯМОЙ ДО ВСТРЕЧИ!",
    "СОВСЕМ СКОРО УВИДИМСЯ В СТУДИИ!",
    "ПРИБЛИЖАЕТСЯ ВАШ ДЕНЬ ДЕТЕЙЛИНГА!",
    "МЫ УЖЕ ЖДЁМ ВАШ АВТОМОБИЛЬ В ГОСТИ!",
    "СКОРО ВАШ АВТОМОБИЛЬ ПОПАДЁТ В НАДЁЖНЫЕ РУКИ!",
    "ВРЕМЯ ОБНОВИТЬ ВПЕЧАТЛЕНИЕ О СВОЁМ АВТОМОБИЛЕ!",
    "CARSTYLING 31 НАСТРАИВАЕТСЯ НА ВАШ ВИЗИТ!"
]

def normalize_template_newlines(template: str) -> str:
    """Convert escaped newline markers from stored templates into real line breaks."""
    return template.replace("\\\\n", "\n").replace("\\n", "\n")


def select_message_template(settings: dict, state: dict) -> str:
    """Use a genuine custom template; rotate built-in variants for the legacy default."""
    configured = normalize_template_newlines(str(settings.get("telegramMessageTemplate") or "")).strip()
    default_normalized = normalize_template_newlines(DEFAULT_REMINDER_TEMPLATE).strip()
    legacy_default = (
        "Здравствуйте, {name}! Напоминаем о вашей записи в CARSTYLING 31.\n"
        "Дата: {date}\n"
        "Время: {time}\n"
        "Услуги:\n"
        "{services}\n"
        "Итого: {total}\n"
        "По возможности наличными."
    )
    if configured and configured not in (default_normalized, legacy_default):
        return configured
    remaining = state.get("remainingReminderTemplateIndices")
    if not isinstance(remaining, list) or any(
        not isinstance(index, int) or index < 0 or index >= len(REMINDER_TEMPLATES)
        for index in remaining
    ) or len(set(remaining)) != len(remaining):
        remaining = []
    if not remaining:
        remaining = list(range(len(REMINDER_TEMPLATES)))
        random.shuffle(remaining)
        previous = state.get("lastReminderTemplateIndex")
        if len(remaining) > 1 and remaining[-1] == previous:
            # The next selection uses pop(), so protect the end of the shuffled list.
            remaining[-1], remaining[-2] = remaining[-2], remaining[-1]
    selected = remaining.pop()
    state["remainingReminderTemplateIndices"] = remaining
    state["lastReminderTemplateIndex"] = selected
    return normalize_template_newlines(REMINDER_TEMPLATES[selected])


def github_api(method: str, path: str, payload: dict | None = None) -> dict:
    url = path if path.startswith("https://") else f"{API}/repos/{DATA_REPOSITORY}/contents/{urllib.parse.quote(path)}"
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8") if payload is not None else None
    request = urllib.request.Request(url, data=body, method=method, headers={
        "Authorization": f"Bearer {DATA_TOKEN}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
    })
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            raw = response.read().decode("utf-8")
        return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as error:
        if error.code == 404 and method == "GET":
            return {}
        details = error.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"GitHub API {method} {path} failed ({error.code}): {details}") from error


def telegram(method: str, payload: dict) -> dict:
    url = f"https://api.telegram.org/bot{BOT_TOKEN}/{method}"
    body = urllib.parse.urlencode({k: json.dumps(v) if isinstance(v, (dict, list)) else str(v) for k, v in payload.items()}).encode()
    request = urllib.request.Request(url, data=body, headers={"Content-Type": "application/x-www-form-urlencoded"})
    with urllib.request.urlopen(request, timeout=25) as response:
        result = json.loads(response.read().decode("utf-8"))
    if not result.get("ok"):
        raise RuntimeError(f"Telegram API {method} failed: {result}")
    return result


def read_private_json(path: str) -> tuple[dict, str | None]:
    result = github_api("GET", path)
    if not result:
        return {}, None
    encoded = result.get("content", "")
    if result.get("encoding") == "base64" and encoded:
        content = base64.b64decode(encoded).decode("utf-8")
    else:
        blob = github_api("GET", f"{API}/repos/{DATA_REPOSITORY}/git/blobs/{result['sha']}")
        content = base64.b64decode(blob.get("content", "")).decode("utf-8")
    value = json.loads(content)
    return value if isinstance(value, dict) else {}, result.get("sha")


def write_private_json(path: str, value: dict, sha: str | None, message: str) -> None:
    content = base64.b64encode(json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")).decode("ascii")
    payload = {"message": message, "content": content}
    if sha:
        payload["sha"] = sha
    github_api("PUT", path, payload)


def send_text(chat_id: int | str, text: str, reply_markup: dict | None = None, entities: list[dict] | None = None) -> None:
    payload = {"chat_id": chat_id, "text": text[:4096], "disable_web_page_preview": True}
    if reply_markup:
        payload["reply_markup"] = reply_markup
    if entities:
        payload["entities"] = entities
    telegram("sendMessage", payload)


def send_ready_text(chat_id: int | str, text: str, include_map: bool = False, include_review: bool = False) -> None:
    """Send a text notice with messenger buttons and optional map/review buttons."""
    offset = text.find(CONTACT_PHONE)
    entities = []
    if offset >= 0:
        utf16_offset = len(text[:offset].encode("utf-16-le")) // 2
        utf16_length = len(CONTACT_PHONE.encode("utf-16-le")) // 2
        entities.append({"type": "phone_number", "offset": utf16_offset, "length": utf16_length})
    keyboard_rows = [[
        {"text": "WhatsApp", "url": WHATSAPP_URL},
        {"text": "Telegram", "url": TELEGRAM_URL},
    ]]
    if include_map:
        keyboard_rows.append([{"text": "📍 Открыть маршрут", "url": STUDIO_MAP_URL}])
    if include_review:
        keyboard_rows.append([{"text": "⭐ Оставить отзыв на Яндекс Картах", "url": STUDIO_REVIEW_URL}])
    keyboard = {"inline_keyboard": keyboard_rows}
    send_text(chat_id, text, reply_markup=keyboard, entities=entities)



def find_vehicle_photo(brand: str, model: str) -> bytes | None:
    """Find a Commons photo matching the make and model; tolerate trim wording differences."""
    brand = brand.strip()
    model = model.strip()
    if not brand or not model:
        return None

    def normalize(value: str) -> str:
        return re.sub(r"[^a-z0-9]", "", value.lower())

    brand_tokens = [normalize(token) for token in brand.split() if normalize(token)]
    model_tokens = [normalize(token) for token in model.split() if normalize(token)]
    if not brand_tokens or not model_tokens:
        return None

    # Do not quote the whole phrase: Commons' search engine otherwise misses
    # many valid filenames such as "2021 BMW M4 Competition.jpg".
    queries = list(dict.fromkeys((f"{brand} {model}", f"{brand} {model_tokens[0]} car")))
    candidates = []
    for query in queries:
        params = urllib.parse.urlencode({
            "action": "query", "format": "json", "generator": "search",
            "gsrnamespace": 6, "gsrsearch": query, "gsrlimit": 30,
            "prop": "imageinfo|categories", "iiprop": "url",
            "iiurlwidth": 1200, "cllimit": 30,
        })
        request = urllib.request.Request(
            "https://commons.wikimedia.org/w/api.php?" + params,
            headers={"User-Agent": "CARSTYLING31-Notifications/1.1 (Telegram vehicle photo cards)"}
        )
        try:
            with urllib.request.urlopen(request, timeout=18) as response:
                payload = json.loads(response.read().decode("utf-8"))
        except (urllib.error.URLError, TimeoutError, ValueError):
            continue

        pages = list((payload.get("query", {}).get("pages") or {}).values())
        for page in pages:
            title = normalize(page.get("title", ""))
            categories = " ".join(
                str(category.get("title", "")) for category in page.get("categories", [])
            )
            category_text = normalize(categories)
            if not all(token in title or token in category_text for token in brand_tokens):
                continue
            # The first model token is the model identifier (e.g. M4); trim
            # names such as Competition may be present in the title or category.
            if not any(token in title or token in category_text for token in model_tokens):
                continue
            info = (page.get("imageinfo") or [{}])[0]
            image_url = info.get("thumburl") or info.get("url")
            if not image_url:
                continue
            title_has_all = all(token in title or token in category_text for token in model_tokens)
            score = (100 if title_has_all else 0) + (20 if all(token in title for token in brand_tokens) else 0)
            candidates.append((score, image_url))

    for _, image_url in sorted(candidates, key=lambda item: item[0], reverse=True):
        try:
            image_request = urllib.request.Request(
                image_url, headers={"User-Agent": "CARSTYLING31-Notifications/1.1"}
            )
            with urllib.request.urlopen(image_request, timeout=20) as response:
                raw = response.read()
            if raw.startswith(bytes.fromhex("ffd8ff")) or raw.startswith(bytes.fromhex("89504e47")) or raw.startswith(b"RIFF"):
                return raw
        except (urllib.error.URLError, TimeoutError):
            continue
    return None


def build_notification_card(kind: str, client: dict, car: dict, services: list[tuple[str, str]], total_text: str,
                            appointment: dict | None = None, headline: str = "") -> bytes:
    """Render a branded CARSTYLING 31 Telegram card. Requires Pillow from requirements-staff-schedule.txt."""
    from io import BytesIO
    from PIL import Image, ImageDraw, ImageFont, ImageFilter
    width, height = 1200, 1500
    canvas = Image.new("RGB", (width, height), (7, 5, 15))
    draw = ImageDraw.Draw(canvas)
    # Neon frame and restrained purple ambient glow.
    glow = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.rounded_rectangle((24, 24, width-24, height-24), radius=42, outline=(160, 45, 255, 190), width=7)
    glow = glow.filter(ImageFilter.GaussianBlur(18))
    canvas = Image.alpha_composite(canvas.convert("RGBA"), glow)
    draw = ImageDraw.Draw(canvas)
    draw.rounded_rectangle((24, 24, width-24, height-24), radius=42, outline=(145, 55, 245), width=3)
    font_regular = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    font_bold = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
    def font(size, bold=False):
        path = font_bold if bold else font_regular
        try: return ImageFont.truetype(path, size)
        except OSError: return ImageFont.load_default()
    purple=(196, 75, 255); white=(246, 242, 255); muted=(190, 178, 210)
    def fit(text, max_width, size, bold=False):
        f=font(size,bold)
        while size>20 and draw.textbbox((0,0),text,font=f)[2] > max_width:
            size-=2; f=font(size,bold)
        return f
    brand=str(car.get("brand") or "").strip()
    model=str(car.get("model") or "").strip()
    vehicle=" ".join(x for x in (brand,model) if x) or "Автомобиль"
    name=str(client.get("name") or "Клиент")
    # Header.
    draw.text((65,55),"CARSTYLING",font=font(58,True),fill=white)
    draw.text((475,55),"31",font=font(64,True),fill=purple)
    draw.text((68,126),"ДЕТЕЙЛИНГ  •  СТАЙЛИНГ  •  ЗАЩИТА",font=font(22,True),fill=muted)
    title = headline or ("ВАШ АВТОМОБИЛЬ ГОТОВ!" if kind=="ready" else "ЖДЁМ ВАС НА ЗАПИСЬ!")
    title_font=fit(title,1060,52,True)
    draw.text((65,190),title,font=title_font,fill=purple)
    # Model-specific photo; no wrong-model fallback.
    photo=find_vehicle_photo(brand,model)
    if photo:
        try:
            vehicle_image=Image.open(BytesIO(photo)).convert("RGB")
            vehicle_image.thumbnail((1060,500))
            # darken edges slightly for a cohesive card
            canvas.alpha_composite(vehicle_image.convert("RGBA"),(70,270))
            draw=ImageDraw.Draw(canvas)
        except Exception:
            pass
    else:
        draw.rounded_rectangle((70,285,1130,510),radius=24,fill=(20,14,34),outline=(93,40,145),width=2)
        draw.text((105,360),"CARSTYLING 31",font=font(46,True),fill=purple)
        draw.text((105,425),vehicle,font=fit(vehicle,900,34,True),fill=white)
    # Dark overlay under customer/vehicle details for legibility.
    draw.rounded_rectangle((55,535,1145,690),radius=25,fill=(15,10,27),outline=(80,35,125),width=2)
    draw.text((85,555),f"Клиент: {name}",font=fit(f"Клиент: {name}",990,31,True),fill=white)
    draw.text((85,610),f"Автомобиль: {vehicle}",font=fit(f"Автомобиль: {vehicle}",990,29),fill=muted)
    y=720
    if appointment:
        date_value=str(appointment.get("date") or "")
        try: date_value=datetime.strptime(date_value,"%Y-%m-%d").strftime("%d.%m.%Y")
        except ValueError: pass
        draw.text((75,y),f"ЗАПИСЬ: {date_value}  •  {appointment.get('time') or 'время не указано'}",font=font(30,True),fill=purple)
        y+=65
    heading="ВЫПОЛНЕННЫЕ РАБОТЫ" if kind=="ready" else "НА КАКИЕ УСЛУГИ ВЫ ЗАПИСАНЫ"
    draw.rounded_rectangle((55,y,1145,y+62),radius=16,fill=(25,14,42),outline=(104,43,160),width=2)
    draw.text((80,y+12),heading,font=fit(heading,1000,30,True),fill=purple)
    y+=82
    max_lines=5
    for label,price in services[:max_lines]:
        line=f"• {label}"
        draw.text((82,y),line,font=fit(line,790,25),fill=white)
        draw.text((900,y),price,font=fit(price,205,25,True),fill=white)
        y+=48
    if len(services)>max_lines:
        draw.text((85,y),f"и ещё {len(services)-max_lines} услуг",font=font(23),fill=muted); y+=42
    y+=12
    draw.rounded_rectangle((55,y,1145,y+92),radius=20,fill=(20,12,35),outline=(125,45,190),width=2)
    draw.text((85,y+20),"ИТОГО:",font=font(34,True),fill=white)
    draw.text((650,y+12),total_text,font=fit(total_text,440,48,True),fill=purple)
    y+=125
    # Contact area, with labels matching the linked inline buttons.
    button_y=min(y,1260)
    buttons=[("WhatsApp",(15,155,65)),("Telegram",(20,105,205)),(CONTACT_PHONE,(105,25,165))]
    bx=55
    for label,color in buttons:
        draw.rounded_rectangle((bx,button_y,bx+350,button_y+78),radius=18,fill=(18,13,28),outline=color,width=4)
        draw.text((bx+18,button_y+20),label,font=fit(label,310,25,True),fill=white)
        bx+=370
    draw.text((70,1380),"Если не удалось дозвониться — напишите любому менеджеру.",font=fit("Если не удалось дозвониться — напишите любому менеджеру.",1040,21),fill=muted)
    output=BytesIO()
    canvas.convert("RGB").save(output,format="JPEG",quality=88,optimize=True)
    return output.getvalue()


def send_photo(chat_id: int | str, photo: bytes, caption: str = "") -> None:
    """Upload a generated JPEG card with the standard messenger actions."""
    boundary="----CARSTYLING31Boundary7MA4YWxkTrZu0gW"
    keyboard={"inline_keyboard":[[
        {"text":"WhatsApp","url":WHATSAPP_URL},
        {"text":"Telegram","url":TELEGRAM_URL}
    ]]}
    phone_offset=caption.find(CONTACT_PHONE)
    caption_entities=[]
    if phone_offset >= 0:
        caption_entities=[{"type":"phone_number","offset":len(caption[:phone_offset].encode("utf-16-le"))//2,"length":len(CONTACT_PHONE.encode("utf-16-le"))//2}]
    fields={"chat_id":str(chat_id),"caption":caption[:900],
            "caption_entities":json.dumps(caption_entities),
            "reply_markup":json.dumps(keyboard,ensure_ascii=False)}
    body=bytearray()
    for key,value in fields.items():
        body.extend(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{key}\"\r\n\r\n{value}\r\n".encode())
    body.extend(f"--{boundary}\r\nContent-Disposition: form-data; name=\"photo\"; filename=\"carstyling31.jpg\"\r\nContent-Type: image/jpeg\r\n\r\n".encode())
    body.extend(photo); body.extend(f"\r\n--{boundary}--\r\n".encode())
    request=urllib.request.Request(
        f"https://api.telegram.org/bot{BOT_TOKEN}/sendPhoto",data=bytes(body),
        headers={"Content-Type":f"multipart/form-data; boundary={boundary}"})
    with urllib.request.urlopen(request,timeout=45) as response:
        result=json.loads(response.read().decode("utf-8"))
    if not result.get("ok"):
        raise RuntimeError(f"Telegram sendPhoto failed: {result}")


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
    valid_codes = {str(client.get("id")): str(client.get("telegramConnectCode")) for client in all_clients(data) if client.get("telegramConnectCode")}
    for client_id, connection in list(state["connections"].items()):
        if valid_codes.get(client_id) != connection.get("code"):
            state["connections"].pop(client_id, None)
    for update in result.get("result", []):
        state["offset"] = max(int(state.get("offset", 0)), int(update.get("update_id", 0)) + 1)
        message = update.get("message") or {}
        chat_id = (message.get("chat") or {}).get("id")
        text = (message.get("text") or "").strip()
        if not chat_id or not text:
            continue
        command = text.split()[0].split("@")[0]
        if command == "/stop":
            removed = [key for key, value in state["connections"].items() if str(value.get("chat_id")) == str(chat_id)]
            for key in removed:
                state["connections"].pop(key, None)
            send_text(chat_id, "Уведомления CARSTYLING 31 отключены для этого Telegram-аккаунта.")
            continue
        if command == "/start":
            parts = text.split(maxsplit=1)
            code = parts[1].strip() if len(parts) > 1 else ""
            client = by_code.get(code)
            if client:
                client_id = str(client.get("id"))
                state["connections"][client_id] = {"chat_id": chat_id, "code": code}
                send_text(chat_id, f"Telegram подключён к уведомлениям CARSTYLING 31 для клиента {client.get('name', '')}. Напоминание будет приходить в 18:00 накануне записи. Для отключения отправьте /stop.")
            else:
                send_text(chat_id, "Не удалось подтвердить ссылку. Попросите студию CARSTYLING 31 создать новую ссылку подключения.")


def find_work(client: dict, work_id: object) -> dict | None:
    for car in client.get("cars", []):
        for work in car.get("works", []):
            if str(work.get("id")) == str(work_id):
                return work
    return None


def find_car_for_work(client: dict, work_id: object) -> dict:
    for car in client.get("cars", []):
        if any(str(work.get("id")) == str(work_id) for work in car.get("works", [])):
            return car
    return {}


def render_message(template: str, client: dict, appointment: dict, work: dict | None, car: dict | None = None, state: dict | None = None) -> str:
    lines = []
    total = 0.0
    for service in (work or {}).get("services") or []:
        name = str(service.get("name") or "Услуга")
        category = str(service.get("category") or "").strip()
        display_name = f"{category} — {name}" if category else name
        try:
            price = float(service.get("price") or 0)
        except (TypeError, ValueError):
            price = 0.0
        total += price
        lines.append(f"• {display_name} — {price:,.0f} ₽".replace(",", " "))
    total_text = f"{total:,.0f} ₽".replace(",", " ")
    if not lines:
        service_name = appointment.get("service")
        raw_price = appointment.get("price")
        if service_name or raw_price not in (None, ""):
            try:
                total = float(raw_price or 0)
            except (TypeError, ValueError):
                total = 0.0
            category = str(appointment.get("category") or "").strip()
            display_name = f"{category} — {service_name or 'Услуга'}" if category else (service_name or "Услуга")
            lines = [f"• {display_name} — {total:,.0f} ₽".replace(",", " ")]
            total_text = f"{total:,.0f} ₽".replace(",", " ")
        else:
            lines = ["• Детали услуги уточняются"]
            total_text = "не указана"
    date_value = datetime.strptime(str(appointment["date"]), "%Y-%m-%d").strftime("%d.%m.%Y")
    vehicle = " ".join(str((car or {}).get(key) or "") for key in ("brand", "model")).strip()
    values = {
        "name": str(client.get("name") or "клиент"),
        "date": date_value,
        "time": str(appointment.get("time") or "не указано"),
        "services": "\n".join(lines),
        "total": total_text,
        "vehicle": vehicle,
    }
    message = re.sub(r"\{(name|date|time|services|total)\}", lambda match: values[match.group(1)], template)
    headline = select_rotating_text(APPOINTMENT_HEADLINES, state if state is not None else {}, "appointment_headline")
    message = f"✨ {headline}\n\n{message}"

    # Every reminder must contain the appointment's date, time, studio name,
    # full service list, and total even if a rotated wording omits a field.
    required_details = []
    if date_value not in message:
        required_details.append(f"📅 Дата: {date_value}")
    if values["time"] not in message:
        required_details.append(f"⏰ Время: {values['time']}")
    if "CARSTYLING 31" not in message:
        required_details.append("📍 CARSTYLING 31")
    if vehicle and vehicle not in message:
        required_details.append(f"🚘 Автомобиль: {vehicle}")
    services_text = values["services"]
    if services_text not in message:
        required_details.append(f"🔧 Услуги:\n{services_text}")
    if total_text not in message:
        required_details.append(f"💰 Итого: {total_text}")
    if required_details:
        message = message.rstrip() + "\n\n" + "\n".join(required_details)
    if CONTACT_PHONE not in message:
        message = message.rstrip() + f"\n\n📞 {CONTACT_PHONE}"
    if "кнопки WhatsApp и Telegram ниже" not in message:
        message += "\nМессенджеры — кнопки WhatsApp и Telegram ниже."
    return message



def service_rows(work: dict | None, appointment: dict | None = None) -> tuple[list[tuple[str,str]], str]:
    rows=[]; total=0.0
    for item in (work or {}).get("services") or []:
        category=str(item.get("category") or "").strip()
        name=str(item.get("name") or "Услуга")
        try: price=float(item.get("price") or 0)
        except (TypeError,ValueError): price=0.0
        total+=price
        rows.append((f"{category} — {name}" if category else name,f"{price:,.0f} ₽".replace(","," ")))
    if not rows and appointment:
        name=str(appointment.get("service") or "Детали уточняются")
        category=str(appointment.get("category") or "").strip()
        if category:
            name=f"{category} — {name}"
        try: total=float(appointment.get("price") or 0)
        except (TypeError,ValueError): total=0.0
        rows=[(name,f"{total:,.0f} ₽".replace(","," "))] if appointment.get("service") else [(name,"")]
    return rows, f"{total:,.0f} ₽".replace(","," ") if rows else "не указана"


def send_appointment_card(chat_id, client, car, appointment, work, state):
    """Send the classic text-only appointment reminder with messenger buttons."""
    headline = select_rotating_text(APPOINTMENT_HEADLINES, state, "appointment_headline")
    rows, total = service_rows(work, appointment)
    date_value = str(appointment.get("date") or "")
    try:
        date_value = datetime.strptime(date_value, "%Y-%m-%d").strftime("%d.%m.%Y")
    except ValueError:
        pass
    vehicle = " ".join(
        str((car or {}).get(key) or "").strip()
        for key in ("brand", "model")
        if str((car or {}).get(key) or "").strip()
    )
    services_text = "\n".join(f"• {label} — {price}" for label, price in rows)
    name = str(client.get("name") or "клиент")
    time_value = str(appointment.get("time") or "не указано")
    message = (
        f"✨ {headline}\n\n"
        f"🚘 У вашего автомобиля завтра важный день!\n"
        f"{name}, напоминаем: ждём вас в CARSTYLING 31.\n\n"
        f"📅 {date_value} · {time_value}\n"
        f"🔧 {services_text}\n\n"
        f"💰 Итого: {total}\n"
        f"Будет удобно оплатить наличными — будем признательны. До встречи!\n\n"
        + (f"🚘 Автомобиль: {vehicle}\n\n" if vehicle else "")
        + f"📍 Адрес студии: {STUDIO_ADDRESS}\n"
        + f"📞 {CONTACT_PHONE}\n"
        + "Мессенджеры — кнопки WhatsApp и Telegram ниже."
    )
    send_ready_text(chat_id, message, include_map=True)


def send_work_card(chat_id, event_type, client, car, work, settings, state):
    """Send completed-work notifications as text, never as an image."""
    if event_type == "ready":
        send_ready_text(
            chat_id,
            render_work_event(event_type, client, car or {}, work, settings, state),
            include_review=True,
        )

def appointment_key(appointment: dict) -> str:
    return f"{appointment.get('id')}:{appointment.get('date')}:{appointment.get('time')}"


def select_rotating_text(items: list[str], state: dict, key: str) -> str:
    """Rotate through every wording before reshuffling, avoiding immediate repeats."""
    remaining_key = f"remaining_{key}_indices"
    last_key = f"last_{key}_index"
    remaining = state.get(remaining_key)
    if not isinstance(remaining, list) or any(
        not isinstance(index, int) or index < 0 or index >= len(items)
        for index in remaining
    ) or len(set(remaining)) != len(remaining):
        remaining = []
    if not remaining:
        remaining = list(range(len(items)))
        random.shuffle(remaining)
        previous = state.get(last_key)
        if len(remaining) > 1 and remaining[-1] == previous:
            # The next selection uses pop(), so protect the end of the shuffled list.
            remaining[-1], remaining[-2] = remaining[-2], remaining[-1]
    selected = remaining.pop()
    state[remaining_key] = remaining
    state[last_key] = selected
    return items[selected]


def render_work_event(event_type: str, client: dict, car: dict, work: dict, settings: dict, state: dict | None = None) -> str:
    services = []
    total = 0.0
    for service in work.get("services") or []:
        category = str(service.get("category") or "").strip()
        name = str(service.get("name") or "Услуга")
        try:
            price = float(service.get("price") or 0)
        except (TypeError, ValueError):
            price = 0.0
        total += price
        label = f"{category} — {name}" if category else name
        services.append(f"• {label} — {price:,.0f} ₽".replace(",", " "))
    services_text = "\n".join(services) or "• Детали уточняются"
    total_text = f"{total:,.0f} ₽".replace(",", " ")
    vehicle = " ".join(str(car.get(key) or "") for key in ("brand", "model")).strip()
    plate = str(car.get("plate") or "").strip()
    vehicle_line = " · ".join(part for part in (vehicle, plate) if part)
    if event_type == "ready":
        rotation_state = state if state is not None else {}
        intro = select_rotating_text(READY_TEMPLATES, rotation_state, "ready_intro").format(name=str(client.get("name") or ""))
        followup = select_rotating_text(READY_FOLLOWUPS, rotation_state, "ready_followup")
        contact_note = select_rotating_text(READY_CONTACT_LINES, rotation_state, "ready_contact")
        return (
            f"{intro}\n\n"
            f"CARSTYLING 31\n"
            f"{vehicle_line}\n\n"
            f"Выполненные работы:\n{services_text}\n\n"
            f"Итого: {total_text}\n"
            f"{followup}\n\n"
            f"📍 Адрес студии: {STUDIO_ADDRESS}\n"
            f"📞 {CONTACT_PHONE}\n"
            f"Мессенджеры — кнопки WhatsApp и Telegram ниже.\n\n"
            f"{contact_note}\n\n"
            f"⭐ Если вам понравился результат, будем благодарны за отзыв о нашей работе на Яндекс Картах. Это поможет другим автовладельцам выбрать CARSTYLING 31."
        )
    review_url = str(settings.get("telegramReviewUrl") or "").strip()
    message = (
        f"Спасибо, что выбрали CARSTYLING 31, {client.get('name', 'наш клиент')}!\n\n"
        f"Надеемся, результат вас радует. Будем благодарны, если вы поделитесь впечатлением о нашей работе."
    )
    if review_url:
        message += f"\n\nОставить отзыв: {review_url}"
    return message


def process_manual_requests(data: dict, state: dict) -> int:
    appointments = [item for item in data.get("appointments", []) if isinstance(item, dict)]
    clients = all_clients(data)
    connections = state.setdefault("connections", {})
    sent = set(state.setdefault("sent", []))
    deliveries = state.setdefault("deliveries", {})
    queue = list(state.get("manualQueue", []))
    remaining = []
    delivered = 0
    settings = data.get("studioSettings") or {}
    for request in queue:
        if not isinstance(request, dict):
            continue
        event_type = request.get("event_type")
        if event_type in ("ready", "review"):
            client_id = str(request.get("client_id"))
            client = next((item for item in clients if str(item.get("id")) == client_id), None)
            work = find_work(client, request.get("work_id")) if client else None
            event_key = f"{event_type}:{request.get('work_id')}"
            if event_key in sent:
                continue
            if not client or not work or work.get("status") != "Выполнено":
                deliveries[event_key] = {"status": "failed", "attempted_at": datetime.now(MOSCOW).isoformat(), "error": "Завершённая работа или клиент не найдены."}
                continue
            not_before = request.get("not_before")
            if not_before:
                try:
                    scheduled = datetime.fromisoformat(str(not_before).replace("Z", "+00:00")).astimezone(MOSCOW)
                except ValueError:
                    scheduled = datetime.now(MOSCOW)
                if datetime.now(MOSCOW) < scheduled:
                    remaining.append(request)
                    continue
            connection = connections.get(client_id)
            if not connection:
                deliveries[event_key] = {"status": "failed", "attempted_at": datetime.now(MOSCOW).isoformat(), "error": "Нет привязанного Telegram-чата."}
                remaining.append(request)
                continue
            car = next((item for item in client.get("cars", []) if any(str(entry.get("id")) == str(request.get("work_id")) for entry in item.get("works", []))), {})
            try:
                send_work_card(connection["chat_id"], event_type, client, car, work, settings, state) if event_type == "ready" else send_text(connection["chat_id"], render_work_event(event_type, client, car, work, settings, state))
            except (urllib.error.URLError, RuntimeError) as error:
                deliveries[event_key] = {"status": "failed", "attempted_at": datetime.now(MOSCOW).isoformat(), "error": str(error)[:300]}
                remaining.append(request)
                continue
            sent.add(event_key)
            deliveries[event_key] = {"status": "sent", "sent_at": datetime.now(MOSCOW).isoformat()}
            delivered += 1
            continue
        appointment = next((item for item in appointments if str(item.get("id")) == str(request.get("appointment_id"))), None)
        if not appointment or appointment.get("status") not in ("Запланирована", "Подтверждена"):
            if appointment:
                key = appointment_key(appointment)
                deliveries[key] = {"status": "failed", "attempted_at": datetime.now(MOSCOW).isoformat(), "error": "Запись отменена или недействительна."}
            continue
        key = appointment_key(appointment)
        if key in sent:
            deliveries[key] = {"status": "sent", "sent_at": deliveries.get(key, {}).get("sent_at") or datetime.now(MOSCOW).isoformat()}
            continue
        client_id = str(appointment.get("clientId"))
        client = next((item for item in clients if str(item.get("id")) == client_id), None)
        connection = connections.get(client_id)
        work = find_work(client, appointment.get("workId")) if client else None
        if not connection or not client:
            deliveries[key] = {"status": "failed", "attempted_at": datetime.now(MOSCOW).isoformat(), "error": "Нет привязанного Telegram-чата или карточки клиента."}
            remaining.append(request)
            continue
        if work and work.get("status") == "Отменено":
            deliveries[key] = {"status": "failed", "attempted_at": datetime.now(MOSCOW).isoformat(), "error": "Связанная работа отменена."}
            continue
        try:
            car = find_car_for_work(client, appointment.get("workId"))
            send_appointment_card(connection["chat_id"], client, car, appointment, work, state)
        except (urllib.error.URLError, RuntimeError) as error:
            deliveries[key] = {"status": "failed", "attempted_at": datetime.now(MOSCOW).isoformat(), "error": str(error)[:300]}
            remaining.append(request)
            continue
        sent.add(key)
        deliveries[key] = {"status": "sent", "sent_at": datetime.now(MOSCOW).isoformat()}
        delivered += 1
    state["sent"] = sorted(sent)
    state["deliveries"] = deliveries
    state["manualQueue"] = remaining
    return delivered


def send_due_reminders(data: dict, state: dict) -> int:
    settings = data.get("studioSettings") or {}
    if not settings.get("telegramEnabled"):
        print("Telegram reminders are disabled in app settings.")
        return 0
    connections = state.get("connections", {})
    sent = set(state.get("sent", []))
    deliveries = state.setdefault("deliveries", {})
    now = datetime.now(MOSCOW)
    delivered = 0
    clients = all_clients(data)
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
        reminder_at = (start - timedelta(days=1)).replace(hour=18, minute=0, second=0, microsecond=0)
        # If a polling run is delayed, send as soon as possible after 18:00,
        # but never after the appointment has started.
        if now < reminder_at or now >= start:
            continue
        dedupe_key = appointment_key(appointment)
        if dedupe_key in sent:
            deliveries.setdefault(dedupe_key, {"status": "sent"})
            continue
        client = next((item for item in clients if str(item.get("id")) == client_id), None)
        if not client:
            continue
        work = find_work(client, appointment.get("workId"))
        if work and work.get("status") == "Отменено":
            deliveries[dedupe_key] = {"status": "failed", "attempted_at": now.isoformat(), "error": "Связанная работа отменена."}
            continue
        try:
            # Appointment details are sufficient for a reminder when its work link is missing.
            car = find_car_for_work(client, appointment.get("workId"))
            send_appointment_card(connection["chat_id"], client, car, appointment, work, state)
        except (urllib.error.URLError, RuntimeError) as error:
            print(f"Could not send reminder for appointment {appointment.get('id')}: {error}", file=sys.stderr)
            deliveries[dedupe_key] = {"status": "failed", "attempted_at": now.isoformat(), "error": str(error)[:300]}
            continue
        sent.add(dedupe_key)
        deliveries[dedupe_key] = {"status": "sent", "sent_at": now.isoformat()}
        delivered += 1
    state["sent"] = sorted(sent)
    state["deliveries"] = deliveries
    return delivered


def main() -> None:
    if not BOT_TOKEN:
        raise RuntimeError("Set the TELEGRAM_BOT_TOKEN secret before enabling scheduled reminders.")
    if not DATA_REPOSITORY or not DATA_TOKEN:
        raise RuntimeError("Set CARSTYLING_DATA_REPOSITORY and CARSTYLING_DATA_TOKEN secrets.")
    # Confirm the token can see the private repository before checking its data file.
    repository = github_api("GET", f"{API}/repos/{DATA_REPOSITORY}")
    if not repository:
        raise RuntimeError(
            "The configured private data repository is not accessible to this token. "
            "Check CARSTYLING_DATA_REPOSITORY and ensure the fine-grained token includes "
            "this exact repository with Contents: Read and write."
        )

    data, _ = read_private_json("data.json")
    if not data:
        raise RuntimeError(
            "GitHub can see the private repository, but its root data.json is not readable. "
            "Confirm that data.json exists in the repository root and that the fine-grained "
            "token has Contents: Read and write for this exact repository."
        )
    state, state_sha = read_private_json("telegram-state.json")
    state.setdefault("offset", 0)
    state.setdefault("connections", {})
    state.setdefault("sent", [])
    before = json.dumps(state, ensure_ascii=False, sort_keys=True)
    process_updates(data, state)
    manual_delivered = process_manual_requests(data, state)
    scheduled_delivered = send_due_reminders(data, state)
    delivered = manual_delivered + scheduled_delivered
    after = json.dumps(state, ensure_ascii=False, sort_keys=True)
    if after != before:
        write_private_json("telegram-state.json", state, state_sha, "Обновить состояние Telegram-уведомлений")
    print(f"Telegram reminder run completed. Delivered: {delivered}; linked chats: {len(state['connections'])}.")


if __name__ == "__main__":
    main()
