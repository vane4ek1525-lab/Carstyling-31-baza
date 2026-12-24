import unittest
from unittest.mock import patch

import telegram_reminders as reminders


class ManualReminderTests(unittest.TestCase):
    def make_data(self):
        work = {
            "id": 90,
            "status": "Запланировано",
            "services": [{"name": "Полировка фар", "price": 3500}],
        }
        client = {
            "id": 5,
            "name": "Тестовый клиент",
            "cars": [{"id": 6, "works": [work]}],
        }
        appointment = {
            "id": 200,
            "date": "2026-12-24",
            "time": "12:00",
            "clientId": 5,
            "workId": 90,
            "status": "Запланирована",
            "service": "Полировка фар",
            "price": 3500,
        }
        data = {
            "studioSettings": {
                "telegramEnabled": False,
                "telegramMessageTemplate": "Запись {date} в {time}: {services}. Итого {total}",
            },
            "clients": [client],
            "appointments": [appointment],
        }
        state = {
            "connections": {"5": {"chat_id": 12345}},
            "sent": [],
            "deliveries": {},
            "manualQueue": [{"request_id": "req-1", "appointment_id": 200}],
        }
        return data, state

    def test_manual_send_succeeds_even_if_automatic_reminders_are_disabled(self):
        data, state = self.make_data()
        with patch.object(reminders, "send_text") as send:
            delivered = reminders.process_manual_requests(data, state)

        self.assertEqual(delivered, 1)
        self.assertEqual(state["manualQueue"], [])
        self.assertIn("200:2026-12-24:12:00", state["sent"])
        self.assertEqual(state["deliveries"]["200:2026-12-24:12:00"]["status"], "sent")
        send.assert_called_once()
        self.assertEqual(send.call_args.args[0], 12345)
        self.assertIn("3 500 ₽", send.call_args.args[1])


    def test_manual_send_uses_appointment_details_when_linked_work_is_missing(self):
        data, state = self.make_data()
        data["clients"][0]["cars"][0]["works"] = []
        with patch.object(reminders, "send_text") as send:
            delivered = reminders.process_manual_requests(data, state)

        self.assertEqual(delivered, 1)
        self.assertEqual(state["manualQueue"], [])
        send.assert_called_once()
        self.assertIn("Полировка фар", send.call_args.args[1])
        self.assertIn("3 500 ₽", send.call_args.args[1])

    def test_automatic_send_uses_appointment_details_when_linked_work_is_missing(self):
        data, state = self.make_data()
        data["studioSettings"]["telegramEnabled"] = True
        future = reminders.datetime.now(reminders.MOSCOW) + reminders.timedelta(minutes=30)
        data["appointments"][0]["date"] = future.strftime("%Y-%m-%d")
        data["appointments"][0]["time"] = future.strftime("%H:%M")
        data["clients"][0]["cars"][0]["works"] = []
        state["manualQueue"] = []
        with patch.object(reminders, "send_text") as send:
            delivered = reminders.send_due_reminders(data, state)

        self.assertEqual(delivered, 1)
        send.assert_called_once()
        self.assertIn("Полировка фар", send.call_args.args[1])

    def test_automatic_send_without_linked_work_or_appointment_details_is_clear(self):
        data, state = self.make_data()
        data["studioSettings"]["telegramEnabled"] = True
        future = reminders.datetime.now(reminders.MOSCOW) + reminders.timedelta(minutes=30)
        data["appointments"][0]["date"] = future.strftime("%Y-%m-%d")
        data["appointments"][0]["time"] = future.strftime("%H:%M")
        data["appointments"][0].pop("service", None)
        data["appointments"][0].pop("price", None)
        data["clients"][0]["cars"][0]["works"] = []
        state["manualQueue"] = []
        with patch.object(reminders, "send_text") as send:
            delivered = reminders.send_due_reminders(data, state)

        self.assertEqual(delivered, 1)
        send.assert_called_once()
        message = send.call_args.args[1]
        self.assertIn("Детали услуги уточняются", message)
        self.assertIn("не указана", message)
        self.assertNotIn("0 ₽", message)

    def test_missing_telegram_connection_keeps_request_and_marks_failure(self):
        data, state = self.make_data()
        state["connections"] = {}
        delivered = reminders.process_manual_requests(data, state)

        self.assertEqual(delivered, 0)
        self.assertEqual(len(state["manualQueue"]), 1)
        self.assertEqual(state["deliveries"]["200:2026-12-24:12:00"]["status"], "failed")


if __name__ == "__main__":
    unittest.main()
