#!/usr/bin/env python3
"""Publish an encrypted, synthetic-only interactive demo payload to GitHub Pages."""
from __future__ import annotations

import argparse
import base64
import json
import os
import shutil
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

REPOSITORY = os.environ.get("CARSTYLING_DATA_REPOSITORY", "").strip()
TOKEN = os.environ.get("CARSTYLING_DATA_TOKEN", "").strip()
BASE_URL = "https://vane4ek1525-lab.github.io/Carstyling-31-baza/"
FEED_DIR = Path("public/demo-feed")

SAMPLE = {
    "enabled": True,
    "data": {
        "clients": [
            {"id": 101, "name": "Александр Ковалёв", "phone": "+7 900 111-22-33", "cars": [{"id": 1001, "brand": "BMW", "model": "M4 Competition", "plate": "А111АА31", "works": []}]},
            {"id": 102, "name": "Мария Белова", "phone": "+7 900 222-33-44", "cars": [{"id": 1002, "brand": "Mercedes-Benz", "model": "C 200", "plate": "В222ВВ31", "works": []}]},
            {"id": 103, "name": "Дмитрий Орлов", "phone": "+7 900 333-44-55", "cars": [{"id": 1003, "brand": "Mitsubishi", "model": "Lancer 9", "plate": "Е333КХ31", "works": []}]},
        ],
        "appointments": [
            {"id": 201, "clientId": 101, "date": "2027-01-05", "time": "11:00", "service": "Полировка + броня фар", "status": "Запланирована"},
            {"id": 202, "clientId": 102, "date": "2027-01-06", "time": "14:30", "service": "Оклейка броне плёнкой", "status": "Подтверждена"},
        ],
    },
}


def api(method: str, url: str, payload: dict | None = None) -> dict:
    body = json.dumps(payload).encode() if payload is not None else None
    headers = {"Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}
    if TOKEN:
        headers["Authorization"] = f"Bearer {TOKEN}"
    if body is not None:
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(url, data=body, method=method, headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=25) as response:
            raw = response.read().decode()
        return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return {}
        raise RuntimeError(f"GitHub API error ({error.code}): {error.read().decode(errors='replace')}") from error


def private_config() -> dict:
    if not REPOSITORY or not TOKEN:
        raise RuntimeError("Missing private data repository credentials.")
    url = f"https://api.github.com/repos/{REPOSITORY}/contents/demo-share.json"
    file = api("GET", url)
    if not file:
        return {"enabled": False, "token": ""}
    raw = base64.b64decode(file.get("content", "")).decode()
    value = json.loads(raw)
    return value if isinstance(value, dict) else {"enabled": False, "token": ""}


def fetch_current() -> dict | None:
    url = BASE_URL + "demo-feed/data.enc.json"
    request = urllib.request.Request(url, headers={"Cache-Control": "no-cache", "Pragma": "no-cache"})
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            value = json.loads(response.read().decode())
        return value if isinstance(value, dict) else {"invalid": True}
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return None
        raise


def encrypt(payload: dict, key: str) -> dict:
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    if len(key) != 64 or any(c not in "0123456789abcdef" for c in key):
        raise ValueError("Invalid demo access key.")
    nonce = os.urandom(12)
    encrypted = AESGCM(bytes.fromhex(key)).encrypt(nonce, json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode(), None)
    return {"algorithm": "AES-256-GCM", "iv": base64.b64encode(nonce).decode(), "data": base64.b64encode(encrypted).decode()}


def decrypt(envelope: dict, key: str) -> dict:
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    if envelope.get("algorithm") != "AES-256-GCM":
        raise ValueError("Unsupported demo encryption.")
    raw = AESGCM(bytes.fromhex(key)).decrypt(base64.b64decode(envelope["iv"]), base64.b64decode(envelope["data"]), None)
    return json.loads(raw.decode())


def changed() -> bool:
    config = private_config()
    key = str(config.get("token") or "")
    enabled = config.get("enabled") is True and len(key) == 64 and all(c in "0123456789abcdef" for c in key)
    current = fetch_current()
    if not enabled:
        result = current is not None
    elif current is None:
        result = True
    else:
        try:
            result = decrypt(current, key) != SAMPLE
        except Exception:
            result = True
    output = os.environ.get("GITHUB_OUTPUT")
    if output:
        with open(output, "a", encoding="utf-8") as handle:
            handle.write(f"demo_changed={'true' if result else 'false'}\\n")
    print(f"Demo publication required: {result}")
    return result


def prepare() -> None:
    config = private_config()
    key = str(config.get("token") or "")
    enabled = config.get("enabled") is True and len(key) == 64 and all(c in "0123456789abcdef" for c in key)
    if FEED_DIR.exists():
        shutil.rmtree(FEED_DIR)
    FEED_DIR.mkdir(parents=True, exist_ok=True)
    if enabled:
        (FEED_DIR / "data.enc.json").write_text(json.dumps(encrypt(SAMPLE, key), separators=(",", ":")), encoding="utf-8")
        print("Prepared encrypted synthetic demo payload.")
    else:
        print("Demo sharing disabled; public demo feed will be removed.")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--prepare", action="store_true")
    args = parser.parse_args()
    if args.check == args.prepare:
        parser.error("Choose exactly one of --check or --prepare.")
    changed() if args.check else prepare()


if __name__ == "__main__":
    main()
