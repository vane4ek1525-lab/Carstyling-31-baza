import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from datetime import date, datetime
from zoneinfo import ZoneInfo

from publish_staff_schedule import build_public_schedule, check_changed, decrypt_public_payload, encrypt_public_payload


class StaffScheduleTests(unittest.TestCase):
    def setUp(self):
        self.data = {
            "updatedAt": "2026-12-27T10:00:00+03:00",
            "clients": [{
                "id": 1, "name": "Иван", "phone": "+79990000000", "debt": 5000,
                "cars": [{
                    "id": 11, "brand": "Mitsubishi", "model": "Lancer", "plate": "А123БВ31",
                    "works": [
                        {"id": 100, "date": "2026-12-28", "time": "10:00", "status": "Запланировано",
                         "services": [{"category": "Оклейка броне плёнкой", "name": "Фары", "price": 3000, "cost": 1000}], "note": "Скрытая заметка"},
                        {"id": 101, "date": "2026-12-29", "time": "11:00", "status": "Выполнено",
                         "services": [{"category": "Электро", "name": "Магнитола", "price": 1000}]},
                        {"id": 102, "date": "2026-12-30", "time": "12:00", "status": "Отменено",
                         "services": [{"category": "Фары", "name": "Полировка"}]},
                    ],
                }],
            }],
            "appointments": [
                {"id": 200, "date": "2026-12-28", "time": "10:00", "clientId": 1, "carId": 11,
                 "service": "Фары", "category": "Оклейка броне плёнкой", "price": 3000, "note": "Не публиковать",
                 "status": "Запланирована", "workId": 100},
                {"id": 201, "date": "2026-12-29", "time": "13:00", "clientId": 1, "carId": 11,
                 "service": "Установка магнитолы", "category": "Электро", "price": 5000, "status": "Подтверждена"},
                {"id": 202, "date": "2026-12-30", "time": "14:00", "clientId": 1, "carId": 11,
                 "service": "Тонер", "category": "Фары", "status": "Отменена"},
            ],
        }

    def test_includes_only_future_planned_records_and_deduplicates_linked_work(self):
        result = build_public_schedule(self.data, date(2026, 12, 27))
        self.assertEqual(len(result["appointments"]), 2)
        first, second = result["appointments"]
        self.assertEqual((first["date"], first["time"]), ("2026-12-28", "10:00"))
        self.assertEqual(first["services"], [{"category": "Оклейка броне плёнкой", "name": "Фары"}])
        self.assertEqual(second["services"], [{"category": "Электро", "name": "Установка магнитолы"}])

    def test_does_not_expose_prices_notes_phones_debt_or_license_plate(self):
        result = build_public_schedule(self.data, date(2026, 12, 27))
        serialized = str(result)
        for forbidden in ("5000", "3000", "1000", "Скрытая заметка", "Не публиковать", "+79990000000", "А123БВ31", "debt", "phone", "plate", "note", "price", "cost"):
            self.assertNotIn(forbidden, serialized)

    def test_encrypted_snapshot_contains_no_plaintext_and_requires_the_link_key(self):
        token = "ab" * 32
        payload = build_public_schedule(self.data, date(2026, 12, 27))
        envelope = encrypt_public_payload(payload, token)
        serialized = str(envelope)
        self.assertNotIn("Иван", serialized)
        self.assertNotIn("Mitsubishi", serialized)
        self.assertEqual(decrypt_public_payload(envelope, token), payload)
        with self.assertRaises(Exception):
            decrypt_public_payload(envelope, "cd" * 32)

    def test_includes_all_same_day_records_even_when_their_time_has_passed(self):
        data = json.loads(json.dumps(self.data))
        data["appointments"].extend([
            {"id": 203, "date": "2026-12-27", "time": "14:00", "clientId": 1, "carId": 11,
             "service": "Прошедшая работа", "status": "Запланирована"},
            {"id": 204, "date": "2026-12-27", "time": "16:00", "clientId": 1, "carId": 11,
             "service": "Будущая работа", "status": "Запланирована"},
        ])
        now = datetime(2026, 12, 27, 15, 0, tzinfo=ZoneInfo("Europe/Moscow"))
        result = build_public_schedule(data, date(2026, 12, 27), now)
        self.assertIn("Прошедшая работа", str(result))
        self.assertIn("Будущая работа", str(result))

    def test_completed_or_cancelled_linked_work_is_hidden(self):
        data = json.loads(json.dumps(self.data))
        data["clients"][0]["cars"][0]["works"][0]["status"] = "Выполнено"
        data["appointments"][2]["status"] = "Запланирована"
        data["appointments"][2]["workId"] = 102
        result = build_public_schedule(data, date(2026, 12, 27))
        serialized = str(result)
        self.assertNotIn("Фары", serialized)
        self.assertNotIn("Полировка", serialized)
        self.assertEqual(len(result["appointments"]), 1)

    def test_check_changed_handles_disabled_link_without_existing_feed(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "github-output.txt"
            with patch("publish_staff_schedule.read_private_json", side_effect=[self.data, {"enabled": False, "token": ""}]), \
                 patch("publish_staff_schedule.fetch_published_envelope", return_value=None), \
                 patch.dict(os.environ, {"GITHUB_OUTPUT": str(output)}):
                self.assertFalse(check_changed())
            self.assertIn("changed=false", output.read_text(encoding="utf-8"))

    def test_check_changed_requests_publication_for_new_link(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "github-output.txt"
            with patch("publish_staff_schedule.read_private_json", side_effect=[self.data, {"enabled": True, "token": "ab" * 32}]), \
                 patch("publish_staff_schedule.fetch_published_envelope", return_value=None), \
                 patch.dict(os.environ, {"GITHUB_OUTPUT": str(output)}):
                self.assertTrue(check_changed())
            self.assertIn("changed=true", output.read_text(encoding="utf-8"))

    def test_excludes_records_before_today(self):
        result = build_public_schedule(self.data, date(2026, 12, 29))
        self.assertEqual(len(result["appointments"]), 1)
        self.assertEqual(result["appointments"][0]["date"], "2026-12-29")


if __name__ == "__main__":
    unittest.main()
