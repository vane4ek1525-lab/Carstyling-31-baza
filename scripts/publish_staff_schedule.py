#!/usr/bin/env python3
"""Build a minimal public snapshot for the passwordless staff schedule link."""
from __future__ import annotations

import argparse
import base64
import json
import os
import shutil
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

MOSCOW = ZoneInfo("Europe/Moscow")
DATA_REPOSITORY = os.environ.get("CARSTYLING_DATA_REPOSITORY", "").strip()
DATA_TOKEN = os.environ.get("CARSTYLING_DATA_TOKEN", "").strip()
PAGES_BASE_URL = "https://vane4ek1525-lab.github.io/Carstyling-31-baza/"
FEED_DIR = Path("public/staff-feed")


def api_request(method: str, url: str, payload: dict | None = None) -> dict:
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8") if payload is not None else None
    headers = {"Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}
    if DATA_TOKEN:
        headers["Authorization"] = f"Bearer {DATA_TOKEN}"
    if body is not None:
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(url, data=body, method=method, headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            raw = response.read().decode("utf-8")
        return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return {}
        details = error.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"GitHub API request failed ({error.code}): {details}") from error


def read_private_json(path: str) -> dict:
    if not DATA_REPOSITORY or not DATA_TOKEN:
        raise RuntimeError("Missing CARSTYLING_DATA_REPOSITORY or CARSTYLING_DATA_TOKEN.")
    url = f"https://api.github.com/repos/{DATA_REPOSITORY}/contents/{urllib.parse.quote(path)}"
    file = api_request("GET", url)
    if not file:
        return {}
    content = file.get("content", "")
    if file.get("encoding") == "base64" and content:
        raw = base64.b64decode(content).decode("utf-8")
    else:
        blob = api_request("GET", f"https://api.github.com/repos/{DATA_REPOSITORY}/git/blobs/{file['sha']}")
        raw = base64.b64decode(blob.get("content", "")).decode("utf-8")
    value = json.loads(raw)
    return value if isinstance(value, dict) else {}


def find_car(client: dict, car_id: object) -> dict | None:
    for car in client.get("cars", []):
        if str(car.get("id")) == str(car_id):
            return car
    return None


def service_list(raw_services: object) -> list[dict]:
    result = []
    if not isinstance(raw_services, list):
        return result
    for service in raw_services:
        if not isinstance(service, dict):
            continue
        name = str(service.get("name") or "").strip()
        category = str(service.get("category") or "").strip()
        if name:
            result.append({"category": category, "name": name})
    return result


def build_public_schedule(data: dict, today: date | None = None, now: datetime | None = None) -> dict:
    now = now or datetime.now(MOSCOW)
    today = today or now.date()
    clients = [client for client in data.get("clients", []) if isinstance(client, dict)]
    clients_by_id = {str(client.get("id")): client for client in clients}
    appointments = [item for item in data.get("appointments", []) if isinstance(item, dict)]
    records: list[dict] = []
    represented_work_ids: set[str] = set()
    represented_slots: set[tuple[str, str, str, str]] = set()
    cancelled_work_ids: set[str] = set()

    def valid_future(value: object, time_value: object = None) -> bool:
        try:
            day = date.fromisoformat(str(value))
        except (TypeError, ValueError):
            return False
        if day < today:
            return False
        if day > today or not time_value:
            return True
        try:
            parsed_time = datetime.strptime(str(time_value), "%H:%M").time()
        except ValueError:
            return True
        return datetime.combine(day, parsed_time, tzinfo=MOSCOW) >= now

    def append_record(client: dict, car: dict | None, day: str, time: object, services: list[dict], status: str) -> None:
        if not services:
            return
        records.append({
            "date": day,
            "time": str(time or "—"),
            "client": str(client.get("name") or "Клиент"),
            "car": " ".join(part for part in [str((car or {}).get("brand") or "").strip(), str((car or {}).get("model") or "").strip()] if part) or "Автомобиль не указан",
            "services": services,
            "status": status,
        })

    for appointment in appointments:
        status = str(appointment.get("status") or "")
        work_id = appointment.get("workId")
        if status == "Отменена":
            if work_id is not None:
                cancelled_work_ids.add(str(work_id))
            continue
        if status not in ("Запланирована", "Подтверждена") or not valid_future(appointment.get("date"), appointment.get("time")):
            continue
        client = clients_by_id.get(str(appointment.get("clientId")))
        if not client:
            continue
        car = find_car(client, appointment.get("carId"))
        linked_work = None
        if work_id is not None:
            for candidate_car in client.get("cars", []):
                linked_work = next((work for work in candidate_car.get("works", []) if str(work.get("id")) == str(work_id)), None)
                if linked_work:
                    break
        if linked_work and linked_work.get("status") in ("Выполнено", "Отменено"):
            if str(work_id) not in cancelled_work_ids:
                continue
        services = service_list((linked_work or {}).get("services"))
        if not services:
            service_name = str(appointment.get("service") or "").strip()
            category = str(appointment.get("category") or "").strip()
            services = [{"category": category, "name": service_name}] if service_name else []
        display_status = str(linked_work.get("status")) if linked_work and linked_work.get("status") in ("Запланировано", "В работе") else status
        append_record(client, car, str(appointment["date"]), appointment.get("time"), services, display_status)
        if work_id is not None:
            represented_work_ids.add(str(work_id))
        represented_slots.add((str(client.get("id")), str(appointment.get("carId") or ""), str(appointment.get("date")), str(appointment.get("time") or "")))

    for client in clients:
        for car in client.get("cars", []):
            for work in car.get("works", []):
                work_id = str(work.get("id"))
                status = str(work.get("status") or "")
                day = str(work.get("date") or "")
                if status not in ("Запланировано", "В работе") or not valid_future(day, work.get("time")):
                    continue
                if work_id in represented_work_ids or work_id in cancelled_work_ids:
                    continue
                slot = (str(client.get("id")), str(car.get("id") or ""), day, str(work.get("time") or ""))
                if slot in represented_slots:
                    continue
                append_record(client, car, day, work.get("time"), service_list(work.get("services")), status)
                represented_slots.add(slot)

    records.sort(key=lambda item: (item["date"], item["time"], item["client"]))
    return {"updatedAt": str(data.get("updatedAt") or ""), "appointments": records}


def encrypt_public_payload(payload: dict, token: str) -> dict:
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    if len(token) != 64 or any(char not in "0123456789abcdef" for char in token):
        raise ValueError("Invalid staff share key.")
    nonce = os.urandom(12)
    ciphertext = AESGCM(bytes.fromhex(token)).encrypt(
        nonce,
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8"),
        None,
    )
    return {
        "algorithm": "AES-256-GCM",
        "iv": base64.b64encode(nonce).decode("ascii"),
        "data": base64.b64encode(ciphertext).decode("ascii"),
    }


def decrypt_public_payload(envelope: dict, token: str) -> dict:
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    if envelope.get("algorithm") != "AES-256-GCM":
        raise ValueError("Unsupported staff schedule encryption.")
    nonce = base64.b64decode(envelope["iv"], validate=True)
    ciphertext = base64.b64decode(envelope["data"], validate=True)
    plaintext = AESGCM(bytes.fromhex(token)).decrypt(nonce, ciphertext, None)
    value = json.loads(plaintext.decode("utf-8"))
    if not isinstance(value, dict):
        raise ValueError("Invalid staff schedule payload.")
    return value


def fetch_published_envelope() -> dict | None:
    url = f"{PAGES_BASE_URL}staff-feed/data.enc.json"
    request = urllib.request.Request(url, headers={"Cache-Control": "no-cache", "Pragma": "no-cache"})
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            raw = response.read().decode("utf-8")
        try:
            value = json.loads(raw)
        except json.JSONDecodeError:
            return {"invalid": True}
        return value if isinstance(value, dict) else {"invalid": True}
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return None
        raise


def current_settings() -> tuple[dict, dict]:
    data = read_private_json("data.json")
    if not data:
        raise RuntimeError("Private data.json is empty or unavailable.")
    share = read_private_json("staff-share.json")
    return data, share


def check_changed() -> bool:
    data, share = current_settings()
    token = str(share.get("token") or "")
    enabled = share.get("enabled") is True and len(token) == 64 and all(char in "0123456789abcdef" for char in token)
    current = fetch_published_envelope()
    if enabled:
        expected = build_public_schedule(data)
        if current is None:
            changed = True
        else:
            try:
                changed = decrypt_public_payload(current, token) != expected
            except Exception:
                # A rotated key cannot decrypt the old snapshot, so publish a fresh one.
                changed = True
    else:
        changed = current is not None
    output = os.environ.get("GITHUB_OUTPUT")
    if output:
        with open(output, "a", encoding="utf-8") as file:
            file.write(f"changed={'true' if changed else 'false'}\\n")
    print(f"Staff schedule publication required: {changed}")
    return changed

def prepare_public_files() -> None:
    data, share = current_settings()
    if FEED_DIR.exists():
        shutil.rmtree(FEED_DIR)
    FEED_DIR.mkdir(parents=True, exist_ok=True)
    token = str(share.get("token") or "")
    enabled = share.get("enabled") is True and len(token) == 64 and all(char in "0123456789abcdef" for char in token)
    if enabled:
        payload = build_public_schedule(data)
        target = FEED_DIR / "data.enc.json"
        envelope = encrypt_public_payload(payload, token)
        target.write_text(json.dumps(envelope, separators=(",", ":")), encoding="utf-8")
        print(f"Prepared a sanitized staff schedule with {len(payload['appointments'])} upcoming records.")
    else:
        print("Staff sharing is disabled; the next Pages deployment removes the public schedule feed.")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--prepare", action="store_true")
    args = parser.parse_args()
    if args.check == args.prepare:
        parser.error("Choose exactly one of --check or --prepare.")
    if args.check:
        check_changed()
    else:
        prepare_public_files()


if __name__ == "__main__":
    main()
