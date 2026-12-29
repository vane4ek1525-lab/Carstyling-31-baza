import unittest
from datetime import datetime as RealDateTime
from unittest.mock import patch

import telegram_reminders as reminders


class FrozenDateTime(RealDateTime):
    current = None

    @classmethod
    def now(cls, tz=None):
        value = cls.current
        return value.astimezone(tz) if tz else value.replace(tzinfo=None)


class ReminderTests(unittest.TestCase):
    def make_data(self):
        work = {"id": 90, "status": "Запланировано", "services": [{"name": "Полировка фар", "price": 3500}]}
        client = {"id": 5, "name": "Тестовый клиент", "cars": [{"id": 6, "works": [work]}]}
        appointment = {"id": 200, "date": "2026-12-12", "time": "12:00", "clientId": 5, "workId": 90, "status": "Запланирована", "service": "Полировка фар", "price": 3500}
        data = {"studioSettings": {"telegramEnabled": True, "telegramMessageTemplate": "Запись {date} в {time}: {services}. Итого {total}"}, "clients": [client], "appointments": [appointment]}
        state = {"connections": {"5": {"chat_id": 12345}}, "sent": [], "deliveries": {}, "manualQueue": []}
        return data, state

    def run_at(self, data, state, local_time):
        FrozenDateTime.current = RealDateTime.fromisoformat(local_time).replace(tzinfo=reminders.MOSCOW)
        with patch.object(reminders, "datetime", FrozenDateTime), patch.object(reminders, "send_ready_text") as send:
            delivered = reminders.send_due_reminders(data, state)
        return delivered, send

    def test_sends_at_1800_on_calendar_day_before_appointment(self):
        data, state = self.make_data()
        delivered, send = self.run_at(data, state, "2026-12-11T18:00:00")
        self.assertEqual(delivered, 1)
        send.assert_called_once()
        self.assertIn("12.12.2026", send.call_args.args[1])
        self.assertIn("12:00", send.call_args.args[1])
        self.assertEqual(state["deliveries"]["200:2026-12-12:12:00"]["status"], "sent")

    def test_does_not_send_before_1800_previous_day(self):
        data, state = self.make_data()
        delivered, send = self.run_at(data, state, "2026-12-11T17:59:00")
        self.assertEqual(delivered, 0)
        send.assert_not_called()

    def test_sends_if_worker_was_delayed_after_1800(self):
        data, state = self.make_data()
        delivered, send = self.run_at(data, state, "2026-12-11T18:07:00")
        self.assertEqual(delivered, 1)
        send.assert_called_once()

    def test_does_not_send_after_appointment_has_started(self):
        data, state = self.make_data()
        delivered, send = self.run_at(data, state, "2026-12-12T12:01:00")
        self.assertEqual(delivered, 0)
        send.assert_not_called()

    def test_appointment_reminder_includes_the_car_linked_to_the_work_and_contact_buttons(self):
        data, state = self.make_data()
        data["clients"][0]["cars"][0].update({"brand": "Kia", "model": "Rio"})
        delivered, send = self.run_at(data, state, "2026-12-11T18:00:00")
        self.assertEqual(delivered, 1)
        message = send.call_args.args[1]
        self.assertIn("Kia Rio", message)
        self.assertIn("+79040873995", message)
        self.assertEqual(send.call_args.args[0], 12345)
        self.assertIn("Kia Rio", message)

    def test_appointment_reminder_hides_vehicle_when_no_car_is_linked_and_includes_studio_map(self):
        data, state = self.make_data()
        delivered, send = self.run_at(data, state, "2026-12-11T18:00:00")
        self.assertEqual(delivered, 1)
        message = send.call_args.args[1]
        self.assertNotIn("Автомобиль:", message)
        self.assertNotIn("уточняется", message)
        self.assertIn("ряд № 21, место 12, территория ГСК Северный", message)
        self.assertTrue(send.call_args.kwargs.get("include_map"))

    def test_automatic_send_uses_appointment_details_when_linked_work_is_missing(self):
        data, state = self.make_data()
        data["clients"][0]["cars"][0]["works"] = []
        delivered, send = self.run_at(data, state, "2026-12-11T18:00:00")
        self.assertEqual(delivered, 1)
        send.assert_called_once()
        self.assertIn("Полировка фар", send.call_args.args[1])
        self.assertIn("3 500 ₽", send.call_args.args[1])

    def test_manual_send_succeeds_even_if_automatic_reminders_are_disabled(self):
        data, state = self.make_data()
        data["studioSettings"]["telegramEnabled"] = False
        state["manualQueue"] = [{"request_id": "req-1", "appointment_id": 200}]
        with patch.object(reminders, "send_ready_text") as send:
            delivered = reminders.process_manual_requests(data, state)
        self.assertEqual(delivered, 1)
        self.assertEqual(state["manualQueue"], [])
        self.assertIn("200:2026-12-12:12:00", state["sent"])
        send.assert_called_once()
        self.assertEqual(send.call_args.args[0], 12345)

    def test_appointment_sender_adds_yandex_map_button_without_removing_messengers(self):
        with patch.object(reminders, "send_text") as send:
            reminders.send_ready_text(12345, "Тестовое уведомление", include_map=True)
        keyboard = send.call_args.kwargs["reply_markup"]["inline_keyboard"]
        self.assertEqual(keyboard[0][0]["url"], reminders.WHATSAPP_URL)
        self.assertEqual(keyboard[0][1]["url"], reminders.TELEGRAM_URL)
        self.assertEqual(keyboard[1][0]["text"], "📍 Открыть маршрут")
        self.assertEqual(keyboard[1][0]["url"], reminders.STUDIO_MAP_URL)

    def test_ready_sender_adds_yandex_review_button_without_removing_messenger_buttons(self):
        with patch.object(reminders, "send_text") as send:
            reminders.send_ready_text(12345, "Готово!", include_review=True)
        keyboard = send.call_args.kwargs["reply_markup"]["inline_keyboard"]
        self.assertEqual(keyboard[0][0]["url"], reminders.WHATSAPP_URL)
        self.assertEqual(keyboard[0][1]["url"], reminders.TELEGRAM_URL)
        self.assertEqual(keyboard[1][0]["text"], "⭐ Оставить отзыв на Яндекс Картах")
        self.assertEqual(keyboard[1][0]["url"], reminders.STUDIO_REVIEW_URL)

    def test_vehicle_ready_event_is_sent_for_completed_work(self):
        data, state = self.make_data()
        work = data["clients"][0]["cars"][0]["works"][0]
        work["status"] = "Выполнено"
        data["clients"][0]["cars"][0].update({"brand": "Mitsubishi", "model": "Lancer 9", "plate": "А123ВС31"})
        state["manualQueue"] = [{"request_id": "ready-1", "event_type": "ready", "client_id": 5, "work_id": 90}]
        with patch.object(reminders, "send_ready_text") as send:
            delivered = reminders.process_manual_requests(data, state)
        self.assertEqual(delivered, 1)
        message = send.call_args.args[1]
        self.assertTrue(any(message.startswith(prefix) for prefix in ("✨", "🚘", "🏁", "💎", "⚡", "🛠", "🌟", "🚗", "🎯", "🔧", "😎", "📣", "🚀", "💫", "🔝", "🧽", "🏆", "🚦", "📍")) or "финишная прямая" in message)
        self.assertIn("CARSTYLING 31", message)
        self.assertIn("Mitsubishi Lancer 9", message)
        self.assertIn("📍 Адрес студии: ряд № 21, место 12, территория ГСК Северный", message)
        self.assertIn("Полировка фар", message)
        self.assertIn("3 500 ₽", message)
        self.assertIn("+79040873995", message)
        self.assertIn("WhatsApp", message)
        self.assertIn("Telegram", message)
        self.assertEqual(send.call_args.args[0], 12345)
        self.assertTrue(send.call_args.kwargs.get("include_review"))
        self.assertTrue(any(phrase in message for phrase in reminders.READY_CONTACT_LINES))
        self.assertIn("Если вам понравился результат", message)
        self.assertIn("Яндекс Картах", message)
        self.assertIn("ready:90", state["sent"])


    def test_ready_notifications_rotate_creative_openings_and_contact_notes(self):
        client = {"name": "Клиент"}
        car = {"brand": "Mitsubishi", "model": "Lancer 9"}
        work = {"services": [{"category": "Оклейка броне плёнкой", "name": "Фары", "price": 6000}]}
        rotation_state = {}
        messages = [reminders.render_work_event("ready", client, car, work, {}, rotation_state) for _ in range(80)]
        openings = [message.split("\n", 1)[0] for message in messages]
        self.assertTrue(all(left != right for left, right in zip(openings, openings[1:])))
        self.assertGreater(len({message.split("\n", 1)[0] for message in messages}), 10)
        for message in messages:
            self.assertIn("+79040873995", message)
            self.assertIn("WhatsApp", message)
            self.assertIn("Telegram", message)
            self.assertIn("Lancer 9", message)
            self.assertIn("6 000 ₽", message)
            self.assertTrue(any(note in message for note in reminders.READY_CONTACT_LINES))

    def test_review_event_waits_until_24_hour_delay_has_elapsed(self):
        data, state = self.make_data()
        data["clients"][0]["cars"][0]["works"][0]["status"] = "Выполнено"
        state["manualQueue"] = [{
            "request_id": "review-1", "event_type": "review", "client_id": 5, "work_id": 90,
            "not_before": "2026-12-12T18:00:00+03:00"
        }]
        FrozenDateTime.current = RealDateTime.fromisoformat("2026-12-12T17:59:00").replace(tzinfo=reminders.MOSCOW)
        with patch.object(reminders, "datetime", FrozenDateTime), patch.object(reminders, "send_text") as send:
            delivered = reminders.process_manual_requests(data, state)
        self.assertEqual(delivered, 0)
        send.assert_not_called()
        self.assertEqual(len(state["manualQueue"]), 1)
        FrozenDateTime.current = RealDateTime.fromisoformat("2026-12-12T18:01:00").replace(tzinfo=reminders.MOSCOW)
        with patch.object(reminders, "datetime", FrozenDateTime), patch.object(reminders, "send_text") as send:
            delivered = reminders.process_manual_requests(data, state)
        self.assertEqual(delivered, 1)
        self.assertIn("Спасибо, что выбрали CARSTYLING 31", send.call_args.args[1])
        self.assertIn("review:90", state["sent"])

    def test_reminder_includes_category_and_subcategory_for_each_work_service(self):
        data, state = self.make_data()
        work = data["clients"][0]["cars"][0]["works"][0]
        work["services"] = [
            {"category": "Оклейка броне плёнкой", "name": "Фары", "price": 3000},
            {"category": "Электро", "name": "Уст. Магнитолы", "price": 5000},
        ]
        delivered, send = self.run_at(data, state, "2026-12-11T18:00:00")
        self.assertEqual(delivered, 1)
        message = send.call_args.args[1]
        self.assertIn("Оклейка броне плёнкой — Фары", message)
        self.assertIn("3 000 ₽", message)
        self.assertIn("Электро — Уст. Магнитолы", message)
        self.assertIn("5 000 ₽", message)

    def test_fallback_reminder_includes_appointment_category_and_subcategory(self):
        data, state = self.make_data()
        data["clients"][0]["cars"][0]["works"] = []
        data["appointments"][0]["category"] = "Оклейка броне плёнкой"
        data["appointments"][0]["service"] = "Фары"
        delivered, send = self.run_at(data, state, "2026-12-11T18:00:00")
        self.assertEqual(delivered, 1)
        self.assertIn("Оклейка броне плёнкой — Фары", send.call_args.args[1])

    def test_missing_telegram_connection_keeps_manual_request_and_marks_failure(self):
        data, state = self.make_data()
        state["connections"] = {}
        state["manualQueue"] = [{"request_id": "req-1", "appointment_id": 200}]
        delivered = reminders.process_manual_requests(data, state)
        self.assertEqual(delivered, 0)
        self.assertEqual(len(state["manualQueue"]), 1)
        self.assertEqual(state["deliveries"]["200:2026-12-12:12:00"]["status"], "failed")


    def test_default_template_rotates_through_30_variants_without_immediate_repeat(self):
        state = {}
        settings = {"telegramMessageTemplate": reminders.DEFAULT_REMINDER_TEMPLATE}
        selected = [reminders.select_message_template(settings, state) for _ in range(30)]
        self.assertEqual(len(set(selected)), 30)
        self.assertEqual(len(reminders.REMINDER_TEMPLATES), 30)

    def test_rotated_template_uses_real_line_breaks(self):
        state = {}
        settings = {"telegramMessageTemplate": reminders.DEFAULT_REMINDER_TEMPLATE}
        selected = reminders.select_message_template(settings, state)
        self.assertIn("\n", selected)
        self.assertNotIn("\\n", selected)
        message = reminders.render_message(selected, {"name": "Тест"}, {"date": "2026-12-12", "time": "12:00"}, None)
        self.assertIn("\n", message)
        self.assertNotIn("\\n", message)

    def test_custom_template_escaped_newlines_are_normalized(self):
        custom = r"Привет, {name}!\\nДата: {date}"
        selected = reminders.select_message_template({"telegramMessageTemplate": custom}, {})
        self.assertEqual(selected, "Привет, {name}!\nДата: {date}")


    def test_all_30_rotated_templates_include_date_time_studio_services_and_total(self):
        data, state = self.make_data()
        data["appointments"][0]["date"] = "2026-12-29"
        work = data["clients"][0]["cars"][0]["works"][0]
        work["services"] = [
            {"category": "Доп услуги", "name": "Полировка автомобиля", "price": 5842}
        ]
        for template in reminders.REMINDER_TEMPLATES:
            message = reminders.render_message(
                reminders.normalize_template_newlines(template),
                data["clients"][0],
                data["appointments"][0],
                work,
            )
            self.assertIn("29.12.2026", message)
            self.assertIn("12:00", message)
            self.assertIn("CARSTYLING 31", message)
            self.assertIn("Доп услуги — Полировка автомобиля — 5 842 ₽", message)
            self.assertIn("5 842 ₽", message)

    def test_template_missing_time_and_studio_gets_required_details_appended(self):
        data, state = self.make_data()
        template = "Привет, {name}! Услуги:\\n{services}\\nИтого: {total}"
        message = reminders.render_message(
            reminders.normalize_template_newlines(template),
            data["clients"][0],
            data["appointments"][0],
            data["clients"][0]["cars"][0]["works"][0],
        )
        self.assertIn("12.12.2026", message)
        self.assertIn("12:00", message)
        self.assertIn("CARSTYLING 31", message)


    def test_appointment_headlines_rotate_without_immediate_repeats(self):
        client = {"name": "Тестовый клиент"}
        appointment = {"date": "2026-12-29", "time": "12:00"}
        state = {}
        messages = [
            reminders.render_message(
                "Запись {date} в {time}: {services}. Итого {total}",
                client,
                appointment,
                None,
                {"brand": "Kia", "model": "Rio"},
                state,
            )
            for _ in range(len(reminders.APPOINTMENT_HEADLINES) * 2)
        ]
        headlines = [message.split("\n", 1)[0].removeprefix("✨ ") for message in messages]
        self.assertEqual(len(reminders.APPOINTMENT_HEADLINES), len(set(reminders.APPOINTMENT_HEADLINES)))
        self.assertTrue(all(left != right for left, right in zip(headlines, headlines[1:])))
        self.assertEqual(len(set(headlines)), len(reminders.APPOINTMENT_HEADLINES))
        self.assertIn("Kia Rio", messages[0])


    def test_custom_template_is_preserved(self):
        custom = "Персональное сообщение для {name}: {date} {time}"
        state = {}
        selected = reminders.select_message_template({"telegramMessageTemplate": custom}, state)
        self.assertEqual(selected, custom)
        self.assertNotIn("lastReminderTemplateIndex", state)

    def test_rotation_does_not_repeat_previous_index(self):
        state = {"lastReminderTemplateIndex": 7}
        with patch.object(reminders.random, "shuffle", side_effect=lambda values: values.reverse()):
            selected = reminders.select_message_template({"telegramMessageTemplate": reminders.DEFAULT_REMINDER_TEMPLATE}, state)
        self.assertNotEqual(state["lastReminderTemplateIndex"], 7)
        self.assertIn("{name}", selected)
        self.assertIn("{services}", selected)


if __name__ == "__main__":
    unittest.main()
